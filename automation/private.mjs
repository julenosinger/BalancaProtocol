import {WorkerEntrypoint} from 'cloudflare:workers'
import policy from './policy.cjs'
// ROLE is fixed at build time. Only service RPC can invoke this diagnostic.
export default class extends WorkerEntrypoint {
  async inspect(task){return policy.review(this.env,ROLE,task)}
  fetch(){return new Response(null,{status:404})}
}
