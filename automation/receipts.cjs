'use strict'
// Re-read an existing transaction, never build or replay a submission.
const {getAddress,ZeroHash,keccak256}=require('./readonly-ethers.mjs')
const {pins,check}=require('./config.cjs')
const {h,hash,quantity,canonical,read}=require('./chain.cjs')
const history=Object.freeze([
 {role:'witness',tx:'0x5a30a243e363c62738e114ca6909fcaf4b5e605df6113457302a395230fb1ecc',
  blockHash:'0xfd1ffa787ef3bf0a2a9ed59f49facf4407de3a92a53f82c3b5f606dc14dbaef6'},
 {role:'reconciler',tx:'0x63b38bf895b7289a65f1610da2b91fe4408b0600b9c49c506c391190361909fa',
  blockHash:'0xf436815aace0885aa79eee97b88328b0a3192161f28f62dbf571f6e51e15ba29'}
])
async function inspect(call,expected,p=pins){
 const {tx,role,blockHash}=expected
 check(hash(tx)&&['witness','reconciler'].includes(role),'UNKNOWN_INTENT')
 const [chain,t,r,final]=await Promise.all([call('eth_chainId'),call('eth_getTransactionByHash',[tx]),
  call('eth_getTransactionReceipt',[tx]),call('eth_getBlockByNumber',['finalized',false])])
 check(quantity(chain)===BigInt(p.chain),'WRONG_CHAIN')
 if(!r||!t)return {tx,role,finality:'UNCERTAIN'}
 check(hash(r.blockHash)&&r.blockHash===t.blockHash&&r.blockNumber===t.blockNumber&&(!blockHash||blockHash===r.blockHash),'REORG')
 check(t.hash===tx&&r.transactionHash===tx&&getAddress(t.to)===p.mandate&&getAddress(r.to)===p.mandate&&
   getAddress(t.from)===p[role]&&getAddress(r.from)===p[role]&&quantity(t.value)===0n,'TRANSACTION_MISMATCH')
 if(expected.nonce!==undefined)check(quantity(t.nonce)===expected.nonce,'NONCE_MISMATCH')
 if(expected.calldataHash)check(keccak256(t.input)===expected.calldataHash,'TRANSACTION_MISMATCH')
 const witness=role==='witness',fn=witness?'attestPosition':'reconcilePosition'
 const parsed=h.decodeFunctionData(fn,t.input),obs=parsed[witness?0:1]
 check(h.encodeFunctionData(fn,parsed)===t.input&&obs.user===p.account&&obs.market===p.market,'BAD_INTENT')
 const tag=t.blockNumber
 const b=await call('eth_getBlockByNumber',[tag,false])
 check(b?.number===tag&&b.hash===r.blockHash&&b.transactions?.includes(tx),'REORG')
 if(quantity(r.status)===0n)return {tx,role,blockHash:b.hash,finality:'REVERTED'}
 check(quantity(r.status)===1n,'BAD_RECEIPT')
 const event=h.getEvent(witness?'PositionWitnessed':'PositionReconciled')
 const logs=r.logs.filter(l=>!l.removed&&l.transactionHash===tx&&l.blockHash===r.blockHash&&l.blockNumber===tag&&
  getAddress(l.address)===p.mandate&&l.topics[0]===event.topicHash)
 check(logs.length===1,'EVENT_MISSING')
 const fields=h.parseLog(logs[0]).args.toObject()
 check(fields.next===obs.next&&fields.size===obs.size,'EVENT_MISMATCH')
 const names=witness?['first','witness','sequence']:['first','reconciler','sequence','position','margin','positionAt','marginAt']
 const values=await Promise.all(names.map(k=>read(call,p.mandate,h,k,tag)))
 const g=Object.fromEntries(names.map((n,i)=>[n,values[i]]))
 check(g[role]===p[role],'ROLE_CHANGED')
 if(witness){
  check(fields.evidence===obs.evidence&&fields.freeMargin===obs.freeMargin&&fields.observedAt===obs.observedAt&&
   g.sequence+1n===obs.next&&Object.keys(g.first).every(k=>g.first[k]===obs[k]),'WITNESS_STATE')
 }else{
  check(fields.user===p.account&&fields.market===p.market&&fields.sourceA===parsed[0]&&fields.sourceB===obs.evidence&&
   fields.end===obs.observedAt&&fields.start<fields.end&&fields.start+300n>=quantity(b.timestamp)&&
   fields.freeMargin<=obs.freeMargin&&g.sequence===obs.next&&g.first.evidence===ZeroHash&&g.position===obs.size&&
   g.positionAt===fields.start&&g.marginAt===fields.start&&g.margin===fields.freeMargin,'RECONCILE_STATE')
 }
 await canonical(call,b)
 let finality='INCLUDED'
 if(hash(final?.hash)&&quantity(final.number)>=quantity(tag)){await canonical(call,final);finality='FINALIZED'}
 return {tx,role,blockHash:b.hash,block:Number(tag),finality,fields}
}
async function verifyHistory(call){
 const first=await inspect(call,history[0]),second=await inspect(call,history[1])
 check(first.finality==='FINALIZED'&&second.finality==='FINALIZED','HISTORY_NOT_FINAL')
 check(second.fields.sourceA===first.fields.evidence&&second.fields.start===first.fields.observedAt&&
  first.fields.next===second.fields.next&&first.fields.size===second.fields.size&&first.block<second.block&&
  second.fields.freeMargin<=first.fields.freeMargin,'HISTORY_MISMATCH')
 return [first,second]
}
module.exports={inspect,history,verifyHistory}
