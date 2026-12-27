'use strict'
// Separate populations. No synthetic durations for unavailable phases.
const targets={balances:2000,indicative:1000,review:2000,approvalRequest:2000,intentRequest:2000,proofs:5000,dispatch:2000}
function summary(rows){
 const out={}
 for(const key of [...Object.keys(targets),'indicativeCold','indicativeWarm','priceFailure','intentWallet','approvalWallet','relayAcceptance','consentToProofs','queue','rpcAcceptance','inclusion','finality','consentToInclusion','reviewToInclusion','consentToFinality','total']){
  const values=rows.map(x=>x[key]).filter(n=>Number.isFinite(n)&&n>=0).sort((a,b)=>a-b)
  const at=q=>values.length?values[Math.ceil(q*values.length)-1]:null
  const target=targets[key]
  out[key]={n:values.length,p50:at(.5),p95:at(.95),p99:at(.99),max:at(1),...(target?{target,over:values.filter(n=>n>target).length}:{})}
 }
 return out
}
function history(){
 const rows=[]
 return {record(row){
  const keep={}
  for(const [k,x] of Object.entries(row))if(Number.isFinite(x)&&x>=0)keep[k]=Math.round(x)
  if(Object.keys(keep).length){rows.push(keep);if(rows.length>512)rows.shift()}
 },read:()=>summary(rows)}
}
module.exports={targets,summary,history}
