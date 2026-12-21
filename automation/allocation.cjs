'use strict'
// Only local proposals. No adapter here has access to a signer or transfer function.
const {context}=require('./fleet.cjs')
const {check}=require('./config.cjs')
const lab=require('../multi/protocol.js')
const strategy=require('../execution/strategy.js')
const positive=x=>x>0n?x:0n
const USD_SCALE=10n**12n
function simulate(key,scenario){
 const {c,namespace}=context(key)
 const {env,mode,lots,position,margin,equity,target,minimumFree,market,policy}=scenario
 check(mode==='simulation'&&c.env===env&&market.env===env&&market.mode===mode,'WRONG_ENVIRONMENT')
 check([position,margin,equity,target,minimumFree].every(v=>typeof v==='bigint')&&minimumFree>=0n,'BAD_AMOUNT')
 check(lots.every(lot=>lot.env===env&&typeof lot.amount==='bigint'&&typeof lot.locked==='bigint'&&
  ['HYPE','WHYPE','USDC'].includes(lot.asset)&&!lot.inTransit),'BAD_LOT')
 // Protocol lots use 18 base decimals and six USDC decimals. Strategy USD amounts are Q18.
 const account=lab.inventory(lots,'HYPE',target,position,margin,equity)
 const deficit=positive(minimumFree-account.freeMargin)
 const need=(deficit+USD_SCALE-1n)/USD_SCALE
 const routes=need?lab.routes(account.capital,need,scenario.routes):[]
 const exposure=require('./exposure.cjs').explain(account.held,target,position,account.freeMargin,minimumFree,scenario.paused!==false)
 const quantities={observed:position,desired:null,proposed:0n,executable:0n,sent:0n,filled:0n,
  residual:exposure.residual,net:exposure.net,gross:exposure.gross,source:'scenario',signed:false}
 const output={namespace,mode,account,exposure,quantities,topUpUSDC:need,routes,proposal:null,maySign:false,writes:0}
 if(scenario.paused!==false||deficit||equity<=0n)return {...output,hold:'PAUSE_OR_MARGIN'}
 check(policy.maxBasis<=100n&&market.index===context(key).scope.index,'WRONG_MARKET_OR_POLICY')
 check(policy.orders.every(x=>x.env===env&&x.mode===mode),'ORDER_SCOPE')
 const proposed=strategy.plan(account,market,policy)
 // Strategy quantities are projections. Only a new reconciled position changes current exposure.
 const gap=proposed.desired-position
 quantities.desired=proposed.desired
 quantities.proposed=gap<0n?-proposed.requested:proposed.requested
 quantities.executable=proposed.order
 quantities.projectedIncludingOpen=proposed.projected
 quantities.overhedged=position*exposure.deviation<0n&&positive(position)+positive(-position)>
  positive(exposure.deviation)+positive(-exposure.deviation)
 quantities.fundingCost=proposed.carry
 quantities.executionCost=proposed.cost
 const explanation={style:policy.style,ratioBps:proposed.ratio,projectedPosition:proposed.projected,
  order:proposed.order,eligible:proposed.eligible,remaining:proposed.unrouted,afterFill:proposed.residual,
  cost:proposed.cost,carry:proposed.carry,depth:proposed.depth,slippageBps:proposed.impact,
  basisBps:proposed.basis,volatilityBps:market.vol,fundingBps:market.funding,limits:{
   maxOrder:policy.maxSize,maxBasisBps:policy.maxBasis,maxSlippageBps:policy.maxBps,maxVolatilityBps:policy.volLimit},
  reasons:proposed.flags,assumption:'Eligible quantity fills at estimated prices',confirmed:false}
 return {...output,proposal:proposed,explanation}
}
// Stress partial fills in a fixed scenario without crediting pending orders.
function stress(key,scenario,filled){
 const report=simulate(key,scenario),p=report.proposal
 check(p&&typeof filled==='bigint'&&filled>=0n&&filled<=p.eligible&&filled%p.lot===0n,'INVALID_FILL_SCENARIO')
 const signed=p.order<0n?-filled:filled
 const {position,held,target}=report.account
 const residual=held-target+position+signed
 const abs=n=>n<0n?-n:n
 const prior=held-target+position
 return {namespace:report.namespace,mode:'simulation',confirmed:false,maySign:false,writes:0,
  signed,unfilled:p.eligible-filled,position:position+signed,residual,
  riskIncreased:abs(residual)>abs(prior),crossedTarget:prior*residual<0n,
  needsReconciliation:filled<p.eligible||p.unrouted>0n||p.projected!==position}
}
module.exports={simulate,stress}
