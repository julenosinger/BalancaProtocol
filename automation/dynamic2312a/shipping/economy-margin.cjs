'use strict'
// Private, read-only arithmetic on the signed DynamicMarket path. Caller
// verifies signatures/identity and, for historical analysis, actual deltas.
// No collateral, hedge fill, conversion or realized return is inferred.
const {requirement}=require('../segregation.cjs')
const {project}=require('./economy-ledger.cjs')
const {batch,net,unwrap}=require('../../live2311/cost-policy.cjs')
const W=10n**18n,D=10000n
const up=(a,b)=>(a+b-1n)/b,min=(a,b)=>a<b?a:b
const ok=(v,c)=>{if(!v)throw Error(c)}
function assess(t,p){
 const {x,y,supply}=t.s
 const m=project(t,p)
 const state={kind:t.kind,liveCredit:0,submissionEnabled:false,realized:false}
 if(t.kind!=='swap'){
  // Anti-dilution for any nonnegative valuation, including a one-sided
  // market. The cross-products must be nonnegative for each token alone.
  const base=m.after.x*supply-x*m.after.supply
  const cash=m.after.y*supply-y*m.after.supply
  ok(base>=0n&&cash>=0n&&(!supply||base<supply&&cash<supply),'LP_DILUTION')
  if(t.kind==='exit'){
   ok(m.executorW===0n&&m.executorU===0n&&m.poolFee===0n,'LP_CHARGE')
   return {...state,baseRemainder:base,cashRemainder:cash,denominator:supply,
    exhausted:m.after.supply===0n}
  }
  const r=requirement(p.f,t)
  return {...state,baseRemainder:base,cashRemainder:cash,denominator:supply||null,
   initial:supply===0n,marginHeadroomUSDC:r.margin-r.needed,hedgeDepthHeadroom:r.depth-r.peak}
 }
 const f=p.f,q=t.q,buy=t.message.buy,size=f.pricedSize,r=requirement(f,t)
 ok(f.bid>0n&&f.bid<=f.bestBid&&f.bestBid<=f.bestAsk&&f.bestAsk<=f.ask&&
  f.bid*D>=f.oracle*9950n&&f.ask*D<=f.oracle*10050n,'BOOK_BAND')
 const spot=x*f.oracle,cash=y*W
 const skew=(spot-cash)*D/(spot+cash)
 const adverse=buy?-skew:skew
 const tilt=adverse>0n?up(adverse*20n,D):0n
 const variable=BigInt(f.volatilityBps)+BigInt(f.costBps)
 const risk=variable+tilt
 const scale=buy?min(f.askDepth,x):min(f.bidDepth,y*W/f.bid)
 ok(scale>0n&&risk<39n,'DYNAMIC_RISK')
 const impact=up(size*100n,scale)
 const room=r.capacity+(buy?x+f.infoPosition:-(x+f.infoPosition))
 const available=buy?x-1n:(y-1n)*W/f.bid
 const capacity=[room,available,f.hedgeDepth,scale*(39n-risk)/100n].reduce(min)
 ok(q.skewBps===tilt&&q.impactBps===impact&&q.riskBps===risk&&q.capacity===capacity&&size<=capacity,'DYNAMIC_RISK')
 // Signed VWAP favors the taker to within one micro-USDC per WHYPE.
 // Stress one whole tick against the pool. Charge the full volatility
 // and cost allowance on the greater of signed and stressed notionals.
 const replace=buy?up((f.ask+1n)*size,W):(f.bid-1n)*size/W
 const basis=buy?replace:up(f.bid*size,W)
 const provision=up(basis*variable,D)
 // Invert the actual rounded, external 50 bp quote band. Fee and final
 // rounding can consume a basis point even when raw depth is ample.
 const notional=buy?up(f.ask*size,W):f.bid*size/W
 const budget=(buy?q.bookBound-notional:notional-q.bookBound)-m.poolFee
 ok(notional>0n&&budget>=0n,'DYNAMIC_PRECISION')
 const maximum=min(39n,budget*D/notional)
 ok(risk+impact<=maximum,'DYNAMIC_BOOK_LIMIT')
 const minScale=up(size*100n,maximum-risk)
 const gross=buy?m.dy-replace:m.dy+replace
 const cushion=gross-m.poolFee-provision
 // A separate sensitivity if the hedge does not fill and the mark moves
 // to the adverse oracle-band boundary. Never count a hedge as realized.
 const adverseMark=buy?up(f.oracle*size*10050n,W*D):f.oracle*size*9950n/(W*D)
 const unhedged=m.dy+(buy?-adverseMark:adverseMark)
 return {...state,buy,skewBps:tilt,impactBps:impact,variableBps:variable,
  minimumScaleWHYPE:minScale,bookSurplusBps:maximum-risk-impact,
  minimumTradeReserve:buy?-min(-minScale,-size-1n):
   -min(-up(f.bid*minScale,W),-up(f.bid*size,W)-1n),
  bookHeadroomUSDC:buy?q.bookBound-q.input:q.output-q.bookBound,
  capacityHeadroomWHYPE:capacity-size,marginHeadroomUSDC:r.margin-r.needed,
  hedgeDepthHeadroom:r.depth-r.peak,poolFeeUSDC:m.poolFee,provisionUSDC:provision,
  stressedReplacementUSDC:replace,hedgedCushionExFeeUSDC:cushion,
  unhedgedBandDeltaUSDC:unhedged,hedgeConfirmed:false}
}
// For an isolated finalized settlement, show the conversion obligation in
// the payment asset. This is not native cash, including at a positive spread.
function burden(buy,fee,cost){
 ok(typeof buy==='boolean'&&[fee,cost].every(x=>typeof x==='bigint'&&x>0n),'COST')
 const required=buy?up(cost*batch,net):cost+unwrap
 return {asset:buy?'USDC':'WHYPE',required,contingentSurplus:fee-required,
  remainingForBatchUSDC:buy&&fee<batch?batch-fee:0n,realizedWei:0n}
}
module.exports={assess,burden}
