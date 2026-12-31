'use strict'
// Build only in memory. Input is the public baseline or the separately sealed
// controller. Never print/write the private input or composed module.
const sha=s=>require('node:crypto').createHash('sha256').update(s).digest('hex')
const {protect}=require('./pressure.cjs')
function integrate(source){
 const digest=sha(source)
 const compat=digest==='48484a10f0307fd30d9705e5afe1357e9680b9a245177425db060188b74e0093'
 if(!compat&&digest!=='afbd51d213035bf8d2d7a885ff2580f9ac02e21219d228c16e9eab2aed50068d')throw Error('CONTROLLER_PIN')
 const replace=(from,to)=>{
  if(source.split(from).length!==2)throw Error('CONTROLLER_DRIFT')
  source=source.replace(from,()=>to)
 }
 replace('export function decide(', 'function originalDecision(')
 replace('export class ReadBudget', 'export const decide=('+protect.toString()+')(originalDecision,'+compat+')\nexport class ReadBudget')
 if(compat){
  replace('const ns=env.READ_BUDGET',`if(x.source.startsWith('HYPER_')){
   const family=x.source.replace(/_TEST$/,'')
   const a=env.READ_LIMITS?.[family],b=env.READ_LIMITS?.[family+'_TEST']
   if(!a||!b||['slots','starts','unitsPerMinute','critical','review'].some(k=>a[k]!==b[k]))
    return Response.json({why:'CONFIG',wait:1000})
  }
  const ns=env.READ_BUDGET`)
  // One upstream meter for both networks. Only quota metadata is shared.
  replace('ns.idFromName(x.source)',"ns.idFromName(x.source.replace(/^(HYPER_(?:INFO|EVM))_TEST$/,'$1'))")
  replace("s.charges.push({time:now,units})","s.charges.push({time:now,units,rank:x.rank})")
 }
 return source
}
module.exports={integrate}
