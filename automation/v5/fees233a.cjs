'use strict'
// Resolve differences in RPC projection only after both paths have proved the
// same successful inclusion. Never equate an EIP-1559 ceiling to a mined price.
const {check}=require('./finality.cjs')
const {encodeRlp,keccak256,concat,toBeHex}=require('./hash23.mjs')
function uint(v){
 if(v==null)return null
 check(typeof v==='bigint'||Number.isSafeInteger(v)||
  typeof v==='string'&&/^(?:0x[0-9a-f]{1,64}|[0-9]{1,78})$/i.test(v),'BAD_GAS_EVIDENCE')
 const n=BigInt(v)
 check(n>=0n&&n<1n<<256n,'BAD_GAS_EVIDENCE')
 return n
}
function agree(i,field,a,b){
 if(a!==null&&b!==null&&a!==b)throw Object.assign(Error('GAS_EVIDENCE_CONFLICT'),{fee:{step:i+1,field}})
 return a??b
}
function evidence(i,r,t){
 const gas=agree(i,'gasLimit',uint(t.gas),uint(t.gasLimit))
 const kind=agree(i,'type',uint(t.type),uint(r.type))
 const used=uint(r.gasUsed),price=uint(r.effectiveGasPrice)
 const gp=uint(t.gasPrice),max=uint(t.maxFeePerGas),tip=uint(t.maxPriorityFeePerGas)
 check(used>0n&&(gas===null||gas>=used)&&(kind===null||kind<=2n),'BAD_GAS_EVIDENCE')
 const {r:rr,s,v,yParity,accessList}=t
 return {kind,gas,used,price,gp,max,tip,sig:{r:rr,s,v,yParity,accessList}}
}
function bill(p,i,hash,{kind,gas,used,price,gp,max,tip}){
 const limit=BigInt(p.actions[i].gas),cap=BigInt(p.priceCapWei)
 if(kind!==null&&kind<2n)check(max===null&&tip===null,'BAD_GAS_EVIDENCE')
 const dynamic=kind===2n||max!==null||tip!==null
 if(!dynamic)max=gp
 check(price!==null&&(max===null||max>=price)&&(max===null||tip===null||tip<=max),'BAD_GAS_EVIDENCE')
 check(gas!==null||used<=limit,'GAS_OUT_OF_SCOPE')
 const deviations=[]
 if(gas!==null&&gas>limit)deviations.push('SIGNED_GAS_LIMIT')
 if(used>limit)deviations.push('GAS_CONSUMED')
 if(max!==null&&max>cap)deviations.push('SIGNED_PRICE_CAP')
 if(price>cap)deviations.push('EFFECTIVE_PRICE')
 const incomplete=gas===null||max===null||kind===null||dynamic&&tip===null
 return {hash,step:i+1,type:kind===null?null:Number(kind),execution:'SUCCESS',gasLimit:gas?.toString()??null,
  used:String(used),maxWei:max?.toString()??null,priorityWei:tip?.toString()??null,
  effectiveWei:String(price),feeWei:String(price*used),excessPriceWei:String(price>cap?(price-cap)*used:0n),
  deviations,compliance:deviations.length?'DEVIATION':incomplete?'INCOMPLETE':'WITHIN_SCOPE'}
}
// Use exactly the same integer calculation for both strict and disputed
// type-2 receipts. The priority actually paid can be capped by maxFee.
function effective1559(base,max,tip){
 if([base,max,tip].some(n=>n==null))return null
 base=uint(base);max=uint(max);tip=uint(tip)
 check(base<=max&&tip<=max,'BAD_GAS_EVIDENCE')
 return base+(tip<max-base?tip:max-base)
}
// The canonical block contains the transaction hash. Re-encode its signed
// envelope before filling a missing signed field from the other provider.
function binds(p,i,h,f,sig){
 const {kind,gas,gp,tip,max}=f
 if(kind===null||gas===null||(kind===2n?max===null||tip===null:gp===null))return false
 try{
  const a=p.actions[i],num=n=>BigInt(n)===0n?'0x':toBeHex(n)
  const chain=BigInt(p.chain),r=uint(sig.r),s=uint(sig.s)
  if(!r||!s)return false
  let v=uint(sig.v??sig.yParity)
  if(v===null)return false
  if(v>=35n)v-=35n+2n*chain
  else if(v>=27n)v-=27n
  if((v!==0n&&v!==1n)||(sig.yParity!=null&&uint(sig.yParity)!==v))return false
  const fields=[num(a.nonce),...(kind===2n?[num(tip),num(max)]:[num(gp)]),num(gas),a.to||'0x',num(a.value),a.data]
  if(kind){
   fields.unshift(num(chain))
   fields.push((sig.accessList??[]).map(x=>Array.isArray(x)?x:[x.address,x.storageKeys]))
  }else v+=35n+2n*chain
  fields.push(num(v),num(r),num(s))
  const raw=encodeRlp(fields)
  return keccak256(kind?concat([num(kind),raw]):raw)===h
 }catch{return false}
}
function paired(p,i,h,a,b){
 if(a.gas===null&&b.gas===null)check(a.used<=BigInt(p.actions[i].gas)&&b.used<=BigInt(p.actions[i].gas),'GAS_OUT_OF_SCOPE')
 const merge=(k,label)=>agree(i,label,a[k],b[k])
 const kind=merge('kind','type'),gas=merge('gas','gasLimit'),used=merge('used','gasUsed')
 const price=merge('price','effectiveGasPrice'),max=merge('max','maxFeePerGas'),tip=merge('tip','maxPriorityFeePerGas')
 const base=merge('base','baseFeePerGas')
 const dynamic=kind===2n||max!==null||tip!==null
 const gp=dynamic?null:merge('gp','gasPrice')
 const f={kind,gas,used,price,gp,max,tip}
 const projected=['kind','gas','max','tip','price',...(!dynamic?['gp']:[])].some(k=>a[k]!==b[k])
 if(projected)check(binds(p,i,h,f,a.sig)||binds(p,i,h,f,b.sig),'UNPROVEN_GAS_FIELDS')
 // An effective price may be omitted only when one actual receipt and
 // independently verifiable fee arithmetic establish the same amount.
 const expected=dynamic?effective1559(base,max,tip):gp
 if(a.price===null||b.price===null)check(price!==null&&expected!==null,'UNPROVEN_GAS_FIELDS')
 agree(i,'effectiveGasPrice',price,expected)
 for(const x of [a,b])if(dynamic&&x.gp!==null&&x.gp!==max)agree(i,'gasPrice',price,x.gp)
 return bill(p,i,h,f)
}
module.exports={uint,evidence,bill,paired,binds,effective1559}
