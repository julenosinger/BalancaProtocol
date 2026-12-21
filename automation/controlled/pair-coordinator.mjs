// One dedicated DO instance per sealed plan. HTTP is strictly observational.
import monitor,{MarketCycle as Observer} from '../runtime.mjs'
import {RpcTarget} from 'cloudflare:workers'
import {serve} from '../status.mjs'
import C from '../chain.cjs'
import cfg from '../config.cjs'
import nets from '../networks.cjs'
import gate from './activation.cjs'
import bridge from './bridge.cjs'
import driver from './driver.cjs'
import providers from '../audit/providers.cjs'
import observation from '../observer.cjs'
const a=Object.freeze(PAIR),p=cfg.postRotation,key='pair17/'+p.chain+'/'+a.id
const network=nets.profile(p).network.env
const credential=network==='testnet'?'ALCHEMY_API_KEY':'ALCHEMY_MAINNET_API_KEY'
class Port extends RpcTarget {
 #role
 #io
 constructor(env,role,meter){
  super()
  this.#role=role
  const signal=AbortSignal.timeout(70000)
  this.#io={call:providers.alchemy(env[credential],signal,fetch,network,meter),
   l1:providers.alchemy(env[credential],signal,fetch,network,meter,'hyperevm-'+network)}
 }
 batch(side,jobs){return bridge.batch(this.#io,this.#role,p,side,jobs)}
}
export class MarketCycle extends Observer {
 async tick(){
  if(!this.ctx.id.equals(this.env.CYCLES.idFromName(key)))return
  gate.environment(this.env,p,a)
  const storage=this.ctx.storage,kv=storage.kv,prior=kv.get('active')
  if(prior?.terminal)return
  if(!prior){
   const c=await this.env.DB.prepare('SELECT stopped,emergency_stop,generation,grant_id FROM controls WHERE market=?').bind(a.market).first()
   // A cron during deployment must not consume a future, still disarmed generation.
   if(c?.stopped!==0||c.emergency_stop!==0||c.generation!==a.generation||c.grant_id!==a.id)return
  }
  if(Date.now()<(a.expires-300)*1000)return storage.setAlarm((a.expires-300)*1000)
  if(prior?.next>Date.now())return storage.setAlarm(prior.next)
  // Persist the watchdog before network calls. A worker loss cannot create a second submission.
  await storage.setAlarm(Date.now()+110000)
  const call=C.clients(AbortSignal.timeout(85000),undefined,network).call
  const request=async role=>{
   const k='reservation/'+role
   cfg.check(!kv.get(k),'UNCERTAIN')
   kv.put(k,{units:2400,at:Date.now()})
   await storage.sync()
   const meter=observation.meter(2400,true)
   const result=await this.env[role.toUpperCase()].perform(new Port(this.env,role,meter))
   kv.put(k,{units:meter.stats.estimatedCU,cost:meter.stats,at:Date.now()})
   return result
  }
  const result=await driver.run(kv,this.env.DB,a,p,call,request)
  if(result.terminal)await storage.deleteAlarm()
  else if(result.next)await storage.setAlarm(result.next)
 }
 async alarm(){return this.tick()}
}
export default {
 async scheduled(_,env){await env.CYCLES.getByName(key).tick()},
 async fetch(req,env){
  if(new URL(req.url).pathname==='/multichain')return monitor.fetch(req,env)
  try{
   const c=await env.DB.prepare('SELECT stopped,emergency_stop,grant_id,generation FROM controls WHERE market=?').bind(p.market).first()
   const records=await env.DB.prepare('SELECT role,tx,state FROM pair_attempts WHERE grant_id=?').bind(a.id).all()
   const t=Math.floor(Date.now()/1000)
   let healthy=false
   try{await gate.breaker(env.DB,a);healthy=true}catch{}
   const enabled=healthy&&c?.stopped===0&&c.emergency_stop===0&&c.grant_id===a.id&&c.generation===a.generation&&t<a.expires&&t>=a.expires-300
   const state={network:p.chain,enabled,dryRun:false,signing:enabled,autoHedge:false,emergency:c?.emergency_stop!==0,
    cycles:[],receipts:records.results.filter(r=>r.tx).map(r=>({tx:r.tx,finality:r.state})),grant:a.id,expires:a.expires,
    attempts:records.results,breaker:healthy?'CLOSED':'OPEN'}
   return serve(req,env,state)
  }catch{return new Response(null,{status:503})}
 }
}
