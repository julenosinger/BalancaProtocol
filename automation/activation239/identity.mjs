// Isolated identity for the new gas payer. No HTTP endpoint, signer,
// transaction submission, service bindings or authority on V5.
import {WorkerEntrypoint} from 'cloudflare:workers'
import {computeAddress} from '../identity-ethers.mjs'
export default class extends WorkerEntrypoint {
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
