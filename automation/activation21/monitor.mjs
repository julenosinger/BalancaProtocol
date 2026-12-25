import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import cfg from '../config.cjs'
import guard from './guards.cjs'
import model from './collect.cjs'
import C from '../chain.cjs'
import nets from '../networks.cjs'
import Analytics from './analytics236.cjs'
import Native from './el1read236.cjs'
import Events from './events236.cjs'
import Margin from './margin236.cjs'
import Gateway from './rpc234.cjs'
import Monitoring from './v5-monitor.cjs'
import {sample} from './oracle.mjs'
const key=ENVIRONMENT21,chain=nets.profiles[key].network.chain
const id='activation21/'+chain
const interval=300000
// The alarm compares the external position with the contract continuously.
// It cannot broadcast, collect a signature or consume a trader's sequence.
// Only swapAtomic commits the reconciliation as part of a public trade.
async function observePublic(env,report,now){
 const plan=PUBLIC23
 const members=await Promise.all(['witness','reconciler','reporter','verifier'].map(async role=>{
  const r=await env['V5_'+role.toUpperCase()].probe().catch(()=>null)
  return r?.role===role&&r.chain===chain&&r.identity==='MATCH'
 }))
 const service=await env.DB.prepare('SELECT enabled,safety_epoch,serial FROM v5_public_service WHERE plan=? AND chain=? AND checkpoint=?')
  .bind(plan.planHash,chain,MANUAL234A.hash).first()
 const ledger=report.ledger,account=report.market?.dedicated,v=ledger?.vault
 const actual=!!(v&&ledger.version===5&&ledger.planHash===plan.planHash&&account&&report.risk?.exposure!=null)
 report.publicSwaps={configured:service?.enabled===1&&service.safety_epoch===report.controls.generation,
  members:members.filter(Boolean).length,serial:service?.serial??null,sequence:v?.sequence??null,
  position:!actual?'UNVERIFIED':BigInt(v.position)!==BigInt(account.position)?'DIVERGENT':
   v.positionFresh&&v.marginFresh?'MATCHED':'REFRESH_IN_SWAP',broadcast:false}
 // Only stale scratch material. Preserve financial records, domain switches
 // and the immutable execution journal. A stopped chain cannot free its leases.
 if(!v||ledger.version!==5||ledger.planHash!==plan.planHash)return
 const before=Math.min(+ledger.finalized.timestamp*1000,+ledger.head.timestamp*1000,now)-3600000
 const prefix=chain+'/'+plan.planHash+'/*'
 const gc=(table,col)=>env.DB.prepare('DELETE FROM '+table+' WHERE scope IN (SELECT scope FROM '+table+
  ' WHERE '+col+'<? AND scope GLOB ? ORDER BY '+col+' LIMIT 500)').bind(before,prefix)
 await env.DB.batch([gc('v5_round','deadline'),gc('v5_reading','expires'),gc('v5_lease','deadline')])
}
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
    const v5Test=key==='testnet'&&typeof CONTINUOUS235A!=='undefined'&&CONTINUOUS235A
    const [ledger,quote,witness,reconciler,account,native]=await Promise.all([
     model.headers(key,read.call).catch(e=>{rpcError=cfg.reason(e);return null}),
     v5Test?model.tape(key).then(market=>({market,signers:{}})):key==='testnet'?sample(this.env):this.env.ORACLE.sample(),
     key==='mainnet'?this.env.WITNESS.inspect():null,key==='mainnet'?this.env.RECONCILER.inspect():null,
     typeof CONTINUOUS235A!=='undefined'&&CONTINUOUS235A?Margin.read(PUBLIC23).catch(()=>null):null,
     typeof CONTINUOUS235A!=='undefined'&&CONTINUOUS235A?
      Gateway.gateway(key)(send=>Native.observe(PUBLIC23,Monitoring.reader(key,send))).catch(()=>({state:'NATIVE_UNAVAILABLE'})):null])
    // Share the verified V5 ledger only for the scheduled display. Each
    // operational signer still reads its own fresh state before signing.
    if(v5Test)for(const role of ['reporter','verifier']){
     const live=await this.env['V5_'+role.toUpperCase()].probe().catch(()=>null)
     const match=live?.role===role&&live.chain===chain&&live.identity==='MATCH'
     quote.signers[role]={role,chain,identity:match?'MATCH':'UNVERIFIED',state:'DRY_RUN',
      authorized:!!ledger?.verifiedDeployment&&ledger.planHash===PUBLIC23.planHash,maySign:false,writes:0}
    }
    const roles={...quote.signers,...(witness&&reconciler?{witness,reconciler}:{})}
    report={...model.combine(key,ledger,quote.market,roles),controls,rpcError}
    if(typeof CONTINUOUS235A!=='undefined'&&CONTINUOUS235A)
    {
     report.release236=1
     report.native=native
     report.crossCheck=Native.compare(native,report)
     if(!['NATIVE_MATCH','EXTERNAL_ONLY'].includes(report.crossCheck)){
      report.blocked=[...new Set([...report.blocked,report.crossCheck])]
      if(report.risk?.flags)report.risk.flags.push(report.crossCheck)
     }
     await observePublic(this.env,report,start).catch(()=>{report.publicServiceError='MONITOR_UNAVAILABLE'})
     try{report.management=Margin.evaluate(PUBLIC23,report,account)}
     catch{report.managementError=account?'UNVERIFIED_OBSERVATION':'ACCOUNT_UNAVAILABLE'}
     if(ledger)try{
      report.historyChecked=await Gateway.gateway(key)(send=>Analytics.checkpoint(db,PUBLIC23,ledger,Monitoring.reader(key,send),slot))
     }catch{report.historyError='FINALITY_UNAVAILABLE'}
     if(ledger)try{report.indexed=await Events.index(db,PUBLIC23,ledger)}
     catch(e){report.eventError=e.message==='CURSOR_REORG'?'CURSOR_REORG':'INDEX_DELAYED'}
    }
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
