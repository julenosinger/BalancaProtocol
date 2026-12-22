// Separate opt-in release only. Never bundled into build23 or the public preview.
// One RPC capability per attempt. Holding it keeps the signer's own first reading
// private to this invocation. A lost session must restart at observation.
import {WorkerEntrypoint,RpcTarget} from 'cloudflare:workers'
import priv from './private23.cjs'
import snapshot from './state23.cjs'
class Attempt extends RpcTarget {
 #engine
 constructor(engine){super();this.#engine=engine}
 async observe(){
  try{return await this.#engine.observe()}catch{throw Error('NO_VERIFIED_OBSERVATION')}
 }
 async seal(request){
  try{return await this.#engine.seal(request)}catch{throw Error('PROOF_REFUSED')}
 }
}
export class V5PrivatePilot extends WorkerEntrypoint {
 fetch(){return new Response(null,{status:404})}
 begin(...args){
  if(args.length)throw Error('DENIED')
  try{return new Attempt(priv.privateRole(this.env,snapshot.release,ROLE23))}
  catch{throw Error('PILOT_DISABLED')}
 }
}
