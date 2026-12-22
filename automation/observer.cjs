'use strict'
// A separate observation namespace. No private service, account key, or signing callback.
const C=require('./chain.cjs')
const {check,reason}=require('./config.cjs')
const {alchemy,audit,probe}=require('./audit/providers.cjs')
const fleet=require('./fleet.cjs')
const {profiles}=require('./networks.cjs')
const {retryAt}=require('./telemetry.cjs')
const keys=Object.freeze(Object.keys(require('../multi/registry.js').chains))
const costs=Object.freeze({eth_chainId:0,eth_getBlockByNumber:20,eth_getBalance:20,eth_getCode:20,
 eth_call:26,eth_estimateGas:20,eth_gasPrice:20,eth_getTransactionCount:20})
// 24k of each original allowance is reserved for bounded, on-demand V4 reads.
const daily=246000,perSample=1200
function meter(remaining,paired=false){
 const sessions=paired===true?2:1
 const stats={requests:0,methods:{},estimatedCU:0,headersMs:0,successHTTP:0,rateLimits:0,retryAt:0}
 return {stats,charge(body){
  const calls=[].concat(body)
  const units=calls.reduce((n,q)=>{check(Object.hasOwn(costs,q.method),'RPC_DENIED');return n+costs[q.method]},0)
  check(stats.estimatedCU+units<=Math.min(perSample*sessions,remaining)&&stats.requests<24*sessions,'CU_BUDGET')
  stats.estimatedCU+=units
  for(const {method} of calls)stats.methods[method]=(stats.methods[method]||0)+1
  stats.requests++
 },record(start,status,after){
  stats.headersMs+=Math.max(0,Date.now()-start)
  if(status===429)stats.rateLimits++
  if(status>=200&&status<300)stats.successHTTP++
  stats.retryAt=Math.max(stats.retryAt,retryAt(after,Date.now()))
 }}
}
// Cache successful static reads only within one endpoint and one comparison.
// Never memoize canonical headers, head, balance, simulation or a failed promise.
function scoped(call){
 const cache=new Map()
 return async(method,args=[])=>{
  if(method!=='eth_getCode'||!/^0x[0-9a-f]+$/i.test(args[1]))return call(method,args)
  const key=JSON.stringify([method,args])
  if(!cache.has(key))cache.set(key,call(method,args).catch(e=>{cache.delete(key);throw e}))
  return cache.get(key)
 }
}
function instrument(call,metrics,label){
 const stats=metrics[label]={calls:0,completed:0}
 return async(method,args)=>{
  stats.calls++
  try{const result=await call(method,args);stats.completed++;return result}
  catch(e){if(!stats.error){stats.error=reason(e);stats.method=method}throw e}
 }
}
async function candidate(env,credential,signal,m,metrics){
 const primary=instrument(scoped(alchemy(credential,signal,fetch,env,m)),metrics,'primary')
 const secondary=instrument(scoped(C.clients(signal,undefined,env).call),metrics,'secondary')
 const result=await probe(primary,secondary,(a,b)=>audit(a,b,env,metrics),async call=>{
  if(!profiles[env].deployment)return require('./audit/providers.cjs').single(call,env)
  const g=await C.monitorSnapshot(call,profiles[env].deployment)
  return {block:g.block,market:g.marketId,paused:g.paused,sequence:g.sequence,revision:g.revision,
   ...await fleet.inventory(call,g,profiles[env].deployment)}
 })
 return result
}
function credentialFor(key,env){
 return key==='testnet'?env.ALCHEMY_API_KEY:key==='mainnet'?env.ALCHEMY_MAINNET_API_KEY:undefined
}
// Cron can arrive milliseconds before a provider deadline. Sleep only for
// near-boundary jitter, then re-read the lease. Never shorten Retry-After.
async function waitBoundary(storage,slot,clock=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms))){
 const row=storage.get(slot),now=clock()
 const remaining=row?.next-now
 if(row?.completed===true&&row.slot<Math.floor(now/300000)&&remaining>0&&remaining<=1000){
  await wait(remaining)
 }
}
async function sample(storage,key,env,run=candidate,inspect=fleet.inspect,now=Date.now){
 const {namespace,c}=fleet.context(key)
 if(c.family==='Elysium')check(!env.ALCHEMY_API_KEY||env.ALCHEMY_API_KEY!==env.ALCHEMY_MAINNET_API_KEY,'DUPLICATE_CREDENTIAL')
 const slot='rpc13/'+namespace
 if(now===Date.now)await waitBoundary(storage,slot)
 const old=storage.get(slot)||{},start=now()
 // Cron may drift by seconds. Keep explicit provider cooldowns and active leases intact.
 // A verified change of identity invalidates a stale role verdict, never a transport cooldown.
 const replacement=key==='testnet'&&profiles[key].deployment===require('./config.cjs').postRotation&&old.completed&&
  old.result?.error==='WRONG_ROLE_OR_ASSET'&&!old.result.release&&!(old.result.cost?.retryAt>start)&&old.slot<Math.floor(start/300000)
 if(!replacement&&old.next>start&&(!old.completed||old.retryUntil>start||old.slot>=Math.floor(start/300000)))return
 const day=Math.floor(start/86400000),used=old.day===day?old.used:0
 const credential=credentialFor(key,env)
 const reserved=credential?Math.max(0,Math.min(perSample,daily-used)):0
 // Synchronous DO storage lock. If work is interrupted, retain the conservative reservation.
 storage.put(slot,{...old,completed:false,day,used:used+reserved,next:start+90000})
 const m=meter(reserved),metrics={}
 const signal=AbortSignal.timeout(55000)
 let data,error
 try{
  if(credential&&run===candidate&&old.day!==day&&/^[A-Za-z0-9_-]+$/.test(credential)&&!/^(?:0x)?[a-f0-9]{64}$/i.test(credential)){
   metrics.websocket=await require('./head-event.cjs').wake(credential,fetch,key)
  }
  data=credential?await run(key,credential,signal,m,metrics):await inspect(key,signal)
  check(!signal.aborted,'TIMEOUT')
  if(!credential)error=data.network.unavailable||data.protocol?.unavailable||data.market?.unavailable
 }catch(e){error=reason(e)}
 const failures=error?(old.failures||0)+1:0
 const retryUntil=Math.max(m.stats.retryAt,failures>1?start+300000*Math.min(8,2**(failures-1)):start+90000)
 const next=Math.max(300000*(Math.floor(start/300000)+1),retryUntil)
 const result={key,release:require('./config.cjs').release,chain:c.chain,at:new Date(start).toISOString(),elapsedMs:now()-start,historical:true,
  mode:credential?'DUAL_AUDIT':'PUBLIC_ONLY',signing:false,writes:0,metrics,cost:m.stats,data:data??null,error:error||null}
 storage.put(slot,{completed:true,slot:Math.floor(start/300000),retryUntil,day,used:used+m.stats.estimatedCU,next,failures,attempts:(old.attempts||0)+1,
  successes:(old.successes||0)+(error?0:1),result})
}
function status(storage,key){
 const row=storage.get('rpc13/'+fleet.context(key).namespace)
 return row?{key,...row}:{key,waiting:true}
}
// The three networks in an environment bill the same app. Give Elysium
// priority, never issue three concurrent paid diagnostics for one key.
async function collectByEnvironment(collect){
 return Promise.all(Object.keys(profiles).map(async env=>{
  const results=[]
  for(const key of keys.filter(k=>fleet.context(k).c.env===env)){
   try{await collect(key);results.push({key,ok:true})}
   catch{results.push({key,ok:false})}
  }
  return results
 }))
}
module.exports={waitBoundary,collectByEnvironment,instrument,keys,meter,scoped,candidate,sample,status,credentialFor}
