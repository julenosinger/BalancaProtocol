import open from './open20.cjs'
import desk from './desk20.cjs'
import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {drill} from './controlled/drill.mjs'
import rehearsal from './rehearsal.cjs'
import admission from './admission.cjs'
import observer from './observer.cjs'
import logic from './cycle.cjs'
import cfg from './config.cjs'
import feed from './live.cjs'
import fleet from './fleet.cjs'
import {serve,inspect} from './status.mjs'

export class MarketCycle extends DurableObject {
 async prepareMarket(q){
  cfg.validate(this.env);desk.validate(q)
  cfg.check(this.ctx.id.equals(scope(this.env,q.key).id),'WRONG_TARGET')
  const id=JSON.stringify(q)
  if(this.quoting)return this.quoting.id===id?this.quoting.flight:{error:'RPC_BUSY'}
  const flight=desk.prepare(this.ctx.storage.kv,this.env,q).finally(()=>{this.quoting=null})
  this.quoting={id,flight}
  return flight
 }
 async collect(key){
  cfg.validate(this.env)
  await logic.control(this.env.DB)
  const storage=this.ctx.storage.kv
  await observer.sample(storage,key,this.env)
  await logic.control(this.env.DB)
  await admission.diagnose(storage,key,this.env)
  await logic.control(this.env.DB)
  const paired=cfg.pins===cfg.postRotation?(io,p,clock)=>drill(this.env,io,p,clock):undefined
  if(admission.report(storage,key)?.result?.protocol?.paused===false)
   return rehearsal.sample(storage,key,this.env,Date.now,open.assess)
  await rehearsal.sample(storage,key,this.env,Date.now,paired)
 }
 report(key){return {marketReads:this.ctx.storage.kv.get('desk20/'+fleet.context(key).namespace),rehearsal:rehearsal.report(this.ctx.storage.kv,key),...observer.status(this.ctx.storage.kv,key),admission:admission.report(this.ctx.storage.kv,key)}}
 async projection(key,quotes){
  cfg.validate(this.env)
  const {namespace,c}=fleet.context(key)
  cfg.check(c.family==='Elysium'&&this.ctx.id.equals(scope(this.env,key).id),'INVALID_ENVIRONMENT')
  const storage=this.ctx.storage.kv
  const diag=admission.report(storage,key)
  const account=storage.get('dashboard18/'+namespace)
  // This path can only use public market data. Alchemy runs from scheduled collection.
  if(quotes&&!this.flight)this.flight=feed.cached(storage,key).finally(()=>{this.flight=null})
  const tape=quotes?await this.flight:null
  return {network:key,chain:c.chain,observed:account||null,lastError:diag?.error||diag?.steps?.dashboardError||null,tape}
 }
 async tick(){
  const now=Date.now()
  const result=await logic.run(this.ctx.storage.kv,this.env,Math.floor(now/30000))
  if(result!=='DEFERRED'){
   await this.ctx.storage.setAlarm(result.next)
   console.log(JSON.stringify({market:cfg.pins.market,status:result.status,next:result.next}))
  }
  return result
 }
 async alarm(){await this.tick()}
 state(){
  const {next,breaker,lockUntil,lastError,lastOK,outbox}=this.ctx.storage.kv.get('cycle')||{}
  const eligible=logic.due({next,breaker,lastError})
  const watchdog=Math.ceil(eligible/300000)*300000
  return {next:eligible<next?Math.min(next,watchdog):next,breaker,lastError,lastOK,busy:lockUntil>Date.now(),auditPending:!!outbox}
 }
}
const scope=(env,key)=>env.CYCLES.getByName('observer13/'+key)
async function reports(env){
 const rows=await Promise.all(observer.keys.map(async key=>{
  try{return await scope(env,key).report(key)}catch{return {key,unavailable:true}}
 }))
 return new Response(logic.stringify({version:'2.0',profile:cfg.release,consumption:admission.totals(rows),historical:true,maySign:false,writes:0,rows}),{
  headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=30','X-Content-Type-Options':'nosniff'}})
}
const app={
 async scheduled(_,env){
  // Cron is a watchdog. The DO alarm and the cron share the same lease.
  await env.CYCLES.getByName(logic.key).tick()
  // Service binding reads have a separate capped allowance.
  await observer.collectByEnvironment(key=>scope(env,key).collect(key))
 },
 async fetch(request,env){
  const url=new URL(request.url)
  if(url.pathname==='/live'&&request.method==='GET'){
   const key=url.searchParams.get('network'),quotes=!url.searchParams.has('index')
   if(!['testnet','mainnet'].includes(key)||url.search!=='?network='+key+(quotes?'':'&index=1'))return new Response(null,{status:400})
   try{
    const [view,status]=await Promise.all([scope(env,key).projection(key,quotes),key==='testnet'?inspect(env).catch(()=>null):null])
    const controls=status?{breaker:status.breaker,emergency:status.emergency,enabled:status.enabled,dryRun:status.dryRun,
     cycles:status.cycles.map(r=>({at:r.at,status:r.status,stage:r.stage,reason:r.reason}))}:null
    return new Response(logic.stringify({...view,controls,writes:0,maySign:false}),{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
   }catch{return new Response(null,{status:503})}
  }
  if(url.pathname==='/multichain'&&request.method==='GET')return reports(env)
  try{return await serve(request,env)}catch{return new Response('Status unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
 }
}
// The bounded market read is a Service Binding method, never a general RPC proxy.
export default class extends WorkerEntrypoint {
 fetch(request){return app.fetch(request,this.env)}
 scheduled(event){return app.scheduled(event,this.env)}
 prepareMarket(q){desk.validate(q);return scope(this.env,q.key).prepareMarket(q)}
}
