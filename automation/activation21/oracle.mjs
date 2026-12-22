import {WorkerEntrypoint} from 'cloudflare:workers'
import cfg from '../config.cjs'
import guard from './guards.cjs'
import model from './collect.cjs'
const key=ENVIRONMENT21
// Only the internal coordinator owns this capability. It has no way to submit data.
export default class extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async sample(...args){
  cfg.check(args.length===0,'DENIED_TASK')
  return sample(this.env)
 }
}
export async function sample(env){
  const chain=guard.locked(env,key)
  const [market,reporter,verifier]=await Promise.all([model.tape(key),env.REPORTER.inspect(),env.VERIFIER.inspect()])
  cfg.check(market.chain===chain&&reporter.chain===chain&&verifier.chain===chain,'WRONG_CHAIN')
  return {market,signers:{reporter,verifier}}
}
