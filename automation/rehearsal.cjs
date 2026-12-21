'use strict'
// Scheduled observation only. No user input, service binding or broadcast capability.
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
 const a=storage.get('admission14/'+namespace),main=storage.get('rpc13/'+namespace)
 if(prior?.next>now||a?.inProgress||a?.error||!a?.result||a.cost?.retryAt>now||main?.result?.cost?.retryAt>now||
   main?.result?.metrics?.primary?.error&&main.next>now)return
 const day=Math.floor(now/86400000),used=prior?.day===day?prior.used:0
 if(used+cap>24*cap)return
 const lease={day,used:used+cap,next:now+interval,at:new Date(now).toISOString(),inProgress:true}
 storage.put(slot,lease)
 const signal=AbortSignal.timeout(30000),m=meter(cap)
 const io=C.clients(signal,undefined,key)
 io.call=scoped(alchemy(credential,signal,fetch,key,m))
 io.l1=alchemy(credential,signal,fetch,key,m,'hyperevm-'+key)
 const data=await run(io,p,clock)
 storage.put(slot,{...lease,inProgress:false,used:used+m.stats.estimatedCU,next:Math.max(lease.next,m.stats.retryAt),
  cost:m.stats,data:JSON.parse(require('./cycle.cjs').stringify(data))})
}
function report(storage,key){
 return storage.get('simulation16/'+require('./fleet.cjs').context(key).namespace)||null
}
module.exports={sample,report,rehearse}
