'use strict'
// Finalized deployment history only. Never used to set gas on new requests.
// The wallet path and the public path may use the same upstream node.
const {check,hash,header:checkedHeader}=require('./finality.cjs')
const Fees=require('./fees233a.cjs')
const {keccak256}=require('./hash23.mjs')
const quantity=n=>typeof n==='bigint'&&n>=0n&&n<1n<<256n?String(n):'missing'
const exact=(a,b,key)=>a[key]!==null&&b[key]!==null&&a[key]!==b[key]?null:a[key]??b[key]
function terms(a,b){
 const kind=exact(a,b,'kind'),gas=exact(a,b,'gas'),max=exact(a,b,'max'),tip=exact(a,b,'tip')
 const base=exact(a,b,'base'),gp=exact(a,b,'gp')
 const expected=kind===2n?Fees.effective1559(base,max,tip):kind===1n||kind===0n?gp:null
 return {kind,gas,max,tip,base,gp,expected}
}
function describe(a,b,result,proof,i,action){
 const view=(label,x)=>label+' · effectiveGasPrice '+quantity(x.price)+' · gasPrice '+quantity(x.gp)+
  ' · base '+quantity(x.base)+' · priority '+quantity(x.tip)+' · cap '+quantity(x.max)+' · gas used '+quantity(x.used)
 const {kind,expected}=terms(a,b)
 return ['Step '+(i+1)+' · '+action+' · prices in wei per gas',view('Wallet RPC',a),view('Public RPC',b),
  (kind===2n?'EIP-1559 calculation':'Signed gas price')+' · '+quantity(expected)+' · '+
   (proof?.debit!=null?'Treasury debit · '+quantity(proof.debit)+' wei':
    proof?.price!=null?'Explorer · '+quantity(proof.price):proof?.offline?'Explorer · unavailable':'Explorer · not checked'),result].join('\n')
}
function evidenceMatches(x,k){
 return x?.transactionHash===k.hash&&x.blockHash===k.block&&Fees.uint(x.blockNumber)===BigInt(k.height)&&
  Fees.uint(x.transactionIndex)===BigInt(k.index)&&Fees.uint(x.status)===1n&&Fees.uint(x.gasUsed)===k.used
}
// A mismatch in a signed envelope field, the block base fee or gas consumed
// is never an RPC projection. Refuse to repair it even if another field failed first.
function inclusionKey(p,i,h,a,b,block,indexes,f){
 const step=p.actions[i]
 check([99801,99901].includes(p.chain)&&hash(p.planHash)&&hash(h)&&hash(block.hash)&&i>=0&&i<8&&
  Number.isInteger(i)&&step.from===p.roles.treasury&&BigInt(step.value)===0n&&
  BigInt(step.nonce)===BigInt(p.limits.nonce)+BigInt(i),'WRONG_SCOPE')
 const height=Fees.uint(block.number),index=Fees.uint(indexes[0])
 check(height>0n&&height<=BigInt(Number.MAX_SAFE_INTEGER)&&indexes.length===2&&index!==null&&
  index<=BigInt(Number.MAX_SAFE_INTEGER)&&index===Fees.uint(indexes[1]),'BAD_INCLUSION')
 check(a.used===b.used&&a.used>0n&&a.base===b.base&&f.expected!==null&&f.gas>=a.used,'BAD_GAS_EVIDENCE')
 if(f.kind===2n)check(f.base!==null&&f.max>=f.base&&f.tip<=f.max,'BAD_GAS_EVIDENCE')
 else check([0n,1n].includes(f.kind)&&[a,b].every(x=>x.tip===null&&x.max===null)&&f.gp!==null,'BAD_GAS_EVIDENCE')
 check(Fees.binds(p,i,h,f,a.sig)||Fees.binds(p,i,h,f,b.sig),'UNPROVEN_GAS_FIELDS')
 return {chain:p.chain,hash:h,block:block.hash,height:Number(height),index:Number(index),
  used:a.used,base:f.base,nonce:BigInt(step.nonce),treasury:p.roles.treasury,paid:a.used*f.expected}
}
function checkScope(p,i){
 const step=p.actions[i]
 check(p.actions.length===8&&step?.chainId===p.chain&&keccak256(step.data)===step.dataHash&&
  step.to===[null,null,p.amm,p.amm,p.mandate,p.amm,p.mandate,p.mandate][i]&&
  p.network===(p.chain===99901?'mainnet':'testnet'),'WRONG_SCOPE')
}
// If the explorer cannot be reached, account for the entire Treasury debit
// across exactly one nonce at the two adjacent canonical heights. A transfer
// into the account or another outgoing tx makes this proof unusable.
async function verifyDebit(k,publicRead,checkpoint){
 const at=n=>'0x'+n.toString(16),before=at(k.height-1),now=at(k.height)
 const c=await checkpoint()
 check(c?.chain===k.chain&&c.source==='Alchemy'&&c.scope==='HISTORICAL_ONLY'&&c.maySign===false&&
  c.writes===0,'CHECK_FINALITY')
 const height=+checkedHeader(c.finalized).number
 if(height<k.height)throw Object.assign(Error('FEE_CHECKPOINT_PENDING'),{
  pending:{included:k.height,finalized:height}})
 const header=t=>['eth_getBlockByNumber',[t,false]]
 const state=t=>['eth_getBalance','eth_getTransactionCount'].map(m=>[m,[k.treasury,t]])
 const [id,prior,block,final,pre,n1,post,n2]=await publicRead([['eth_chainId',[]],header(before),header(now),
  header(c.finalized.number),...state(before),...state(now)],'Historical debit')
 check(+id===k.chain&&block.hash===k.block&&block.number===now&&prior.number===before&&hash(prior.hash)&&
  block.parentHash===prior.hash&&block.transactions[k.index]===k.hash&&
  final.number===c.finalized.number&&final.hash===c.finalized.hash&&final.timestamp===c.finalized.timestamp&&
  Fees.uint(block.baseFeePerGas)===k.base&&Fees.uint(n1)===k.nonce&&Fees.uint(n2)===k.nonce+1n,'INVALID_FEE_PROOF')
 const [a,b]=await publicRead([header(before),header(now)],'Historical debit anchors')
 check(a.hash===prior.hash&&b.hash===block.hash&&Fees.uint(pre)!==null&&Fees.uint(post)!==null,'REORG')
 const debit=Fees.uint(pre)-Fees.uint(post)
 check(debit===k.paid,'INVALID_FEE_PROOF')
 return debit
}
// Called only after verifyHistory has matched transactions, ABI events,
// block membership and a common finalized checkpoint on both paths.
async function settle(p,i,h,a,b,inclusion,indexes,options={},validate=checkScope){
 const {feeProof,onFeeRead,checkpoint,debitRead}=options
 const show=(msg,proof)=>onFeeRead?.(describe(a,b,msg,proof,i,p.actions[i].name),i)
 let conflict
 try{
  const bill=Fees.paired(p,i,h,a,b)
  show('Verified · '+bill.effectiveWei+' wei per gas · '+bill.feeWei+' wei paid')
  return bill
 }catch(e){conflict=e}
 const f=terms(a,b),expected=f.expected
 const field=conflict?.fee?.field
 const bad=x=>x.price!==expected||f.kind===2n&&x.gp!==null&&x.gp!==expected&&x.gp!==f.max
 const side=bad(a)===bad(b)?null:bad(a)?'Wallet RPC':'Public RPC'
 const message=side?side+' differs from the calculation.':'No unique outlier.'
 let proof
 try{
  check(conflict.message==='GAS_EVIDENCE_CONFLICT'&&
   (field==='effectiveGasPrice'||field==='gasPrice'&&f.kind===2n)&&side&&expected>0n&&feeProof,'INVALID_FEE_PROOF')
  validate(p,i,h,a,b,inclusion,indexes)
  const k=inclusionKey(p,i,h,a,b,inclusion,indexes,f)
  show('Checking independent historical evidence. '+message)
  const x=await feeProof(k)
  if(x===null&&debitRead&&checkpoint){
   proof={offline:true}
   proof.debit=await verifyDebit(k,debitRead,checkpoint)
  }else{
   proof={price:Fees.uint(x?.effectiveGasPrice)}
   check(evidenceMatches(x,k)&&proof.price===expected,'INVALID_FEE_PROOF')
  }
  // Only unsigned price projections may be isolated. Preserve original
  // observations in the diagnostic and rerun every strict billing check.
  const verified=x=>bad(x)?{...x,price:expected,...(f.kind===2n?{gp:expected}:{})}:x
  const bill=Fees.paired(p,i,h,verified(a),verified(b))
  check(BigInt(bill.feeWei)===k.paid,'INVALID_FEE_PROOF')
  const origin=proof.debit!=null?'Treasury debit and finalized checkpoint':'explorer receipt'
  show('Verified · '+side+' projection differs · signed transaction, block and '+origin+' agree · '+bill.feeWei+' wei paid',proof)
  return {...bill,projection:{source:side,field,walletWei:quantity(a.price),publicWei:quantity(b.price),
   walletGasPriceWei:quantity(a.gp),publicGasPriceWei:quantity(b.gp),origin,explorerWei:proof.price==null?null:quantity(proof.price)}}
 }catch(e){
  // Keep the original disagreement for callers auditing the two raw RPCs.
  // Surface the reason the independent reconciliation could not complete.
  if(proof?.offline){
   let reason
   if(e.message==='FEE_CHECKPOINT_PENDING'&&e.pending){
    const {included,finalized}=e.pending
    reason='Alchemy finalized block '+finalized+' is behind inclusion '+included+'. Wait for the checkpoint, then check again.'
    conflict.checkpointLag={included,finalized}
   }else if(e.message==='CHECK_FINALITY'||e.message==='BAD_HEADER'||e.message==='BAD_QUANTITY'){
    reason='Independent finalized checkpoint unavailable. Check again later.'
    conflict.checkpointMissing=true
   }else if(e.message==='REORG'||['RPC_TIMEOUT','RPC_THROTTLED','RPC_UNAVAILABLE','RPC_INCOMPLETE'].includes(e.message)){
    show('Blocked · Treasury debit verification interrupted. Never resend.',proof)
    throw e
   }
   if(reason){
    show('Blocked · '+message+' '+reason+' Never resend.',proof)
    throw conflict
   }
  }
  show('Blocked · '+message+' Historical evidence missing or inconsistent. Never resend.',proof)
  throw conflict
 }
}
module.exports={settle,describe,evidenceMatches,verifyDebit}
