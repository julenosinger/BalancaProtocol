import {DurableObject} from 'cloudflare:workers'
import {drill} from './controlled/drill.mjs'
import rehearsal from './rehearsal.cjs'
import admission from './admission.cjs'
import observer from './observer.cjs'
import logic from './cycle.cjs'
import cfg from './config.cjs'
import {serve} from './status.mjs'

export class MarketCycle extends DurableObject {
 async collect(key){
  cfg.validate(this.env)
  await logic.control(this.env.DB)
  const storage=this.ctx.storage.kv
  await observer.sample(storage,key,this.env)
  await logic.control(this.env.DB)
  await admission.diagnose(storage,key,this.env)
  await logic.control(this.env.DB)
  const paired=cfg.pins===cfg.postRotation?(io,p,clock)=>drill(this.env,io,p,clock):undefined
  await rehearsal.sample(storage,key,this.env,Date.now,paired)
 }
 report(key){return {rehearsal:rehearsal.report(this.ctx.storage.kv,key),...observer.status(this.ctx.storage.kv,key),admission:admission.report(this.ctx.storage.kv,key)}}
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
 return new Response(logic.stringify({version:'1.7',profile:cfg.release,consumption:admission.totals(rows),historical:true,maySign:false,writes:0,rows}),{
  headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=30','X-Content-Type-Options':'nosniff'}})
}
export default {
 async scheduled(_,env){
  // Cron is a watchdog. The DO alarm and the cron share the same lease.
  await env.CYCLES.getByName(logic.key).tick()
  // Scheduled observation only. HTTP readers cannot trigger a paid RPC.
  await observer.collectByEnvironment(key=>scope(env,key).collect(key))
 },
 async fetch(request,env){
  if(new URL(request.url).pathname==='/multichain'&&request.method==='GET')return reports(env)
  try{return await serve(request,env)}catch{return new Response('Status unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
 }
}
