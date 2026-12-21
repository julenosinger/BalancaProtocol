import {WorkerEntrypoint} from 'cloudflare:workers'
import diagnostic from './controlled/diagnostic.cjs'
import identity from './key-preflight.cjs'
import chain from './chain.cjs'
import config from './config.cjs'
import policy from './policy.cjs'
// ROLE is fixed at build time. Only service RPC can invoke this diagnostic.
export default class extends WorkerEntrypoint {
  // No caller-supplied role or address. Identity readiness is never permission to sign.
  // One offline comparison requested by the private coordinator. No signed challenge,
  // caller-supplied address, chain call, or diagnostic error text.
  async identityMatch(...args){
    return {role:ROLE,matched:args.length===0&&identity.matches(this.env,ROLE),maySign:false}
  }
  async readiness(...args){
    try{
      config.check(args.length===0,'DENIED_TASK')
      const value=identity.secretFor(this.env,ROLE)
      // Post-rotation checkpoint only. Operator must still be revoked. No signing is possible here.
      const post=config.postRotation
      const live=await chain.snapshot(chain.clients(AbortSignal.timeout(30000)).call,post)
      config.check(live.epoch===live.roleEpoch&&live.witness!==config.pins.operator,'ROLE_COLLISION')
      config.check(live.witness!==live.guardian,'GUARDIAN_KEY_FORBIDDEN')
      identity.checkIdentity(ROLE,value,live,post)
      return {matched:true,maySign:false}
    }catch(e){
      console.log(JSON.stringify({role:ROLE,blocked:config.reason(e)}))
      return {matched:false,maySign:false}
    }
  }
  // The only parameter is a transient read capability from a Service Binding.
  async diagnose(port,...other){
    if(other.length||!port||typeof port.batch!=='function')return {role:ROLE,maySign:false,error:'DENIED_TASK'}
    return diagnostic.inspect(ROLE,this.env,port)
  }
  async inspect(task){
    try{return await policy.review(identity.publicPolicy(this.env,ROLE),ROLE,task)}
    catch(e){return {ok:false,error:config.reason(e)}}
  }
  fetch(){return new Response(null,{status:404})}
}
