'use strict'
// Extra proof for a finalized Mainnet deployment receipt only. No method
// here is used to price a future transaction, approve a fee or send a tx.
const {check}=require('./finality.cjs')
const Fees=require('./fees233a.cjs')
const {scope}=require('./recovery233a.cjs')
// Independently matched public RPC and explorer record in evidence/phase233a.json.
// A lookup key, not a replacement for a fresh proof.
const anchor=Object.freeze({
 hash:'0xb0ac29af0868d0cc3467b58f384d0cecb2870d88d8693ea719936ecf9c7b3b55',
 block:'0x9853ca742ea888b69207a9798d8e746e7d367be6432de9f1e482b9dd1ecf6661',
 height:30199684,index:1,
 dataHash:'0x211bf8686deba1248b931d1e755a1f514ed2b0ea87b2454c8372ff142a602e56',
 to:'0xC80648b76312C2F0D8867811e0a4488F6CA001F6',
 used:106853n,gas:161790n,base:500000000n,tip:10000n,max:715100000n,paid:53427568530000n
})
const quantity=n=>typeof n==='bigint'&&n>=0n&&n<1n<<256n?String(n):'missing'
const min=(a,b)=>a<b?a:b
function calculated(a,b){
 const fields=['max','base','tip'].map(k=>a[k]??b[k])
 if(fields.some(n=>typeof n!=='bigint')||['max','base','tip'].some(k=>a[k]!=null&&b[k]!=null&&a[k]!==b[k]))return null
 return min(fields[0],fields[1]+fields[2])
}
function describe(a,b,result,proof){
 // No input from the provider error object, extension name, URLs, receipt
 // body or signatures is ever copied into diagnostics.
 const view=(label,x)=>label+' · effectiveGasPrice '+quantity(x.price)+' · gasPrice '+quantity(x.gp)+
  ' · base '+quantity(x.base)+' · priority '+quantity(x.tip)+' · cap '+quantity(x.max)+' · gas used '+quantity(x.used)
 const derived=calculated(a,b)
 return ['Step 3 · setGuardians · prices in wei per gas',view('Wallet RPC',a),view('Public RPC',b),
  'EIP-1559 calculation · '+quantity(derived)+' · '+(proof?.debit!=null?'Treasury debit · '+quantity(proof.debit)+' wei':
   proof?.price!=null?'Explorer · '+quantity(proof.price):'Explorer · not checked'),
  result].join('\n')
}
function evidenceMatches(x){
 return x?.transactionHash===anchor.hash&&x.blockHash===anchor.block&&Fees.uint(x.blockNumber)===BigInt(anchor.height)&&
  Fees.uint(x.transactionIndex)===BigInt(anchor.index)&&Fees.uint(x.status)===1n&&Fees.uint(x.gasUsed)===anchor.used
}
function authenticate(p,i,h,a,b,inclusion,indexes){
 const step=p.actions[i]
 if(!scope(p)||i!==2||h!==anchor.hash||step.name!=='setGuardians'||+step.nonce!==2||
    step.dataHash!==anchor.dataHash||step.to!==anchor.to||step.from!==p.roles.treasury||BigInt(step.value)!==0n||
    inclusion.hash!==anchor.block||Fees.uint(inclusion.number)!==BigInt(anchor.height)||
    indexes.length!==2||!indexes.every(x=>Fees.uint(x)===BigInt(anchor.index)))return false
 // Never repair a discrepancy in any signed field, base fee or gas used.
 for(const k of ['used','gas','base','max','tip','kind']){
  const target=k==='kind'?2n:anchor[k]
  if((a[k]??b[k])!==target||(b[k]??a[k])!==target)return false
 }
 if(a.base!==b.base||a.used!==b.used)return false
 const signed={kind:2n,gas:anchor.gas,max:anchor.max,tip:anchor.tip}
 return [a,b].some(x=>Fees.binds(p,i,h,signed,x.sig))
}
// Use a different, independently anchored state measurement only on outage.
// A contradictory explorer answer must never fall through to this route.
async function verifyDebit(p,publicRead,checkpoint){
 const at=n=>'0x'+n.toString(16),before=at(anchor.height-1),now=at(anchor.height)
 const c=await checkpoint()
 check(c?.chain===99901&&c.source==='Alchemy'&&c.scope==='HISTORICAL_ONLY'&&c.maySign===false&&
  c.writes===0&&+c.finalized?.number>=anchor.height,'CHECK_FINALITY')
 const header=t=>['eth_getBlockByNumber',[t,false]]
 const state=t=>['eth_getBalance','eth_getTransactionCount'].map(m=>[m,[p.roles.treasury,t]])
 const [id,prior,block,final,pre,n1,post,n2]=await publicRead([['eth_chainId',[]],header(before),header(now),
  header(c.finalized.number),...state(before),...state(now)],'Historical debit')
 check(+id===99901&&scope(p)&&block.hash===anchor.block&&block.number===now&&prior.number===before&&
  block.parentHash===prior.hash&&block.transactions[anchor.index]===anchor.hash&&
  final.number===c.finalized.number&&final.hash===c.finalized.hash&&final.timestamp===c.finalized.timestamp&&
  Fees.uint(block.baseFeePerGas)===anchor.base&&Fees.uint(n1)===2n&&Fees.uint(n2)===3n,'INVALID_FEE_PROOF')
 const [a,b]=await publicRead([header(before),header(now)],'Historical debit anchors')
 check(a.hash===prior.hash&&b.hash===block.hash&&Fees.uint(pre)!==null&&Fees.uint(post)!==null,'REORG')
 const debit=Fees.uint(pre)-Fees.uint(post)
 check(debit===anchor.paid,'INVALID_FEE_PROOF')
 return debit
}
async function settle(p,i,h,a,b,inclusion,indexes,{feeProof,onFeeRead,checkpoint,debitRead}={}){
 if(i!==2||h!==anchor.hash||p.chain!==99901||!scope(p))return Fees.paired(p,i,h,a,b)
 const show=(msg,proof)=>onFeeRead?.(describe(a,b,msg,proof))
 let conflict
 try{
  const bill=Fees.paired(p,i,h,a,b)
  show('Verified · '+bill.effectiveWei+' wei per gas · '+bill.feeWei+' wei paid')
  return bill
 }catch(e){conflict=e}
 const expected=calculated(a,b)
 const field=conflict?.fee?.field
 const bad=x=>x.price!==expected||x.gp!==null&&x.gp!==expected&&x.gp!==x.max
 const side=bad(a)===bad(b)?null:bad(a)?'Wallet RPC':'Public RPC'
 const message=side?side+' differs from the calculation.':'No unique outlier.'
 show('Blocked · '+message+' Checking the historical evidence.')
 if(conflict.message!=='GAS_EVIDENCE_CONFLICT'||!['effectiveGasPrice','gasPrice'].includes(field)||
    !side||!expected||expected*anchor.used!==anchor.paid||!feeProof||
    !authenticate(p,i,h,a,b,inclusion,indexes)){
  show('Blocked · '+message+' Financial evidence is not conclusive. Never resend.')
  throw conflict
 }
 let proof
 try{
  const x=await feeProof()
  if(x===null&&debitRead&&checkpoint){
   proof={debit:await verifyDebit(p,debitRead,checkpoint)}
  }else{
   proof={price:Fees.uint(x?.effectiveGasPrice)}
   check(evidenceMatches(x)&&proof.price===expected,'INVALID_FEE_PROOF')
  }
 }catch{
  show('Blocked · '+message+' Independent receipt missing or inconsistent. Never resend.',proof)
  throw conflict
 }
 // Quarantine only the mined price projection on one path. Original
 // observations remain unchanged and visible. Run the strict pair again.
 const verified=x=>bad(x)?{...x,price:expected,gp:expected}:x
 const bill=Fees.paired(p,i,h,verified(a),verified(b))
 check(BigInt(bill.feeWei)===anchor.paid,'INVALID_FEE_PROOF')
 const origin=proof.debit!=null?'Treasury debit and finalized checkpoint':'explorer receipt'
 show('Verified · '+side+' projection differs · signed transaction, block and '+origin+' agree · '+bill.feeWei+' wei paid',proof)
 return {...bill,projection:{source:side,field,walletWei:quantity(a.price),publicWei:quantity(b.price),origin,explorerWei:proof.price==null?null:quantity(proof.price)}}
}
module.exports={anchor,settle,describe,evidenceMatches,verifyDebit}
