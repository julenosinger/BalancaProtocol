'use strict'
// Static gas projection from public CI fixtures only. No file, network,
// deployment, wallet or transaction APIs. Amounts stay in gas and wei.
const a=require('node:assert/strict')
function estimate(rows,priceWei){
 a.deepEqual(rows.map(r=>r.kind),['local creation','approval','approval','join','sell','buy','reverted','exit','exit'])
 const gas=rows.map((r,i)=>{
  a.ok(typeof r.gas==='string'&&/^[1-9][0-9]{0,8}$/.test(r.gas))
  a.ok(Number.isSafeInteger(r.block)&&r.block>0&&(!i||r.block>rows[i-1].block))
  return BigInt(r.gas)
 })
 const section=(from,to)=>{
  const count=gas.slice(from,to).reduce((x,y)=>x+y,0n)
  return {units:String(count),scenarioWei:priceWei===null?null:String(count*priceWei)}
 }
 // Resolve cost ownership instead of combining the creator, liquidity
 // provider and fee-paying executor in an apparent single balance.
 const byPayer={creator:section(0,1),providerSetup:section(1,4),providerExits:section(7,9),
  executorSettled:section(4,6),executorRevert:section(6,7)}
 a.equal(Object.values(byPayer).reduce((sum,x)=>sum+BigInt(x.units),0n),BigInt(section(0,9).units))
 return {byPayer,create:section(0,1),seedApprovals:section(1,3),deposit:section(3,4),setup:section(0,4),
  sell:section(4,5),buy:section(5,6),reverted:section(6,7),exits:section(7,9),recorded:section(0,9)}
}
function summarize(samples,fees){
 a.equal(samples.length,2)
 let priceWei=null
 if(fees?.status==='WITHIN_CAP'){
  a.ok(fees.eligible===false&&Object.keys(fees.methods).length>=2)
  a.match(fees.observedWei,/^[1-9][0-9]{0,26}$/)
  a.match(fees.block,/^[1-9][0-9]*$/)
  priceWei=BigInt(fees.observedWei)
 }
 const cases=samples.map((local,i)=>{
  a.ok(local.localOnly===true&&local.chain===99901)
  return {fixture:i===0?'0.001':'0.002',gas:estimate(local.rows,priceWei)}
 })
 return {cases,block:priceWei===null?null:fees.block,priceWei:priceWei===null?null:String(priceWei),
  basedOn:'LOCAL_GAS_UNITS_AND_HISTORICAL_MAX_FEE_SAMPLE',
  excluded:['two extra trader approvals','fees outside this chain','operating costs'],
  unmeasured:{guardianPause:null,guardianResume:null,customerApprovals:null,externalFees:null},
  actualCost:false,liveGasEstimate:false,deploymentAllowed:false}
}
module.exports={summarize}
