// Narrow named service binding. The preview cannot access the default entrypoint.
import {WorkerEntrypoint} from 'cloudflare:workers'
import source from './state23.cjs'
import monitor from '../activation21/v5-monitor.cjs'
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
   // Stagger the four diagnostic requests before taking a timestamp. There is
   // no shared market sample or cached authorization between signing roles.
   if(!flight)flight=new Promise(r=>setTimeout(r,({witness:0,reconciler:1450,reporter:2900,verifier:4350})[role]))
    .then(()=>typeof MONITORED_V5==='undefined'?source.status():monitor.diagnostics(plan)).finally(()=>flight=null)
   const observation=await flight
   return {...b,identity,authorizedOnChain:observation.contract==='PAUSED_GENESIS'||observation.contract==='VERIFIED_V5',...observation}
  }catch{return {...b,identity,error:'UNAVAILABLE'}}
 }
}
