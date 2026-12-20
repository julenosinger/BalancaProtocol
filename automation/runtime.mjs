import {DurableObject} from 'cloudflare:workers'
import logic from './cycle.cjs'
import cfg from './config.cjs'
import {serve} from './status.mjs'

export class MarketCycle extends DurableObject {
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
export default {
 async scheduled(_,env){
  // Cron is a watchdog. The DO alarm and the cron share the same lease.
  await env.CYCLES.getByName(logic.key).tick()
 },
 async fetch(request,env){
  try{return await serve(request,env)}catch{return new Response('Status unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
 }
}
