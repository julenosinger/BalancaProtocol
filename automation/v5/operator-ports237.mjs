// Opt-in private services. Independent deployments, secrets and environment per port.
// A role mismatch or missing financial grant must fail before reaching a signer.
import {WorkerEntrypoint} from 'cloudflare:workers'
import {Wallet,Interface} from './operator-ethers232.mjs'
import Chain from '../chain.cjs'
import State from './state23.cjs'
import Private from './private23.cjs'
import Settlement from './settlement235.cjs'
import Ports from './operator237.cjs'
import F from './finality.cjs'
const p=State.release
function allowed(env,role){
 F.check(PORT237===role&&env.V5_ROLE===role&&env.V5_PLAN===p.planHash&&env.CHAIN_ID===String(p.chain)&&
  env.ENVIRONMENT===p.network&&!Object.keys(env).some(k=>/PRIVATE_KEY|SEED|PASSWORD|MNEMONIC/.test(k)&&
  !(role==='executor'&&k==='AGENT_PRIVATE_KEY')),'SCOPE')
}
export class V5Finality extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async pair(chain,tx){
  allowed(this.env,'finality')
  try{return await Ports.pair(p,chain,tx,this.env.ALCHEMY_READ_KEY)}
  catch{throw Error('FINALITY_NOT_VERIFIED')}
 }
}
async function readState(trader){
 const io=Chain.clients(AbortSignal.timeout(12000),undefined,p.network)
 const s=await State.state(p,io,trader)
 F.check(s.verified,'UNVERIFIED')
 const extra=new Interface(['function positionAt() view returns(uint256)',
  ...['marginFresh','marginDeficit','nativeAligned'].map(k=>'function '+k+'() view returns(bool)')])
 await Promise.all(['positionAt','marginFresh','marginDeficit','nativeAligned'].map(async k=>{
  const output=await io.direct('eth_call',[{to:p.mandate,data:extra.encodeFunctionData(k)},s.block.number])
  s[k]=extra.decodeFunctionResult(k,output)[0]
 }))
 await Chain.canonical(io.direct,s.block)
 return s
}
function executor(env){
 allowed(env,'executor')
 F.check(env.DRY_RUN==='false'&&env.AUTOMATION_ENABLED==='true'&&env.AUTO_HEDGE_ENABLED==='true'&&
  env.DB&&Number.isSafeInteger(+env.MAX_DAILY_WRITES)&&+env.MAX_DAILY_WRITES>0,'DISABLED')
 let agent
 try{agent=new Wallet(env.AGENT_PRIVATE_KEY)}catch{throw Error('AGENT_UNAVAILABLE')}
 F.check(agent.address===env.AUTHORIZED_API_AGENT,'WRONG_AGENT')
 return Ports.transport(p,{db:env.DB,dailyWrites:+env.MAX_DAILY_WRITES,agent,control:Private.store(env.DB,p,'operator'),
  readState,observe:()=>State.collect(p,true)})
}
export class V5Executor extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async ready(chain,account){try{return await executor(this.env).ready(chain,account)}catch{return false}}
 async submitIOC(input){
  try{return await executor(this.env).submitIOC(input)}
  catch{throw Error('VERIFY_JOURNAL_AND_CLOID')}
 }
 async lookupIOC(chain,account,id,evidence){
  allowed(this.env,'executor')
  return Settlement.observer(p).lookupIOC(chain,account,id,evidence)
 }
}
