import {RpcTarget} from 'cloudflare:workers'
import B from './bridge.cjs'
import C from '../chain.cjs'
import cfg from '../config.cjs'
import P from '../../vault/positions.cjs'
import logic from '../cycle.cjs'
import W from '../policy.cjs'
class ReadPort extends RpcTarget {
 #io
 #role
 constructor(io,role){super();this.#io=io;this.#role=role}
 batch(side,jobs){return B.batch(this.#io,this.#role,cfg.postRotation,side,jobs)}
}
export async function drill(env,io,p,clock=Date.now){
 const start=clock(),generation=await logic.control(env.DB)
 const out={version:'1.7',historical:true,chain:p.chain,hyper:p.hyper,market:p.market,account:p.account,writes:0,maySign:false,stage:'bindings'}
 try{
  cfg.check(p===cfg.postRotation,'WRONG_TARGET')
  for(const role of ['reconciler','witness']){
   const t=clock()
   const r=await env[role.toUpperCase()].diagnose(new ReadPort(io,role))
   cfg.check(r.role===role&&r.maySign===false,'POLICY_MISMATCH')
   out[role]={...r,elapsedMs:clock()-t}
   cfg.check(!r.error&&r.matched===true,r.error||'SIGNER_UNAVAILABLE')
   await logic.control(env.DB,generation)
  }
  const a=out.witness,b=out.reconciler
  cfg.check(a.fingerprint===b.fingerprint&&a.action===b.action,'STATE_CHANGED')
  const s=out[a.action]
  cfg.check(s?.stage==='simulated'&&s.selector===W.selectors[a.action]&&s.method===W.functions[a.action],'NO_OBSERVATION_DUE')
  await C.canonical(io.call,s.simulationBlock)
  out.oldestAgeMs=clock()-Math.min(s.infoTime,s.externalHyperEVM.time)
  cfg.check(P.fresh(s.infoTime)&&P.fresh(s.externalHyperEVM.time),'STALE_OBSERVATION')
  Object.assign(out,{stage:'simulated',paused:true,blocked:s.blocked,role:a.action,method:s.method,sequence:a.sequence,block:s.simulationBlock,gas:s.gas,position:s.position,free:s.free})
 }catch(e){out.error=cfg.reason(e)}
 out.elapsedMs=clock()-start
 return out
}
