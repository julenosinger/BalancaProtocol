'use strict'
// Historical proof for an unchanged, already acquired short and a separately
// cash-backed long residual. Never synthesize a fill to match a customer size.
// No oracle valuation of outstanding inventory counts as realized revenue.
const {project}=require('./economy-ledger.cjs')
const {assess}=require('./economy-margin.cjs')
const {requirement}=require('../segregation.cjs')
const {isDeepStrictEqual:same}=require('node:util')
const check=(v,k)=>{if(!v)throw Error(k)}
const word=x=>typeof x==='string'&&/^0x[a-f0-9]{64}$/.test(x)&&BigInt(x)>0n
const amount=(s,signed=false)=>{
 check(typeof s==='string'&&/^(0|-?[1-9][0-9]{0,76})$/.test(s)&&(signed||s[0]!=='-'),'AMOUNT')
 return BigInt(s)
}
const max=(a,b)=>a>b?a:b
const up=(n,d)=>(n+d-1n)/d,W=10n**18n
// Review the pre-existing short before treating a sub-lot swap as
// bridgeable. No favorable later flow, hedge fill or external credit assumed.
function bridge(c,f,before,after){
 const step=amount(c.hedgeStepWHYPE),minimum=amount(c.hedgeMinimumUSDC)
 const short=-f.infoPosition,high=max(before,after)
 check(step>0n&&step<=W&&/^10*$/.test(String(step))&&minimum>0n&&
  f.oracle>0n&&f.bid>0n&&f.ask>=f.bid&&BigInt(f.openOrders)===0n&&
  f.readPosition===f.infoPosition&&short>0n&&short%step===0n,'PREHEDGE')
 check(before>=short&&after>=short,'REPLENISH_FIRST')
 const adverse=max(f.ask,up(f.oracle*10050n,10000n))
 const residual=up((high-short)*adverse,W)
 const margin=up(high*adverse*(BigInt(f.marginBps)+BigInt(f.costBps)+BigInt(f.volatilityBps)),W*10000n)
 const need=margin+residual
 check([f.hedgeDepth,f.bidDepth,f.askDepth].every(x=>x>=high)&&
   [f.freeInfo,f.freeRead].every(x=>x>=need),'SEPARATE_BACKING')
 const floor=up(f.oracle*9950n,10000n)
 const lot=up(minimum*W,floor*step)*step
 const buffer=amount(c.buyBufferWHYPE)
 check(buffer>0n,'BUFFER')
 // Excess above the protected buy inventory can be netted by the
 // external desk. A deficit cannot be restored by enlarging the short.
 const excess=max(0n,after-short-buffer)
 const group=excess/step*step
 return {additionalShortForReviewWHYPE:group>=lot?group:0n,
  spotToReplenishWHYPE:max(0n,short+buffer-after),remainingBuyInventoryWHYPE:after-short,
  hedgeMarginUSDC:margin,residualCashUSDC:residual,requiredUSDC:need,
  orderCreated:false,creditedHedgeWHYPE:0n}
}
// No pre-existing short is possible for the first deposit. The operator
// provides a reviewed indemnity and live free cash, in addition to margin.
// Subsequent deposits also protect the increase. Exits never enter here.
function commitment(c,f,archives){
 const {evidence}=require('./economy-settlement.cjs')
 const pins=c.protectionPins
 check(Array.isArray(pins)&&pins.every(x=>![...(c.inventoryPins||[]),
  ...(c.openingPins||[]),...(c.cyclePins||[]),...(c.coveragePins||[])].includes(x)),'PROTECTION_PINS')
 const v=evidence(pins,archives)
 check(same(Object.keys(v).sort(),('chain market pool mandate hedge protection at until committedUSDC finalized').split(' ').sort())&&
  v.chain===99901&&v.pool===c.pool&&v.market===c.market&&v.mandate===c.mandate&&v.hedge===c.hedge&&
  word(c.protectionCommitment)&&v.protection===c.protectionCommitment&&v.finalized===true&&
  Number.isSafeInteger(v.at)&&v.at>0&&BigInt(v.at)<=BigInt(f.observed)*1000n&&
  Number.isSafeInteger(v.until)&&BigInt(v.until)>=BigInt(f.validUntil)*1000n,'PROTECTION_SCOPE')
 const limit=amount(v.committedUSDC)
 check(limit>0n,'PROTECTION_SCOPE')
 return limit
}
function protectedJoin(c,f,t,archives){
 check(t.kind==='join','JOIN')
 const limit=commitment(c,f,archives),r=requirement(f,t)
 const after=t.s.x+t.a,short=-f.infoPosition
 check(short>=0n&&short<=t.s.x&&r.depth>=after,'JOIN_INVENTORY')
 const high=up(f.oracle*10050n,10000n)
 const margin=up(after*high*(BigInt(f.marginBps)+BigInt(f.volatilityBps)+BigInt(f.costBps)),W*10000n)
 const backing=up((after-short)*high,W),needed=margin+backing
 check(r.margin>=needed&&limit>=backing,'ENTRY_BACKING')
 return {needed,backing,margin,remaining:r.margin-needed}
}
// The existence of the short is not enough. The pre-trade opening
// record is pinned independently of the later closing-period statement.
function acquired(c,archives){
 const {evidence}=require('./economy-settlement.cjs')
 const pins=c.openingPins
 check(Array.isArray(pins)&&pins.every(x=>![...(c.inventoryPins||[]),...(c.cyclePins||[]),
  ...(c.coveragePins||[])].includes(x)),'OPENING_PINS')
 return evidence(pins,archives)
}
function validateBridge(c,f,before,after,o,protection){
 const size=amount(o.baseWHYPE),px=amount(o.priceUSDC)
 check(o.chain===99901&&o.hedgeChain===999&&o.asset===159&&o.mandate===c.mandate&&
  o.market===c.market&&o.hedge===c.hedge&&o.finalized===true&&word(o.fillId)&&word(o.anchor)&&
  o.anchor!==o.fillId&&word(c.protectionCommitment)&&o.protection===c.protectionCommitment&&
  Number.isSafeInteger(o.at)&&o.at>0&&BigInt(o.at)<BigInt(f.observed)*1000n&&
  Number.isSafeInteger(o.until)&&BigInt(o.until)>=BigInt(f.validUntil)*1000n&&
  size===-f.infoPosition&&px>0n&&size*px>=amount(c.hedgeMinimumUSDC)*W,'OPENING_BINDING')
 const costs=amount(o.openFeeUSDC)+amount(o.closeReserveUSDC)+amount(o.carryAndSlippageUSDC)
 check(amount(o.openFeeUSDC)>0n&&amount(o.closeReserveUSDC)>0n&&amount(o.separateOperationsUSDC)>=costs,'OPENING_COST')
 // The cash held at the venue is not the indemnity owed to LPs.
 // Check both ends, including the pre-trade balance on a risk-reducing buy.
 const b=bridge(c,f,before,after),limit=commitment(c,f,protection)
 check(limit>=b.residualCashUSDC,'RESIDUAL_INDEMNITY')
 return {...b,limit}
}
function reviewedBridge(c,f,before,after,archives,protection){
 return validateBridge(c,f,before,after,acquired(c,archives),protection)
}
function sameOpening(c,archives,closing){
 const o=acquired(c,archives)
 check(word(closing.closingAnchor)&&!Object.hasOwn(o,'closingAnchor')&&
  same({...o,closingAnchor:closing.closingAnchor},closing),'OPENING_CHANGED')
 return o
}
function closedInventory(trades,observations,opening,c){
 check(trades.length>=2&&trades.length===observations.length,'EMPTY')
 require('./economy-settlement.cjs').accountNonces(trades)
 const first=trades[0].ticket.s
 const size=amount(opening.baseWHYPE),px=amount(opening.priceUSDC)
 const step=amount(c.hedgeStepWHYPE),minimum=amount(c.hedgeMinimumUSDC)
 check(size>0n&&step>0n&&W%step===0n&&minimum>0n&&size%step===0n&&size*px>=minimum*W&&
  word(opening.fillId)&&opening.hedge===c.hedge&&opening.market===c.market&&opening.mandate===c.mandate&&
  Number.isSafeInteger(opening.at)&&opening.at>0&&BigInt(opening.at)<trades[0].plan.f.observed*1000n,'PREHEDGE')
 const setup=amount(opening.openFeeUSDC),close=amount(opening.closeReserveUSDC)
 const extra=amount(opening.carryAndSlippageUSDC)
 check(setup>0n&&close>0n&&word(opening.anchor)&&opening.anchor!==opening.fillId,'OPEN_COST')
 const deskCostPerSideUSDC=up(setup+close+extra,2n)
 const legs=[],ids=new Set([opening.fillId,opening.anchor])
 let last,peak=0n,locked=0n,expenses=0n,retained=0n,funding=0n
 for(const [i,{ticket:t,plan:p,at,hash}] of trades.entries()){
  const j=observations[i],f=p.f,buy=t.message.buy
  check(same(Object.keys(j).sort(),('hash digest fills positionInfo positionL1 freeInfo freeL1 minimumFree depth pending orders '+
   'beforeUSDC afterUSDC realizedUSDC fundingUSDC operatingUSDC operatingWei at anchor').split(' ').sort()),'FIELDS')
  check(t.kind==='swap'&&hash===j.hash&&t.digest===j.digest&&j.pending===false&&j.orders===0&&
   Array.isArray(j.fills)&&!j.fills.length&&j.realizedUSDC==='0','SETTLEMENT')
  for(const id of [j.hash,j.anchor,j.digest]){
   check(word(id)&&!ids.has(id),'REUSE')
   ids.add(id)
  }
  check(Number.isSafeInteger(at)&&Number.isSafeInteger(j.at)&&at>0&&j.at>=at&&
   BigInt(at)>=f.observed*1000n&&BigInt(at)<=t.deadline*1000n&&BigInt(j.at)<=f.validUntil*1000n,'CLOCK')
  const before=amount(j.beforeUSDC),after=amount(j.afterUSDC),carry=amount(j.fundingUSDC,true)
  check(before+carry===after&&f.infoPosition===-size&&f.readPosition===-size&&
   amount(j.positionInfo,true)===-size&&amount(j.positionL1,true)===-size,'POSITION')
  if(last){
   check(at>last.at&&before===last.cash&&['x','y','fee','rev','capital','supply'].every(k=>t.s[k]===last.s[k]),'GAP')
  }
  const m=project(t,p),e=assess(t,p),r=requirement(f,t)
  const high=max(t.s.x,m.after.x)
  check(t.s.x>=size&&m.after.x>=size&&r.peak<=r.capacity&&amount(j.depth)>=high&&r.depth>=high,'UNCOVERED')
  // Full notional deposited independently in addition to the margin floor.
  // No borrowing against a later customer order or withdrawal restriction.
  const adverse=max(f.ask,up(f.oracle*10050n,10000n))
  const residual=up((high-size)*adverse,W)
  const margin=up(high*adverse*(BigInt(f.marginBps)+BigInt(f.costBps)+BigInt(f.volatilityBps)),W*10000n)
  const need=max(margin,r.needed)+residual,free=amount(j.minimumFree)
  check([before,after,r.margin,amount(j.freeInfo),amount(j.freeL1)].every(n=>n>=free)&&free>=need,'BACKING')
  peak=max(peak,residual)
  locked=max(locked,need)
  const ops=amount(j.operatingUSDC),wei=amount(j.operatingWei),expense=ops+max(0n,-carry)
  check((ops>0n||wei>0n)&&expense<=e.provisionUSDC&&e.hedgedCushionExFeeUSDC>=0n,'COST')
  expenses+=expense;retained+=m.poolFee;funding+=carry
  legs.push({buy,dx:m.dx,feesUSDC:0n,operatingUSDC:ops,operatingWei:wei,realizedUSDC:0n,
   fundingUSDC:carry,slippageUSDC:0n,actualExternalFills:0,requiredUSDC:need})
  last={s:m.after,cash:after,at:j.at}
 }
 check(last.s.x===first.x&&last.cash===amount(observations[0].beforeUSDC)+funding&&
  legs.some(x=>x.buy)&&legs.some(x=>!x.buy),'OPEN_INVENTORY')
 const cash=last.s.y-first.y,net=cash-retained-expenses-2n*deskCostPerSideUSDC
 return {method:'PREFUNDED_CLOSED_INVENTORY',legs,deskCostPerSideUSDC,peakResidualUSDC:peak,peakRequiredUSDC:locked,
  poolChangeUSDC:cash,lpFeesUSDC:retained,conservativeNetUSDC:net,covered:net>0n,
  hedgeCashChangeUSDC:funding,realizedHedgeUSDC:0n,liveCredit:0,executable:false}
}
module.exports={protectedJoin,closedInventory,bridge,reviewedBridge,sameOpening,validateBridge}
