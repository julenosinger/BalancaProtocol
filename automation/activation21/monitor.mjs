import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import cfg from '../config.cjs'
import guard from './guards.cjs'
import model from './collect.cjs'
import C from '../chain.cjs'
import nets from '../networks.cjs'
import {sample} from './oracle.mjs'
const key=ENVIRONMENT21,chain=nets.profiles[key].network.chain
const id='activation21/'+chain
const interval=300000
function service(env){
 guard.locked(env,key)
 return env.CYCLES.getByName(id)
}
export class ActivationCycle extends DurableObject{
 async refresh(){
  guard.locked(this.env,key)
  const storage=this.ctx.storage,db=this.env.DB
  const start=Date.now(),slot=Math.floor(start/interval)
  const next=(slot+1)*interval+10000
  if(this.running)return
  this.running=true
  try{
   await storage.setAlarm(next)
   const pending=await storage.get('pending')
   if(pending)await this.#persist(pending)
   const lock=crypto.randomUUID()
   const lease=await db.prepare('INSERT INTO activation_leases(chain,slot,expire,token) VALUES(?,?,?,?) ON CONFLICT(chain) DO UPDATE SET slot=excluded.slot,expire=excluded.expire,token=excluded.token WHERE activation_leases.slot<excluded.slot AND activation_leases.expire<=?')
    .bind(chain,slot,start+90000,lock,start).run()
   if(lease.meta.changes!==1)return
   let report
   try{
    const controls=await db.prepare('SELECT stopped,emergency_stop,generation FROM release21 WHERE singleton=1 AND chain=?').bind(chain).first()
    cfg.check(controls?.stopped===1&&controls.emergency_stop===0,'EMERGENCY_STOP')
    const read=C.clients(AbortSignal.timeout(26000),undefined,key)
    let rpcError=null
    const [ledger,quote,witness,reconciler]=await Promise.all([
     model.headers(key,read.call).catch(e=>{rpcError=cfg.reason(e);return null}),
     key==='testnet'?sample(this.env):this.env.ORACLE.sample(),
     key==='mainnet'?this.env.WITNESS.inspect():null,key==='mainnet'?this.env.RECONCILER.inspect():null])
    const roles={...quote.signers,...(witness&&reconciler?{witness,reconciler}:{})}
    report={...model.combine(key,ledger,quote.market,roles),controls,rpcError}
   }catch(e){report={key,chain,error:cfg.reason(e),maySign:false,writes:0}}
   const completed=Date.now()
   const doc={...report,slot,started:start,completed,elapsedMs:completed-start,next}
   const serialized=JSON.stringify(doc)
   await storage.put('pending',serialized)
   await this.#persist(serialized)
  }finally{this.running=false}
 }
 async #persist(raw){
  const doc=JSON.parse(raw)
  cfg.check(doc.key===key&&doc.chain===chain&&doc.writes===0&&!doc.maySign,'WRONG_CHAIN')
  const q=s=>this.env.DB.prepare(s)
  await this.env.DB.batch([
   q('INSERT OR IGNORE INTO activation_samples VALUES(?,?,?,?)').bind(chain,doc.slot,doc.completed,raw),
   q('DELETE FROM activation_samples WHERE chain=? AND slot<?').bind(chain,doc.slot-2016),
   q('DELETE FROM role_observations WHERE chain=? AND height < (SELECT min(height) FROM (SELECT height FROM role_observations WHERE chain=? ORDER BY height DESC LIMIT 5000))').bind(chain,chain)])
  await this.ctx.storage.delete('pending')
 }
 async alarm(){
  return this.refresh()
 }
 async status(){
  guard.locked(this.env,key)
  const row=await this.env.DB.prepare('SELECT body FROM activation_samples WHERE chain=? ORDER BY slot DESC LIMIT 1').bind(chain).first()
  if(!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(Date.now()+100)
  const doc=row?JSON.parse(row.body):null
  cfg.check(!doc||doc.chain===chain&&doc.key===key&&doc.maySign===false&&doc.writes===0,'WRONG_CHAIN')
  return {version:'2.1',chain,key,maySign:false,writes:0,observed:doc,stale:!doc||Date.now()-doc.completed>interval*2}
 }
}
export default class extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async status(...args){cfg.check(args.length===0,'DENIED_TASK');return service(this.env).status()}
 async scheduled(){return service(this.env).refresh()}
}
