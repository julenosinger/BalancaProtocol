// Narrow named service binding. The preview cannot access the default entrypoint.
import {WorkerEntrypoint} from 'cloudflare:workers'
import source from './state23.cjs'
import guard from '../activation21/guards.cjs'
import {computeAddress} from '../identity-ethers.mjs'
const role=ROLE23,plan=source.release
let flight
export class V5Read extends WorkerEntrypoint {
 fetch(){return new Response(null,{status:404})}
 async sample(...args){
  const e=this.env,b={chain:plan.chain,role,planHash:plan.planHash,expected:plan.roles[role],maySign:false,writes:0}
  if(args.length||e.CHAIN_ID!==String(plan.chain)||e.AUTOMATION_ENABLED!=='false'||e.AUTO_HEDGE_ENABLED!=='false'||
   e.MAX_DAILY_WRITES!=='0'||e.DRY_RUN!=='true'||Object.keys(e).some(k=>k.endsWith('_PRIVATE_KEY')&&k!==SECRET23))
   return {...b,error:'DENIED'}
  const identity=guard.checkIdentity(e[SECRET23],role,plan.roles,plan.roles[role],computeAddress)
  try{
   if(!flight)flight=source.status().finally(()=>flight=null)
   const observation=await flight
   return {...b,identity,authorizedOnChain:observation.contract==='PAUSED_GENESIS',...observation}
  }catch{return {...b,identity,error:'UNAVAILABLE'}}
 }
}
