'use strict'
// Scheduled observation only. The bound drill shares this existing daily allowance.
const C=require('./chain.cjs'),W=require('./policy.cjs')
const {check,reason}=require('./config.cjs')
const {profiles}=require('./networks.cjs')
const {alchemy}=require('./audit/providers.cjs')
const {meter,scoped}=require('./observer.cjs')
const interval=3600000,cap=1200
async function rehearse(io,p,clock=Date.now){
 const out={historical:true,writes:0,maySign:false,chain:p.chain,hyper:p.hyper,market:p.market,stage:'snapshot'}
 const start=clock()
 let evidence
 try{
  const g=await C.snapshot(io.call,p)
  const role=C.plan(g).action
  out.role=role;out.sequence=g.sequence;out.snapshotMs=clock()-start
  check(role==='witness'||role==='reconciler','NO_OBSERVATION_DUE')
  // Read changing sources only after contract identity, code, roles and pause checks.
  out.stage='sources'
  evidence=await W.sources(io,p)
  const {info,native}=evidence
  out.sourcesMs=clock()-start-out.snapshotMs
  Object.assign(out,{account:p.account,position:info.position,free:info.free,infoTime:info.time,
   infoHash:info.responseHash,externalHyperEVM:{height:native.height,hash:native.hash,time:native.time}})
  out.stage='simulation'
  const r=await W.simulate(io,role,g,info,native,p)
  Object.assign(out,{stage:'simulated',method:r.method,block:r.simulationBlock,gas:r.gas,blocked:r.blocked})
 }catch(e){out.error=reason(e)}
 out.elapsedMs=clock()-start
 if(evidence)out.oldestAgeMs=clock()-Math.min(evidence.info.time,evidence.native.time)
 return out
}
async function sample(storage,key,env,clock=Date.now,run=rehearse){
 const profile=Object.hasOwn(profiles,key)&&profiles[key],p=profile?.deployment
 if(!p)return
 const credential=key==='testnet'?env.ALCHEMY_API_KEY:env.ALCHEMY_MAINNET_API_KEY
 if(!credential)return
 check(!env.ALCHEMY_MAINNET_API_KEY||env.ALCHEMY_API_KEY!==env.ALCHEMY_MAINNET_API_KEY,'DUPLICATE_CREDENTIAL')
 const namespace=require('./fleet.cjs').context(key).namespace
 const slot='simulation16/'+namespace,now=clock(),prior=storage.get(slot)
 if(prior?.pendingAudit)await flush(storage,slot,env.DB)
 const a=storage.get('admission14/'+namespace),main=storage.get('rpc13/'+namespace)
 const paired=p===require('./config.cjs').postRotation&&run!==rehearse
 const allowance=paired?2*cap:cap
 const rotated=paired&&prior?.data?.sequence==='1'&&!prior.inProgress&&!prior.data.error&&!(prior.cost?.retryAt>now)
 if((prior?.next>now&&!rotated)||a?.inProgress||a?.error||!a?.result||a.cost?.retryAt>now||main?.result?.cost?.retryAt>now||
   main?.result?.metrics?.primary?.error&&main.next>now)return
 const day=Math.floor(now/86400000),used=prior?.day===day?prior.used:0
 if(used+allowance>24*cap)return
 const history=prior?.history||[]
 const delay=paired&&history.length<6?270000:interval
 const lease={day,used:used+allowance,history,next:now+delay,at:new Date(now).toISOString(),inProgress:true}
 storage.put(slot,lease)
 const signal=AbortSignal.timeout(30000),m=meter(allowance,paired)
 const io=C.clients(signal,undefined,key)
 io.call=scoped(alchemy(credential,signal,fetch,key,m))
 io.l1=alchemy(credential,signal,fetch,key,m,'hyperevm-'+key)
 const data=await run(io,p,clock)
 if(paired){
  history.push({at:lease.at,stage:data.stage,blocked:data.blocked||null,error:data.error||null,elapsedMs:data.elapsedMs,
   oldestAgeMs:data.oldestAgeMs,witnessMs:data.witness?.elapsedMs,reconcilerMs:data.reconciler?.elapsedMs})
  if(history.length>48)history.shift()
  lease.latency=percentiles(history)
 }
 if(paired)lease.pendingAudit=true
 storage.put(slot,{...lease,inProgress:false,used:used+m.stats.estimatedCU,next:Math.max(lease.next,m.stats.retryAt),
  cost:m.stats,data:JSON.parse(require('./cycle.cjs').stringify(data))})
 if(paired)await flush(storage,slot,env.DB)
}
// Positive slots belong to the independent public provider. A negative slot records
// the scheduled binding probe without overwriting history or closing its breaker.
async function flush(storage,slot,db){
 const r=storage.get(slot)
 if(!r?.pendingAudit)return
 const d=r.data,t=Date.parse(r.at),reason=d.error||d.blocked||null
 const s=d[d.role],simulated=d.stage==='simulated'
 const status=d.error?'ERROR':reason?'BLOCKED':simulated?'SIMULATED':'OBSERVED'
 const row={mode:'DRY_RUN',release:require('./config.cjs').release,stage:d.profile==='open-v4'?'open-v4':'bindings',reason,writes:0,maySign:false,
  block:d.block,sequence:d.sequence,paused:d.paused,position:d.position,available:d.free,
  belowMinimum:d.free==null?null:BigInt(d.free)<require('./config.cjs').pins.minMargin,
  steps:[{state:reason?'BLOCKED':'WAITING_RENEWAL',at:t+d.elapsedMs}],
  gas:{witness:d.witness?.balance,reconciler:d.reconciler?.balance},elapsedMs:d.elapsedMs,
  info:s&&{at:s.infoTime,position:s.position},native:s&&{at:s.externalHyperEVM?.time,position:s.position},
  simulation:simulated?{gas:s.gas,block:s.simulationBlock,nonce:s.nonce,pendingNonce:s.nonce,method:s.method}:null,
  evidence:d}
 const saved=await db.prepare('INSERT OR IGNORE INTO cycles(market,slot,finished,status,details) VALUES(?,?,?,?,?)')
  .bind(d.market,-Math.floor(t/30000),t+d.elapsedMs,status,JSON.stringify(row)).run()
 check(saved.success,'D1_WRITE_FAILED')
 if(storage.get(slot)?.at===r.at)storage.put(slot,{...r,pendingAudit:false})
}
function report(storage,key){
 return storage.get('simulation16/'+require('./fleet.cjs').context(key).namespace)||null
}
function percentiles(history){
 const entries=history.filter(r=>r.stage==='simulated'&&!r.error)
 const fields=['elapsedMs','witnessMs','reconcilerMs','oldestAgeMs']
 return Object.fromEntries(fields.map(k=>{
  const ns=entries.map(r=>r[k]).filter(n=>Number.isSafeInteger(n)&&n>=0).sort((a,b)=>a-b)
  const rank=q=>ns[Math.ceil(ns.length*q/100)-1]??null
  return [k,{count:ns.length,p50:rank(50),p95:rank(95),p99:rank(99)}]
 }))
}
module.exports={sample,report,rehearse,percentiles,flush}
