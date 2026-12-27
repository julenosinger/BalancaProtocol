// Isolated identity for the new gas payer. No public route, signer,
// transaction submission, service bindings or authority on V5.
import {WorkerEntrypoint} from 'cloudflare:workers'
import {computeAddress} from '../identity-ethers.mjs'
export default class extends WorkerEntrypoint {
 // The runtime requires a registered handler. Reject every HTTP method,
 // independently of the disabled subdomain and absence of routes.
 fetch(){return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}})}
 async identity(){
  try{
   const address=computeAddress(this.env.EXECUTOR_239_GAS_KEY)
   if(address!==this.env.EXECUTOR_239_ADDRESS)throw Error()
   return {chain:99901,address,enabled:false,maySign:false}
  }catch{
   return {chain:99901,enabled:false,maySign:false}
  }
 }
}
