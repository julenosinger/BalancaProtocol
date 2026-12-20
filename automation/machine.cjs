'use strict'
const {check}=require('./config.cjs')
const graph={
 DISABLED:['IDLE'],IDLE:['CHECKING_STATE'],CHECKING_STATE:['COLLECTING_WITNESS_EVIDENCE','COLLECTING_RECONCILER_EVIDENCE','WAITING_RENEWAL'],
 COLLECTING_WITNESS_EVIDENCE:['SIMULATING_WITNESS'],SIMULATING_WITNESS:['WITNESS_SUBMITTED','WAITING_RENEWAL'],
 WITNESS_SUBMITTED:['WITNESS_CONFIRMED'],WITNESS_CONFIRMED:['COLLECTING_RECONCILER_EVIDENCE'],
 COLLECTING_RECONCILER_EVIDENCE:['SIMULATING_RECONCILER'],SIMULATING_RECONCILER:['RECONCILER_SUBMITTED','WAITING_RENEWAL'],
 RECONCILER_SUBMITTED:['VERIFYING_RECONCILIATION'],VERIFYING_RECONCILIATION:['RECONCILED'],
 RECONCILED:['WAITING_RENEWAL'],WAITING_RENEWAL:['IDLE'],
 RECOVERY_REQUIRED:['WITNESS_CONFIRMED','VERIFYING_RECONCILIATION','CHECKING_STATE'],BLOCKED:['IDLE']
}
const real=new Set(['WITNESS_SUBMITTED','WITNESS_CONFIRMED','RECONCILER_SUBMITTED','VERIFYING_RECONCILIATION','RECONCILED'])
function transition(step,to,at,mode){
 const from=step?.state||'DISABLED'
 check(Object.hasOwn(graph,to)&&Number.isSafeInteger(at),'INVALID_TRANSITION')
 check(graph[from]?.includes(to)||['BLOCKED','RECOVERY_REQUIRED'].includes(to),'INVALID_TRANSITION')
 check(!real.has(to)||mode==='LOCAL_VALIDATION','MODE_DENIED')
 return {state:to,at,from}
}
function journal(kv,ticket,clock){
 const prior=kv.get('progress')
 const steps=prior?.steps?.slice(-48)||[]
 const move=to=>{
  check(kv.get('cycle')?.lease===ticket.lease,'LEASE_LOST')
  steps.push({...transition(steps.at(-1),to,clock(),'DRY_RUN'),slot:ticket.slot})
  kv.put('progress',{steps,state:to,slot:ticket.slot})
 }
 move(steps.length?'RECOVERY_REQUIRED':'IDLE')
 move('CHECKING_STATE')
 return {steps,move}
}
// Durations in seconds. The first source alone determines the deadline.
function schedule(g,now,options={}){
 const {collection=8,rpc=6,inclusion=6,confirmations=10,gasReady=false,need=false,session=false}=options
 for(const t of [collection,rpc,inclusion,confirmations])check(Number.isSafeInteger(t)&&t>=0&&t<=300,'INVALID_TIMING')
 const one=collection+rpc+inclusion+confirmations+5
 const first=Number(g.first?.observedAt||0)
 const guardUntil=g.positionAt?Number(g.positionAt)+300:0
 const remaining=first+300-now,untilRenew=guardUntil-now-2*one
 const pending=first>0&&remaining>=0
 const viable=one*2<300&&(!pending||remaining>one)
 const due=pending||!g.positionFresh||!g.marginFresh||untilRenew<=0
 return {one,remaining:pending?remaining:null,viable,due,
  renewal:gasReady===true&&viable&&need===true&&(!g.paused||session===true)&&due,
  nextSeconds:pending?Math.max(5,Math.min(30,remaining-one)):due?120:Math.min(120,Math.max(15,untilRenew))}
}
module.exports={transition,journal,schedule}
