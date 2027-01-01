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
  const gas=estimate(local.rows,priceWei)
  const control=local.guardian
  a.deepEqual(control.map(x=>x.kind),['open','activate','pause','resume','contain'])
  const r=local.rows
  const approvals=local.traderApprovals
  a.deepEqual(approvals.map(x=>x.kind),['traderApproval','traderApproval'])
  const all=[r[0],control[0],...r.slice(1,4),control[1],...approvals,...r.slice(4,7),control[2],...r.slice(7),...control.slice(3)]
  a.ok(all.every((x,j)=>Number.isSafeInteger(x.block)&&(!j||x.block>all[j-1].block)))
  const projection=u=>({units:String(u),scenarioWei:priceWei===null?null:String(u*priceWei)})
  let extra=0n
  gas.guardian=Object.fromEntries(control.map(x=>{
   a.match(x.gas,/^[1-9][0-9]{0,8}$/)
   extra+=BigInt(x.gas)
   return [x.kind,projection(BigInt(x.gas))]
  }))
  gas.byPayer.guardian=projection(extra)
  const trader=approvals.reduce((n,r)=>{
   a.match(r.gas,/^[1-9][0-9]{0,8}$/)
   return n+BigInt(r.gas)
  },0n)
  gas.byPayer.traderApprovals=projection(trader)
  gas.recorded=projection(BigInt(gas.recorded.units)+extra+trader)
  gas.setup=projection(BigInt(gas.setup.units)+BigInt(control[0].gas))
  return {fixture:i===0?'0.001':'0.002',gas}
 })
 return {cases,block:priceWei===null?null:fees.block,priceWei:priceWei===null?null:String(priceWei),
  basedOn:'LOCAL_GAS_UNITS_AND_HISTORICAL_MAX_FEE_SAMPLE',
  excluded:['fees outside this chain','operating costs'],
  unmeasured:{externalFees:null},
  actualCost:false,liveGasEstimate:false,deploymentAllowed:false}
}
// Largest observed units per economic action, rather than a blend of
// unrelated account balances. No active price or approved cap inferred.
function budget(projection){
 a.deepEqual(projection.cases.map(x=>x.fixture),['0.001','0.002'])
 a.equal(projection.deploymentAllowed,false)
 const price=projection.priceWei
 if(price!==null)a.match(price,/^[1-9][0-9]{0,26}$/)
 const row=units=>({units:String(units),scenarioWei:price===null?null:String(units*BigInt(price))})
 const measure=pick=>row(projection.cases.reduce((top,{gas})=>{
  const x=pick(gas)
  a.match(x.units,/^[1-9][0-9]{0,9}$/)
  a.deepEqual(x,row(BigInt(x.units)))
  return top>BigInt(x.units)?top:BigInt(x.units)
 },0n))
 const sum=(...steps)=>row(steps.reduce((s,x)=>s+BigInt(x.units),0n))
 const creator=measure(x=>x.create),open=measure(x=>x.guardian.open)
 const approvals=measure(x=>x.seedApprovals),deposit=measure(x=>x.deposit)
 const activation=measure(x=>x.guardian.activate)
 const setup=sum(creator,open,approvals,deposit)
 const sell=measure(x=>x.sell),buy=measure(x=>x.buy),revert=measure(x=>x.reverted)
 return {chain:99901,block:projection.block,priceWei:price,scope:'ISOLATED_ACTION_MAXIMA',
  creator,guardian:{open,activation,pause:measure(x=>x.guardian.pause),
   resume:measure(x=>x.guardian.resume),contain:measure(x=>x.guardian.contain)},
  lp:{approvals,deposit,setup:sum(approvals,deposit),exits:measure(x=>x.exits)},
  executor:{sell,buy,revert,oneOfEach:sum(sell,buy,revert)},traderApprovals:measure(x=>x.byPayer.traderApprovals),
  throughDeposit:setup,throughActivation:sum(setup,activation),
  missing:['real constructor and gas limits','external hedge, inventory, proofs, conversion and operations'],
  authorized:false,liveGasEstimate:false,deploymentAllowed:false}
}
module.exports={summarize,budget}
