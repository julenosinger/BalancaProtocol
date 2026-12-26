'use strict'
// Read a consistent snapshot of one Mainnet relay's counters. No packet,
// address, signature, intent, transaction hash or credential in the output.
const {DatabaseSync}=require('node:sqlite')
const {summary}=require('../../vault/latency239.cjs')
const p=require('./plan-99901.json')
function report(db,now=Date.now()){
 const end=Number(now),start=end-86400000
 if(!Number.isSafeInteger(end)||start<0)throw Error('TIME')
 const records=db.prepare(`SELECT q.stage,q.tries,t.received,t.started,t.proofStart,t.proofEnd,
  t.sent,t.ack,t.included,t.final FROM timings239 t JOIN queue q ON q.id=t.id
  WHERE t.received BETWEEN ? AND ? AND q.network LIKE ?`).all(start,end,p.chain+'/'+p.address+'/%')
 const states={},samples=[]
 let attemptedAgain=0
 for(const t of records){
  if(!['QUEUED','PREPARING','UNCERTAIN','PENDING','INCLUDED','FINALIZED','REVERTED','REFUSED','EXPIRED','CANCELLED'].includes(t.stage))throw Error('STAGE')
  states[t.stage]=(states[t.stage]||0)+1
  if(t.tries>1)attemptedAgain++
  if(t.stage!=='FINALIZED')continue
  const diff=(b,a)=>Number.isSafeInteger(b)&&Number.isSafeInteger(a)&&b>=a?b-a:null
  samples.push({queue:diff(t.started,t.received),proofs:diff(t.proofEnd,t.proofStart),
   dispatch:diff(t.sent,t.proofEnd),rpcAcceptance:diff(t.ack,t.sent),
   inclusion:diff(t.included,t.sent),finality:diff(t.final,t.included),
   admissionToProofs:diff(t.proofEnd,t.received),admissionToFinality:diff(t.final,t.received)})
 }
 const {queue,proofs,dispatch,rpcAcceptance,inclusion,finality}=summary(samples)
 const field=k=>{const {total}=summary(samples.map(x=>({total:x[k]})));return total}
 return {chain:p.chain,start,end,states,attemptedAgain,admissions:records.length,finalized:samples.length,
  ms:{queue,proofs,dispatch,rpcAcceptance,inclusion,finality,
   admissionToProofs:field('admissionToProofs'),admissionToFinality:field('admissionToFinality')}}
}
if(require.main===module){
 if(process.argv.length!==3)throw Error('Expected a relay database path')
 const db=new DatabaseSync(process.argv[2],{readOnly:true})
 try{console.log(JSON.stringify(report(db)))}finally{db.close()}
}
module.exports={report}
