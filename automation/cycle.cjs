'use strict'
const {journal,schedule}=require('./machine.cjs')
const {keccak256}=require('./readonly-ethers.mjs')
const {evaluate,authority}=require('./preflight.cjs')
const telemetry=require('./telemetry.cjs')
const {pins,validate,check,reason,release}=require('./config.cjs')
const {clients,plan,monitorSnapshot,canonical,fingerprint,hash,quantity}=require('./chain.cjs')
const {build,compare,sources,checked}=require('./policy.cjs')
const {verifyHistory,history}=require('./receipts.cjs')
const P=require('../vault/positions.cjs')
const stringify=value=>JSON.stringify(value,(_,x)=>typeof x==='bigint'?String(x):x)
const key=String(pins.chain)+':'+pins.market
const errors=new Set('INFO_FAILED L1_FAILED INFO_INVALID_OR_STALE L1_REORG_OR_STALE L1_INVALID EPOCH_CHANGED BAD_QUANTITY BAD_RPC_RESPONSE PROOF_BUILD_FAILED HEAD_READ_FAILED STATE_READ_FAILED CALL_FAILED ESTIMATE_FAILED CANONICAL_READ_FAILED BAD_BATCH WINDOW_TOO_SHORT REDIRECT_DENIED RPC_FORBIDDEN RESPONSE_TOO_LARGE RPC_UNAVAILABLE RPC_REJECTED BAD_ABI WRONG_CHAIN WRONG_NETWORK SOURCE_IDENTITY BAD_OBSERVATION BAD_AMOUNT WRONG_ROLE_OR_ASSET STALE_OBSERVATION STALE_BLOCK RPC_THROTTLED TIMEOUT SOURCE_OR_VALIDATION_FAILED BAD_FUNCTION_OR_SIGNER DIVERGENT_MARGIN DIVERGENT_POSITION REORG STATE_CHANGED ORDER_UNSETTLED OPEN_ORDERS WITNESS_MISMATCH ROLE_COLLISION UNEXPECTED_SECRET BAD_FIRST INVALID_ENVIRONMENT MARKET_NOT_PAUSED RISK_CONFIGURATION WRONG_BINDING WRONG_MARKET BYTECODE_MISMATCH GAS_LIMIT INSUFFICIENT_GAS NONCE_BUSY SIMULATION_REJECTED SOURCE_AHEAD_OF_CHAIN'.split(' '))
function safeCode(s){return errors.has(s)?s:'POLICY_FAILED'}
async function control(db,generation){
 const row=await db.prepare('SELECT stopped,emergency_stop,generation FROM controls WHERE market=?').bind(pins.market).first()
 check(row?.stopped===1&&row.emergency_stop===0&&Number.isSafeInteger(row.generation)&&row.generation>0,'EMERGENCY_STOP')
 check(generation===undefined||row.generation===generation,'CONTROL_CHANGED')
 return row.generation
}
function sourceSummary(o){
 return {source:o.source,at:o.time,position:o.position,free:o.free,hash:o.hash||o.responseHash,height:o.height}
}
async function probe(env,io,guard=async()=>{},audit={}){
 // The coordinator re-derives the intended method. Neither caller nor service supplies a transaction.
 const g=await monitorSnapshot(io.call),decision=g.paused?plan(g):{action:'observe',renewal:false,nextSeconds:120}
 audit.roles=authority(g)
 const role=decision.action
 const timing=schedule(g,Math.floor(Date.now()/1000),{rpc:audit.latency||6})
 // A custom latency estimate may move the early check, never skip the policy deadline.
 decision.nextSeconds=Math.min(decision.nextSeconds,timing.nextSeconds)
 decision.secondsPerStep=timing.one
 decision.remaining=timing.remaining
 if(role!=='observe')check(timing.viable,'WINDOW_TOO_SHORT')
 await guard()
 let result,info,native
 if(role==='observe')({info,native}=await sources(io))
 else{
  audit.move?.('COLLECTING_'+role.toUpperCase()+'_EVIDENCE')
  const policy=role==='witness'?env.WITNESS:env.RECONCILER
  // Policy and coordinator have different fetch pools and must not burst across a handoff.
  await io.handoff?.()
  await guard()
  const answer=await policy.inspect({role,fingerprint:fingerprint(g)})
  audit.policyRpc=telemetry.counters(answer?.stats)
  if(answer?.stage==='simulation')audit.move?.('SIMULATING_'+role.toUpperCase())
  check(answer?.ok===true,safeCode(answer?.error))
  check(answer.stage==='simulation','POLICY_MISMATCH')
  ;({info,native,result}=answer)
  const expected=await checked('COORDINATOR_PROOF_FAILED',()=>build(role,g,info,native))
  check(result?.simulated===true&&result.maySign===false&&expected.method===result.method&&
   expected.evidence===result.evidence&&expected.selector===result.selector&&result.calldataHash===keccak256(expected.tx.data)&&
   P.digest(result.proof)===expected.evidence,'POLICY_MISMATCH')
  check(quantity(result.simulationBlock.number)>=quantity(g.block.number),'BACKWARDS_BLOCK')
  await io.handoff?.(audit.policyRpc)
 }
 await checked('COORDINATOR_READ_FAILED',()=>Promise.all([guard(),canonical(io.call,g.block),result&&canonical(io.call,result.simulationBlock)]))
 // A valid observation must still be fresh after both service handoffs.
 // Never update source timestamps or reset age when an RPC retry completes.
 check(P.fresh(info?.time)&&P.fresh(native?.time),'STALE_OBSERVATION')
 const available=compare(info,native)
 let operational
 if(g.paused)check(plan(g).action===role,'STATE_CHANGED')
 else{
  const ledger=await require('./fleet.cjs').inventory(io.call,g,pins)
  operational=require('./open20.cjs').evaluate(g,ledger,info,native,pins)
  await guard()
 }
 if(role==='reconciler')check(decision.firstUntil-Math.floor(Date.now()/1000)>timing.one,'WINDOW_TOO_SHORT')
 const margin=role==='reconciler'&&g.first.freeMargin<available?g.first.freeMargin:available
 const status=result?.blocked?'BLOCKED':result?'SIMULATED':'OBSERVED'
 return {status,operational,reason:result?.blocked?safeCode(result.blocked):null,decision,block:g.block,paused:g.paused,
  sequence:g.sequence,roleEpoch:g.roleEpoch,first:g.first,position:g.position,margin:g.margin,marginFresh:g.marginFresh,
  riskBreach:g.riskBreach,minMargin:g.minMargin,positionAt:g.positionAt,marginAt:g.marginAt,
  belowMinimum:margin<g.minMargin,available:margin,gas:g.gas,info:sourceSummary(info),native:sourceSummary(native),
  observedOrders:0,simulation:result?{method:result.method,selector:result.selector,evidence:result.evidence,
   block:result.simulationBlock,calldataHash:result.calldataHash,gas:result.gas,price:result.gasPrice,
   nonce:result.nonce,pendingNonce:result.pendingNonce,proof:result.proof}:null,writes:0}
}
async function cycle(env,historyDue,audit={}){
 validate(env)
 const generation=await control(env.DB),guard=()=>control(env.DB,generation)
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),87000)
 try{
  if(audit.offline?.release!==release){
   audit.stage='identity'
   audit.offline=await evaluate(env,guard)
  }
  audit.rpc=telemetry.create()
  const io=clients(abort.signal,audit.rpc)
  if(historyDue){
   audit.stage='receipts'
   const recent=await env.DB.prepare('SELECT tx,block_hash,observed FROM checkpoints WHERE market=? AND finality=? AND observed>?')
    .bind(pins.market,'FINALIZED',Date.now()-86400000).all()
   // Only reuse pinned historical checkpoints. Current state must always come from the chain.
   const cached=history.map(h=>recent.results.find(r=>r.tx===h.tx&&r.block_hash===h.blockHash&&r.observed<=Date.now()))
   if(cached.every(Boolean))audit.historyAt=Math.min(...cached.map(r=>r.observed))
   else{
    const receipts=await verifyHistory(io.direct)
    await guard()
    await env.DB.batch(receipts.map(row=>env.DB.prepare(
     'INSERT OR IGNORE INTO checkpoints (market,tx,block_hash,finality,observed,event) VALUES(?,?,?,?,?,?)'
    ).bind(pins.market,row.tx,row.blockHash,row.finality,Date.now(),stringify(row))))
    audit.historyAt=Date.now()
    await new Promise(r=>setTimeout(r,1500))
   }
  }
  audit.stage='snapshot'
  const outcome=await probe(env,io,guard,audit)
  await guard()
  return outcome
 }finally{clearTimeout(timer);abort.abort()}
}
// All coordination writes use the same SQLite-backed DO. The lock is persisted before the first await.
// A crash during read-only work can lose a sample, never a signed transaction. An unflushed result is kept for replay.
// A generic validation failure is re-evaluated at most 5 minutes later.
// Provider backpressure and timeouts always retain their full persisted delay.
function due(state){
 if(state.breaker==='OPEN'&&['SOURCE_OR_VALIDATION_FAILED','MARKET_NOT_PAUSED'].includes(state.lastError?.code)&&
    Number.isSafeInteger(state.lastError.at))return Math.max(state.retryAt||0,Math.min(state.next,state.lastError.at+300000))
 return state.next
}
function acquire(kv,slot,now){
 const old=kv.get('cycle')||{}
 if(old.lockUntil>now||due(old)>now||old.slot>=slot)return null
 const entry={...old,slot,lockUntil:now+120000,lease:crypto.randomUUID()}
 kv.put('cycle',entry)
 return entry
}
function finish(kv,ticket,outcome,now){
 check(kv.get('cycle')?.lease===ticket.lease,'LEASE_LOST')
 const fail=['ERROR','BLOCKED'].includes(outcome.status)
 const provider=['RPC_THROTTLED','RPC_UNAVAILABLE','TIMEOUT','BAD_RPC_RESPONSE'].includes(outcome.reason)
 const same=provider||ticket.lastError?.stage===outcome.stage
 const failures=fail?Math.min(8,(same?ticket.failures||0:0)+1):0
 const cap=outcome.reason==='SOURCE_OR_VALIDATION_FAILED'?300:1800
 const delay=fail?Math.min(cap,60*2**(failures-1)):outcome.decision.nextSeconds
 // An alarm in a completed slot would be dropped as a duplicate until the next cron.
 const boundary=Math.floor(now/30000)===ticket.slot?(ticket.slot+1)*30000:now
 const retryAt=telemetry.blockedUntil(outcome)
 const next=Math.max(boundary,now+delay*1000,retryAt)
 const state={slot:ticket.slot,lockUntil:0,next,retryAt,failures,offline:outcome.offline||ticket.offline,breaker:fail?'OPEN':'CLOSED',
  lastHistory:fail?ticket.lastHistory||0:now,lastOK:fail?ticket.lastOK||null:now,
  lastError:fail?{at:now,code:outcome.reason,stage:outcome.stage}:ticket.lastError||null}
 // A successful cycle without receipt revalidation cannot push the next receipt check into the future.
 if(!ticket.historyDue)state.lastHistory=ticket.lastHistory||0
 if(ticket.historyAt)state.lastHistory=ticket.historyAt
 // Keep the observed round-trip cost in the next deadline, including slow failures.
 // A new fast sample decays the high-water mark by at most one second.
 const measured=Math.ceil((now-(ticket.lockUntil-120000))/1000)
 state.latency=Math.max(6,Math.min(120,measured),Math.max(0,(ticket.latency||6)-(fail?0:1)))
 const row={slot:ticket.slot,finished:now,status:outcome.status,details:stringify({...outcome,next,breaker:state.breaker})}
 kv.put('cycle',{...state,outbox:row})
 kv.delete?.('progress')
 return state
}
async function flush(kv,db){
 const prior=kv.get('cycle')
 if(!prior?.outbox)return
 const {slot,finished,status,details}=prior.outbox
 const r=await db.prepare('INSERT OR IGNORE INTO cycles(market,slot,finished,status,details) VALUES(?,?,?,?,?)')
  .bind(pins.market,slot,finished,status,details).run()
 check(r.success===true,'D1_WRITE_FAILED')
 const latest=kv.get('cycle')
 if(latest?.outbox?.slot===slot){delete latest.outbox;kv.put('cycle',latest)}
}
async function run(kv,env,slot,clock=Date.now,execute=cycle){
 const now=clock(),ticket=acquire(kv,slot,now)
 if(!ticket)return 'DEFERRED'
 await flush(kv,env.DB)
 ticket.historyDue=!ticket.lastHistory||now-ticket.lastHistory>=86400000
 const audit={...journal(kv,ticket,clock),latency:ticket.latency,offline:ticket.offline}
 let outcome
 try{outcome=await execute(env,ticket.historyDue,audit)}
 catch(err){outcome={status:'ERROR',reason:reason(err),writes:0}}
 if(kv.get('cycle')?.lease!==ticket.lease)return 'DEFERRED'
 ticket.historyAt=audit.historyAt
 outcome.stage=audit.steps.at(-1).state!=='CHECKING_STATE'?audit.steps.at(-1).state:audit.stage||'controls'
 audit.move(['ERROR','BLOCKED'].includes(outcome.status)?'BLOCKED':'WAITING_RENEWAL')
 outcome.elapsedMs=Math.max(0,clock()-now)
 outcome.release=release
 outcome.roles=audit.roles
 outcome.offline=audit.offline
 outcome.rpc=audit.rpc
 outcome.policyRpc=audit.policyRpc
 outcome.steps=audit.steps
 outcome.mode='DRY_RUN'
 const state=finish(kv,ticket,outcome,clock())
 await flush(kv,env.DB)
 return {status:outcome.status,next:state.next}
}
module.exports={due,control,cycle,acquire,finish,flush,run,probe,stringify,key}
