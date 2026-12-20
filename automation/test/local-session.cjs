'use strict'
// Signing is confined to the disposable Anvil integration. No public transport or user keys.
const {DatabaseSync}=require('node:sqlite')
const {Wallet,Transaction,keccak256,ZeroHash,ZeroAddress}=require('../../vault/node_modules/ethers')
const {pins,vars,check,reason}=require('../config.cjs')
const {secretFor,checkIdentity}=require('../key-preflight.cjs')
const {transition,schedule}=require('../machine.cjs')
const C=require('../chain.cjs'),W=require('../policy.cjs'),R=require('../receipts.cjs')
const P=require('../../vault/positions.cjs')
const url='http://127.0.0.1:18676'
const day=()=>Math.floor(Date.now()/86400000)
const now=()=>Math.floor(Date.now()/1000)
function open(file){
 const db=new DatabaseSync(file)
 db.exec(`CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY, state TEXT, at INTEGER, code TEXT);
 CREATE TABLE IF NOT EXISTS attempts(role TEXT, seq INTEGER, nonce INTEGER, tx TEXT UNIQUE, calldataHash TEXT,
 epoch INTEGER, expires INTEGER, recordOnly INTEGER NOT NULL DEFAULT 0, cost TEXT, day INTEGER, final INTEGER DEFAULT 0, UNIQUE(role,seq), UNIQUE(role,nonce));
 CREATE TABLE IF NOT EXISTS stop(flag INTEGER CHECK(flag IN (0,1)), generation INTEGER);
 INSERT INTO stop SELECT 0,1 WHERE NOT EXISTS (SELECT 1 FROM stop);`)
 const last=()=>db.prepare('SELECT * FROM journal ORDER BY id DESC LIMIT 1').get()
 const move=(to,code=null)=>{
  const s=transition(last(),to,Date.now(),'LOCAL_VALIDATION')
  db.prepare('INSERT INTO journal(state,at,code) VALUES(?,?,?)').run(s.state,s.at,code)
 }
 const pending=()=>db.prepare('SELECT * FROM attempts WHERE final=0').get()
 const guard=(generation=1)=>{
  const control=db.prepare('SELECT * FROM stop').get()
  check(control.flag===0&&control.generation===generation,'EMERGENCY_STOP')
 }
 return {db,last,move,pending,guard}
}
function feeBudget(db,role,amount,limit){
 const total=db.prepare('SELECT cost FROM attempts WHERE day=? AND role=?').all(day(),role)
  .reduce((a,r)=>a+BigInt(r.cost),0n)
 check(amount>0n&&total+amount<=limit,'DAILY_GAS')
}
// Acquire a durable single-use slot before signing. A crash with a NULL hash is
// ambiguous to the recovery loop. Only a human can release that quarantine.
function allowance(db,role,cap){
 check(['witness','reconciler'].includes(role)&&Number.isSafeInteger(cap)&&cap>0,'ROLE_CAP')
 const count=db.prepare('SELECT count(*) AS n FROM attempts WHERE role=? AND day=?').get(role,day()).n
 check(count<cap,'ROLE_CAP')
}
function reserve(store,role,seq,sim,epoch,expires,cost,limit,cap=1,recordOnly=false){
 const {db,pending,guard}=store
 db.exec('BEGIN IMMEDIATE')
 try{
  guard()
  check(!pending(),'UNCERTAIN')
  feeBudget(db,role,cost,limit)
  check(!db.prepare('SELECT 1 FROM attempts WHERE role=? AND (seq=? OR nonce=?)')
   .get(role,seq,Number(sim.nonce)),'DUPLICATE_OPERATION')
  allowance(db,role,cap)
  db.prepare('INSERT INTO attempts(role,seq,nonce,calldataHash,epoch,expires,cost,day,recordOnly) VALUES(?,?,?,?,?,?,?,?,?)')
   .run(role,seq,Number(sim.nonce),sim.calldataHash,Number(epoch),expires,String(cost),day(),Number(recordOnly))
  db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
}
// The coordinator may request only a pinned state fingerprint. No address or calldata parameter.
function signer(role,ephemeral,provider,p,source,session){
 // Freeze per-role authorization before handling any coordinator request.
 const limits=Object.freeze({...session.limits[role]})
 const recordOnly=session.recordOnly===true
 const deadline=session.expires,firstSeq=session.next
 const env={...vars,[role.toUpperCase()+'_PRIVATE_KEY']:ephemeral.privateKey}
 return async function execute(task,store,fault){
  W.parseTask(task,role)
  const {db,move,pending,guard}=store
  guard()
  check(provider._getConnection().url===url&&/anvil/i.test(await provider.send('web3_clientVersion',[]))&&
   [99801,99901].includes(p.chain)&&p.mandate!==pins.mandate&&p.amm!==pins.amm,'LOCAL_ONLY')
  check(session.enabled===true&&deadline>now()&&!pending(),'NO_AUTHORIZATION')
  const call=(m,args=[])=>provider.send(m,args)
  const g=await C.snapshot(call,p)
  check(C.fingerprint(g)===task.fingerprint&&C.plan(g).action===role&&g.epoch===g.roleEpoch&&
   BigInt(session.next)===g.sequence+1n,'STATE_CHANGED')
  check(!db.prepare('SELECT 1 FROM attempts WHERE role=? AND seq=?').get(role,session.next),'DUPLICATE_SEQUENCE')
  const key=secretFor(env,role)
  const sender=checkIdentity(role,key,g,p)
  const window=schedule(g,now(),{gasReady:g.gas[role]>0n,session:true,need:true})
  check(window.renewal,'RENEWAL_DENIED')
  if(recordOnly)check(g.paused&&g.operator===ZeroAddress&&g.sequence+1n===BigInt(firstSeq)&&limits.count===1,'RECORD_ONLY')
  const {info,native,io}=await source(g)
  W.compare(info,native,p)
  if(recordOnly)check(info.position===0n&&g.position===0n&&info.free<g.minMargin&&
   (role==='witness'||g.first.size===0n&&g.first.freeMargin===info.free),'RECORD_ONLY')
  else check(info.free>=g.minMargin&&(role!=='reconciler'||g.first.freeMargin>=g.minMargin),'MARGIN_DEFICIT')
  move('SIMULATING_'+role.toUpperCase())
  const expected=W.build(role,g,info,native,p)
  const sim=await W.simulate(io,role,g,info,native,p)
  const {tx}=expected
  const decoded=C.h.decodeFunctionData(W.functions[role],tx.data)
  const obs=decoded[role==='witness'?0:1]
  check(tx.to===p.mandate&&tx.from===sender&&tx.value==='0x0'&&tx.data.slice(0,10)===W.selectors[role]&&
   obs.user===p.account&&obs.market===p.market&&obs.next===g.sequence+1n&&obs.evidence===sim.evidence&&
   C.h.encodeFunctionData(W.functions[role],decoded)===tx.data&&keccak256(tx.data)===sim.calldataHash&&
   sim.simulated===true&&!sim.blocked,'BAD_INTENT')
  const gasLimit=sim.gas*12n/10n
  W.budget(gasLimit,sim.gasPrice,sim.balance,sim.nonce,sim.pendingNonce)
  const cost=gasLimit*sim.gasPrice
  feeBudget(db,role,cost,limits.daily)
  const expires=Number(role==='witness'?obs.observedAt:g.first.observedAt)+300
  const latest=await C.snapshot(call,p)
  check(C.fingerprint(latest)===task.fingerprint&&latest.roleEpoch===g.roleEpoch&&P.fresh(native.time)&&P.fresh(info.time)&&
   expires-now()>window.one&&now()<deadline,'STALE_OBSERVATION')
  const nonces=await Promise.all(['pending','latest'].map(k=>call('eth_getTransactionCount',[sender,k])))
  check(nonces.every(n=>C.quantity(n)===sim.nonce)&&!pending(),'NONCE_BUSY')
  guard()
  reserve(store,role,Number(obs.next),sim,g.roleEpoch,expires,cost,limits.daily,limits.count,recordOnly)
  const raw=await new Wallet(key).signTransaction({type:0,chainId:p.chain,nonce:sim.nonce,gasLimit,gasPrice:sim.gasPrice,
   to:tx.to,data:tx.data,value:0n})
  const signed=Transaction.from(raw)
  check(signed.from===sender&&signed.to===p.mandate&&signed.data===tx.data&&signed.chainId===BigInt(p.chain)&&signed.value===0n,'BAD_SIGNATURE')
  guard()
  // The signed bytes never enter SQLite or a log.
  const saved=db.prepare('UPDATE attempts SET tx=? WHERE role=? AND seq=? AND nonce=? AND tx IS NULL AND final=0')
   .run(signed.hash,role,Number(obs.next),Number(sim.nonce))
  check(saved.changes===1,'RESERVATION_LOST')
  check(fault!=='before','PRE_SEND_LOSS')
  guard()
  check(session.enabled===true&&now()<deadline&&expires-now()>window.one&&P.fresh(info.time)&&P.fresh(native.time),'STALE_BEFORE_SEND')
  const hash=await provider.send('eth_sendRawTransaction',[raw])
  check(hash===signed.hash&&fault!=='after','UNCERTAIN')
  move(role.toUpperCase()+'_SUBMITTED')
 }
}
// Resume the sole persisted operation, always by transaction hash. Never retry a send.
async function recover(store,call,p){
 const {db,move,pending}=store,row=pending()
 check(row,'NOT_PENDING')
 if(row.tx===null){
  move('RECOVERY_REQUIRED','MISSING_SUBMISSION_HASH')
  return 'UNCERTAIN'
 }
 const expected={...row,nonce:BigInt(row.nonce)}
 try{
  const receipt=await R.inspect(call,expected,p)
  if(receipt.finality!=='FINALIZED'){
   move(receipt.finality==='REVERTED'?'BLOCKED':'RECOVERY_REQUIRED',receipt.finality)
   return receipt.finality
  }
  const g=await C.snapshot(call,p)
  check(g.roleEpoch===BigInt(row.epoch)&&g.epoch===g.roleEpoch&&now()<=row.expires,'EXPIRED_OR_REVOKED')
  const witness=row.role==='witness'
  if(witness){
   check(g.first.evidence===receipt.fields.evidence&&g.first.next===BigInt(row.seq)&&
    g.first.observedAt+300n===BigInt(row.expires),'FIRST_CHANGED')
  }else{
   const prior=db.prepare("SELECT * FROM attempts WHERE role='witness' AND seq=? AND final=1").get(row.seq)
   check(prior,'NO_WITNESS')
   const first=await R.inspect(call,{...prior,nonce:BigInt(prior.nonce)},p)
   check(first.finality==='FINALIZED'&&first.block<receipt.block&&first.fields.evidence===receipt.fields.sourceA&&
    first.fields.observedAt===receipt.fields.start&&g.positionAt===receipt.fields.start&&g.sequence===BigInt(row.seq)&&
    g.first.evidence===ZeroHash&&g.positionFresh&&g.marginFresh&&
    g.margin===receipt.fields.freeMargin&&g.position===receipt.fields.size,'MISSING_RECONCILIATION')
   if(row.recordOnly)check(prior.recordOnly&&g.position===0n&&g.margin<g.minMargin&&g.marginDeficit&&g.riskBreach&&
    g.paused&&g.operator===ZeroAddress,'CREDIT_FORBIDDEN')
   else check(!prior.recordOnly&&g.margin>=g.minMargin,'MARGIN_DEFICIT')
  }
  db.exec('BEGIN IMMEDIATE')
  try{
   if(witness)move('WITNESS_CONFIRMED')
   else{move('VERIFYING_RECONCILIATION');move('RECONCILED');move('WAITING_RENEWAL')}
   db.prepare('UPDATE attempts SET final=1 WHERE tx=?').run(row.tx)
   db.exec('COMMIT')
  }catch(e){db.exec('ROLLBACK');throw e}
  return receipt.finality
 }catch(e){move('RECOVERY_REQUIRED',reason(e));throw e}
}
async function dispatch(store,call,p,actors,role,fault){
 const {move,last,guard,pending}=store
 if(pending())return recover(store,call,p)
 try{
  guard()
  if(!last()||['WAITING_RENEWAL','BLOCKED'].includes(last().state)){
   move('IDLE');move('CHECKING_STATE')
  }
  const g=await C.snapshot(call,p)
  check(C.plan(g).action===role,'WRONG_ACTION')
  if(role==='reconciler')check(last().state==='WITNESS_CONFIRMED','NO_WITNESS')
  move('COLLECTING_'+role.toUpperCase()+'_EVIDENCE')
  await actors[role]({role,fingerprint:C.fingerprint(g)},store,fault)
 }catch(e){
  move(pending()?'RECOVERY_REQUIRED':'BLOCKED',reason(e))
  throw e
 }
}
module.exports={allowance,open,reserve,feeBudget,signer,url,dispatch,recover}
