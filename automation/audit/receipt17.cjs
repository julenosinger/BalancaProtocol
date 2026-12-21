'use strict'
// Public, read-only proof of the owner's existing transaction. No mutation path.
const C=require('../chain.cjs'),A=require('../rotation.cjs')
const {check,reason,pins,postRotation:p}=require('../config.cjs')
const {rotation,blockHash}=require('../controlled/activation.cjs')
const {ready}=require('../controlled/profile.cjs')
const {getAddress,keccak256,ZeroAddress}=require('../readonly-ethers.mjs')
const {stringify}=require('../cycle.cjs')
const review=require('../evidence/rotation16.json')
const header=b=>({number:b.number,hash:b.hash,timestamp:b.timestamp})
function decode(id,tx,r,b,f){
 check(C.quantity(id)===BigInt(p.chain)&&C.quantity(tx.chainId)===BigInt(p.chain),'WRONG_CHAIN')
 check(r.transactionHash===rotation&&tx.hash===rotation&&C.quantity(r.status)===1n&&
  C.quantity(tx.value)===0n&&C.quantity(tx.nonce)===BigInt(review.nonce)&&tx.input===review.transaction.data&&
  keccak256(tx.input)===review.calldataHash,'ROTATION_RECEIPT')
 for(const t of [tx,r])check(getAddress(t.from)===p.treasury&&getAddress(t.to)===p.mandate&&
  t.blockHash===blockHash&&t.blockNumber===b.number,'WRONG_TARGET')
 const decoded=Array.from(C.h.decodeFunctionData('rotateObserver',tx.input))
 check(decoded[0]===p.reconciler&&decoded[1]===p.witness&&C.h.encodeFunctionData('rotateObserver',decoded)===tx.input,'WRONG_ARGUMENTS')
 check(C.quantity(b.number)===37511787n&&b.hash===blockHash&&b.transactions[Number(C.quantity(r.transactionIndex))]===rotation&&
  C.hash(f.hash)&&C.quantity(f.number)>=C.quantity(b.number)&&C.quantity(f.timestamp)>=C.quantity(b.timestamp),'UNFINALIZED_OR_REORG')
 const events=r.logs.filter(l=>getAddress(l.address)===p.mandate).map(l=>{
  check(l.removed===false&&l.blockHash===blockHash&&l.blockNumber===b.number&&l.transactionHash===rotation,'REORG')
  const v=C.h.parseLog(l)
  return [v.name,...v.args]
 })
 const [[a,by,n],[m,to,cap,expiry]]=events
 check(events.length===2&&a==='PositionInvalidated'&&by===p.treasury&&n===1n&&
  m==='Mandate'&&to===ZeroAddress&&cap===0n&&expiry===0n,'BAD_EVENT')
 return {decoded,events,calldataHash:keccak256(tx.input),feeWei:C.quantity(r.gasUsed)*C.quantity(r.effectiveGasPrice)}
}
async function inspect(io){
 const {call}=io
 const [id,r,t]=await Promise.all([call('eth_chainId'),call('eth_getTransactionReceipt',[rotation]),call('eth_getTransactionByHash',[rotation])])
 check(r&&t,'MISSING_RECEIPT')
 const [b,f]=await Promise.all([r.blockNumber,'finalized'].map(tag=>call('eth_getBlockByNumber',[tag,false])))
 const proof=decode(id,t,r,b,f)
 const before=await A.details(call,await C.readAt(call,review.before.block,pins),pins)
 A.checkReview(review,before,p.witness)
 A.checkProfile(before,A.beforeRotation)
 const after=await A.details(call,await C.readAt(call,header(b),p),p)
 A.verifyState(before,after,p.witness);ready(after)
 const current=await A.details(call,await C.snapshot(call,p),p)
 await Promise.all([C.canonical(call,b),C.canonical(call,f)])
 check(C.quantity(current.block.number)>=C.quantity(f.number),'BACKWARDS_BLOCK')
 let drift=null
 try{A.verifyState(before,current,p.witness);ready(current)}catch(e){drift=reason(e)}
 return {id,hash:rotation,transaction:{chainId:t.chainId,nonce:t.nonce,from:t.from,to:t.to,value:t.value,data:t.input},
  receipt:r,...proof,block:header(b),finalized:header(f),verifiedAt:new Date().toISOString(),
  before,after,current,drift,finality:'FINALIZED',included:true,maySign:false,writes:0}
}
if(require.main===module)inspect(C.clients(AbortSignal.timeout(140000)))
 .then(x=>{console.log(stringify(x));if(x.drift)process.exitCode=1})
 .catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={inspect,decode}
