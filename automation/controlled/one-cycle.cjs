'use strict'
// Excluded from both monitoring builds. One permanent slot per role and
// market, in separate single-writer stores. A coordinator can only advance a step.
// Release authorization is NOT an environment variable, HTTP field or D1 flag.
const {SigningKey,Transaction,ZeroHash,ZeroAddress,keccak256}=require('./signing.mjs')
const {check,pins,postRotation}=require('../config.cjs')
const C=require('../chain.cjs'),W=require('../policy.cjs'),A=require('../rotation.cjs')
const R=require('../receipts.cjs'),P=require('../../vault/positions.cjs')
const {checkIdentity}=require('../key-preflight.cjs')
const {ready,fixed}=require('./profile.cjs')
const {schedule}=require('../machine.cjs')
const {profile}=require('../networks.cjs')
// Only the isolated pair build injects a reviewed grant. A normal import always stays locked.
const sealed=typeof APPROVED_PAIR_DIGEST==='undefined'?null:APPROVED_PAIR_DIGEST
const now=()=>Math.floor(Date.now()/1000)
const purpose='Balança.V4.ObservationOnly.Once.v1'
const roles=['witness','reconciler']
function makePlan(rotation,p,expires,generation,budgets){
 const g=rotation.after
 check(rotation.status==='FINALIZED'&&C.hash(rotation.txHash)&&rotation.events?.join(',')==='PositionInvalidated,Mandate','ROTATION_PROOF')
 ready(g,p)
 check(g.margin===0n&&g.position===0n&&g.riskBreach&&g.marginDeficit,'RECORD_ONLY')
 check(Number.isSafeInteger(expires)&&expires>now()&&expires-now()<=300&&Number.isSafeInteger(generation)&&generation>0,'SESSION_WINDOW')
 const limits={}
 for(const role of roles){
  const cap=budgets[role]
  check(typeof cap==='bigint'&&cap>0n&&cap<=g.gas[role],'SESSION_BUDGET')
  limits[role]=String(cap)
 }
 const grant={purpose,chain:p.chain,hyper:p.hyper,gasCeiling:String(p.gasCeiling),methods:Object.freeze({...W.selectors}),amm:p.amm,mandate:p.mandate,market:p.market,account:p.account,
  guardian:p.guardian,witness:p.witness,reconciler:p.reconciler,operator:ZeroAddress,
  rotation:rotation.txHash,block:rotation.block,epoch:String(g.roleEpoch),revision:String(g.revision),
  seq:String(g.sequence+1n),generation,expires,perRole:1,limits:Object.freeze(limits)}
 return Object.freeze({...grant,id:P.digest(grant)})
}
function checkGrant(grant,p){
 const {id,...fields}=grant
 check(id===P.digest(fields)&&grant.purpose===purpose&&grant.chain===p.chain&&profile(p).network.chain===p.chain&&
  grant.hyper===p.hyper&&grant.gasCeiling===String(p.gasCeiling)&&
  roles.every(role=>grant.methods?.[role]===W.selectors[role])&&grant.perRole===1&&C.hash(grant.rotation)&&p.operator===ZeroAddress,'INVALID_GRANT')
 for(const k of ['amm','mandate','market','account','guardian','witness','reconciler','operator'])
  check(p[k]===grant[k],'WRONG_TARGET')
 check(grant.expires>now()&&grant.expires<=now()+300,'SESSION_EXPIRED')
 if(sealed!==null||p.amm===pins.amm||p.mandate===pins.mandate||p.market===pins.market){
  check(sealed!==null&&id===sealed,'PUBLIC_RELEASE_LOCKED')
  require('./activation.cjs').scope(grant,p)
 }
}
function assertStage(g,p,a,index){
 C.verify(g,p)
 check(g.sequence+1n===BigInt(a.seq)&&g.revision===BigInt(a.revision)+BigInt(index)&&
  g.roleEpoch===BigInt(a.epoch)&&g.epoch===g.roleEpoch&&g.operator===ZeroAddress&&
  g.paused&&g.active===ZeroHash&&g.pending===0n&&g.attestation===ZeroHash&&
  g.position===0n&&g.margin===0n&&g.marginDeficit&&g.riskBreach,'STATE_CHANGED')
 if(p===postRotation&&p.chain===pins.chain)for(const [k,v]of Object.entries(fixed))if(k!=='revision')check(g[k]===v,'POST_ROTATION_DRIFT')
 if(index===0)ready(g,p)
 else check(g.first.size===0n&&g.first.freeMargin===0n&&C.plan(g).action==='reconciler','WITNESS_CHANGED')
}
function reserve(kv,slot,entry){
 // Synchronous Durable Object kv or an equivalent atomic local store. No await.
 check(!kv.get(slot),'SLOT_SPENT')
 kv.put(slot,entry)
}
async function confirmed(call,record,p){
 check(record?.tx&&C.hash(record.tx)&&C.hash(record.calldataHash),'UNCERTAIN')
 const receipt=await R.inspect(call,{role:record.role,tx:record.tx,nonce:BigInt(record.nonce),calldataHash:record.calldataHash},p)
 check(receipt.finality==='FINALIZED','RECOVERY_REQUIRED')
 return receipt
}
// Bind dependencies only during private service construction. Neither inputs from
// the coordinator nor a mutable role name are accepted by the signing callback.
function privateRole(role,a,p,port){
 check(roles.includes(role)&&Object.isFrozen(a)&&Object.isFrozen(a.limits),'INVALID_GRANT')
 checkGrant(a,p)
 const index=roles.indexOf(role),slot=p.market+'/'+role,kv=port.kv
 async function guard(){
  const c=await port.control()
  check(c?.stopped===0&&c.emergency_stop===0&&c.generation===a.generation&&c.grant===a.id,'EMERGENCY_STOP')
  checkGrant(a,p)
 }
 return async function step(firstHash){
  const existing=kv.get(slot)
  check(!existing||existing.grant===a.id&&existing.role===role,'SLOT_SPENT')
  check(index?C.hash(firstHash):firstHash===undefined,'INVALID_STEP')
  if(existing&&!existing.tx)check(false,'UNCERTAIN')
  // Existing hashes are only ever read, including after emergency stop.
  const io=port.reads(),call=io.call
  if(!existing)await guard()
  if(index){
   const proof=await port.witnessProof()
   check(proof?.grant===a.id&&proof.role==='witness'&&proof.tx===firstHash&&proof.state==='FINALIZED','NO_SESSION_WITNESS')
  }
  const first=index?await confirmedWitness(call,firstHash,p,a):null
  if(existing){
   const seen=await confirmed(call,existing,p)
   const g=await C.snapshot(call,p)
   check(seen.fields.next===BigInt(a.seq)&&seen.fields.size===0n&&seen.fields.freeMargin===0n,'EVENT_MISMATCH')
   if(index===0){
    check(g.first.evidence===seen.fields.evidence&&g.first.observedAt===seen.fields.observedAt&&
     g.sequence+1n===BigInt(a.seq)&&g.first.next===BigInt(a.seq)&&now()<existing.until,'EXPIRED_OR_REVOKED')
   }else{
    check(seen.block>first.block&&seen.fields.sourceA===first.fields.evidence&&seen.fields.start===first.fields.observedAt&&
     seen.fields.end>seen.fields.start&&g.sequence===BigInt(a.seq)&&g.revision===BigInt(a.revision)+2n&&
     g.roleEpoch===BigInt(a.epoch)&&g.first.evidence===ZeroHash&&g.positionAt===seen.fields.start&&
     g.marginAt===seen.fields.start&&g.positionFresh&&g.marginFresh&&g.riskBreach&&g.marginDeficit&&
     g.position===0n&&g.margin===0n&&g.paused&&g.operator===ZeroAddress,'CREDIT_FORBIDDEN')
   }
   if(existing.state!=='FINALIZED')kv.put(slot,{...existing,state:'FINALIZED'})
   return {state:'FINALIZED',tx:existing.tx}
  }
  if(typeof APPROVED_PAIR_DIGEST==='undefined'){
   const {JsonRpcProvider}=require('../../vault/node_modules/ethers')
   check(/anvil/i.test(await call('web3_clientVersion'))&&p.amm.toLowerCase()!==pins.amm.toLowerCase()&&
    p.mandate.toLowerCase()!==pins.mandate.toLowerCase()&&p.market.toLowerCase()!==pins.market.toLowerCase()&&
    port.localProvider instanceof JsonRpcProvider&&port.localProvider._getConnection().url==='http://127.0.0.1:18676','LOCAL_ONLY')
  }
  if(sealed!==null){
   check(typeof port.checkpoint==='function'&&typeof port.independent==='function','INVALID_RELEASE')
   await require('./activation.cjs').anchor(call,a,p,now(),!index)
  }
  const g=await A.details(call,await C.snapshot(call,p),p)
  assertStage(g,p,a,index)
  if(first)check(BigInt(g.block.number)>BigInt(first.block)&&g.first.evidence===first.fields.evidence&&
   g.first.observedAt===first.fields.observedAt,'WITNESS_CHANGED')
  const timing=schedule(g,now(),{need:true,session:true,gasReady:g.gas[role]>0n,rpc:port.rpcSeconds})
  const required=(2-index)*timing.one
  check(timing.renewal&&a.expires-now()>required,'WINDOW_TOO_SHORT')
  if(sealed!==null){
   const v=await require('../fleet.cjs').inventory(call,g,p)
   check(v.rows.every(row=>row.reserves===0n&&row.committed===0n&&row.hedge===0n),'NOT_EMPTY')
  }
  const {info,native,context}=await port.sources(io,g)
  if(sealed!==null)require('./prices.cjs').agree(context,await require('./bridge.cjs').quotes(io,native,p))
  W.compare(info,native,p)
  check(info.position===0n&&info.free===0n,'RECORD_ONLY')
  const {tx}=W.build(role,g,info,native,p)
  const simulated=await W.simulate(io,role,g,info,native,p)
  const decoded=C.h.decodeFunctionData(W.functions[role],tx.data)
  const obs=decoded[index]
  check(simulated.simulated===true&&!simulated.blocked&&simulated.calldataHash===keccak256(tx.data)&&
   C.h.encodeFunctionData(W.functions[role],decoded)===tx.data&&tx.data.slice(0,10)===W.selectors[role]&&
   tx.to===p.mandate&&tx.from===p[role]&&tx.value==='0x0'&&obs.next===BigInt(a.seq)&&obs.user===p.account&&
   obs.market===p.market&&obs.size===0n&&obs.freeMargin===0n&&obs.evidence===simulated.evidence&&
   (!index||decoded[0]===first.fields.evidence),'INVALID_INTENT')
  const until=Number(first?first.fields.observedAt:obs.observedAt)+300
  const gasLimit=(simulated.gas*12n+9n)/10n,cost=gasLimit*simulated.gasPrice
  W.budget(gasLimit,simulated.gasPrice,simulated.balance,simulated.nonce,simulated.pendingNonce,p.gasCeiling)
  check((sealed===null||simulated.gasPrice<=BigInt(a.maxPrice))&&cost<=BigInt(a.limits[role]),'SESSION_BUDGET')
  const latest=await C.snapshot(call,p)
  if(first)await pinnedBlock(call,first)
  check(C.fingerprint(g)===C.fingerprint(latest)&&latest.gas[role]>=cost,'STATE_CHANGED')
  const nonces=await Promise.all(['latest','pending'].map(tag=>call('eth_getTransactionCount',[tx.from,tag])))
  check(nonces.every(n=>C.quantity(n)===simulated.nonce),'NONCE_BUSY')
  if(sealed!==null)await port.independent(latest,tx,simulated,native)
  const timely=()=>check(P.fresh(native.time)&&P.fresh(info.time)&&until-now()>required&&a.expires-now()>required,'STALE_OBSERVATION')
  await guard();timely()
  const key=port.privateValue()
  checkIdentity(role,key,latest,p)
  const record={grant:a.id,role,nonce:String(simulated.nonce),calldataHash:simulated.calldataHash,until,cost:String(cost)}
  reserve(kv,slot,{...record,state:'RESERVED'})
  if(port.checkpoint){await port.checkpoint(kv.get(slot));await guard();timely()}
  const intent=Transaction.from({chainId:p.chain,type:0,to:p.mandate,data:tx.data,value:0n,
   nonce:Number(simulated.nonce),gasLimit,gasPrice:simulated.gasPrice})
  intent.signature=new SigningKey(key).sign(intent.unsignedHash)
  const raw=intent.serialized
  const signed=Transaction.from(raw)
  check(signed.from===p[role]&&signed.to===p.mandate&&signed.value===0n&&signed.chainId===BigInt(p.chain)&&
   signed.data===tx.data&&BigInt(signed.nonce)===simulated.nonce&&signed.gasLimit===gasLimit&&signed.gasPrice===simulated.gasPrice,'SIGNATURE_MISMATCH')
  kv.put(slot,{...record,tx:signed.hash,state:'RECOVERY_REQUIRED'})
  if(port.checkpoint)await port.checkpoint(kv.get(slot))
  await guard();timely()
  check(await port.submit(raw)===signed.hash,'UNCERTAIN')
  return {state:'SUBMITTED',tx:signed.hash}
 }
}
async function pinnedBlock(call,first){
 const n='0x'+first.block.toString(16),b=await call('eth_getBlockByNumber',[n,false])
 check(b?.number===n&&b.hash===first.blockHash,'WITNESS_REORG')
 return b
}
async function confirmedWitness(call,tx,p,a){
 const first=await R.inspect(call,{tx,role:'witness'},p)
 check(first.finality==='FINALIZED'&&first.fields.next===BigInt(a.seq)&&first.fields.size===0n&&
  first.fields.freeMargin===0n&&first.block>Number(a.block),'WITNESS_NOT_FINAL')
 return first
}
// One alarm advances at most one private operation. Stop scheduling on uncertainty.
// The store is a single serialized coordinator. No secret or signed bytes cross it.
async function advance(kv,a,services){
 const slot=a.market+'/cycle',old=kv.get(slot)
 check(!old||old.grant===a.id,'SLOT_SPENT')
 if(old?.state==='COMPLETE')return old
 const second=!!old?.first
 const result=second?await services.reconciler(old.first):await services.witness()
 check(C.hash(result.tx)&&['SUBMITTED','FINALIZED'].includes(result.state),'INVALID_RESPONSE')
 check(!old?.pending||old.pending===result.tx,'SUBMISSION_CHANGED')
 const next={grant:a.id,...(second?{first:old.first}:{})}
 if(result.state==='SUBMITTED')Object.assign(next,{state:'AWAITING_FINALITY',pending:result.tx})
 else if(second)Object.assign(next,{state:'COMPLETE',second:result.tx})
 else Object.assign(next,{state:'WITNESS_CONFIRMED',first:result.tx})
 check(kv.get(slot)?.state===old?.state,'CONCURRENT_ADVANCE')
 kv.put(slot,next)
 return next
}
module.exports={makePlan,privateRole,advance,checkGrant,assertStage,reserve}
