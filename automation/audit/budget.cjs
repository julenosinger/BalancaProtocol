'use strict'
// Compare an isolated rehearsal with the exact unsigned deployment being reviewed.
// Local gas estimates do not prove funding, deployment or execution on a public chain.
const {plan}=require('../readiness.cjs')
const {check,reason}=require('../config.cjs')
const {stringify}=require('../cycle.cjs')
const {keccak256,toUtf8Bytes}=require('../readonly-ethers.mjs')
function fingerprint(p){
 const actions=p.actions.map(({name,chainId,nonce,from,to,value,dataHash})=>
  [name,chainId,String(nonce),from,to,value,dataHash])
 return keccak256(toUtf8Bytes(JSON.stringify([p.chain,p.revision,p.roles,actions])))
}
function compare(key,input,lab,wei){
 const p=plan(key,input)
 check(lab?.labOnly===true&&lab.maySign===false&&lab.chain===p.chain&&lab.planHash===fingerprint(p)&&
  lab.scope==='FINALIZED_PAUSED_CONFIGURATION','LAB_SCOPE')
 check(Array.isArray(lab.gas)&&Array.isArray(lab.steps)&&lab.gas.length===p.actions.length&&
  lab.steps.length===p.actions.length,'INCOMPLETE_REHEARSAL')
 const parse=x=>{
  check(typeof x==='string'&&/^[1-9][0-9]{0,36}$/.test(x),'INVALID_QUANTITY')
  return BigInt(x)
 }
 const price=parse(wei)
 let estimate=0n,used=0n
 const steps=p.actions.map(({name,nonce,to,dataHash},i)=>{
  const g=lab.gas[i],receipt=lab.steps[i]
  check(g?.name===name&&g.dataHash===dataHash&&receipt?.[0]===name&&Number.isSafeInteger(receipt[1])&&receipt[1]>0,'INTENT_MISMATCH')
  const units=parse(g.estimate)
  check(units>=BigInt(receipt[1]),'GAS_UNDERESTIMATE')
  estimate+=units;used+=BigInt(receipt[1])
  return {name,nonce,to,dataHash,estimate:units,illustrativeWei:units*price}
 })
 check(parse(lab.estimate)===estimate&&parse(lab.used)===used,'TOTAL_MISMATCH')
 return {scope:'LOCAL_COST_SCENARIO_ONLY',chain:p.chain,planHash:lab.planHash,steps,price,estimate,used,
  illustrativeWei:estimate*price,publicCost:null,amm:p.amm,mandate:p.mandate,maySign:false,writes:0}
}
if(require.main===module)try{
 const [key,roles,lab,price]=process.argv.slice(2)
 const load=file=>JSON.parse(require('node:fs').readFileSync(file,'utf8'))
 console.log(stringify(compare(key,load(roles),load(lab),price)))
}catch(e){console.error(reason(e));process.exitCode=1}
module.exports={compare,fingerprint}
