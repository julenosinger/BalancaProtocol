'use strict'
// Accounting attribution only. All values in USDC are integer micro-USDC.
// No search for an alternative size, substituted feed, terms or fee schedule.
const {validate,quote,protect}=require('../../live239/execution-price.cjs')
const {limit}=require('../../live239/policy.cjs')
const cfg=require('../../live239/release.json')
const {bounds}=require('./book-bound.cjs')
const W=10n**18n,D=10000n,S=10n**12n
const ok=(v,c)=>{if(!v)throw Error(c)}
const min=(x,y)=>x<y?x:y,abs=x=>x<0n?-x:x,up=(x,y)=>(x+y-1n)/y
const plain=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
function edge({feed:f,state:s},size,buy){
 const next=BigInt(s.economicExposure)+(buy?-size:size)
 const skew=next-BigInt(s.target)
 const inventory=(buy?skew<0n:skew>0n)?min(100n,abs(skew)*50n/BigInt(s.maxSize)):0n
 return {halfSpread:up(BigInt(f.spread),2n),volatility:BigInt(f.volatility),slippage:BigInt(f.slippage),
  funding:abs(BigInt(f.funding)),size:up(size*30n,BigInt(f.depth)),fixed:4n,inventory}
}
// The sum is the entire unfavorable difference to the external net.
// The executor charge is separate and is never in V5_BOOK_LIMIT.
function split(buy,size,pool,external,book){
 const mid=buy?up(size*pool.mid,W*S):size*pool.mid/(W*S)
 const dir=buy?1n:-1n
 const basis=dir*(mid-external.gross),edgeCost=dir*(pool.gross-mid),feeDelta=pool.fee-external.fee
 const adverse=basis+edgeCost+feeDelta
 ok(adverse===dir*(pool.value-book.value),'BRIDGE')
 const allowance=buy?book.maximum-book.value:book.value-book.minimum
 const out={basisUSDC:basis,edgeUSDC:edgeCost,feeDeltaUSDC:feeDelta,adverseUSDC:adverse,
  externalAllowanceUSDC:allowance,externalHeadroomUSDC:allowance-adverse,
  feeHeadroomUSDC:book.maxPoolFee-pool.fee,externalCapEnforced:!buy}
 if(!buy){
  // gross - ceil(gross / 1000) = floor(999 * gross / 1000).
  // Invert each on-chain floor, without changing any risk parameter.
  const grossNeeded=up(book.minimum*1000n,999n)
  const minimumPx=up(grossNeeded*W,size)
  out.floorEdgeCeilingBps=D-up(minimumPx*D*S,pool.mid)
  ok((out.floorEdgeCeilingBps<pool.edge)===(out.externalHeadroomUSDC<0n),'FLOOR_ROUNDING')
 }
 out.vetoes=[]
 if(!buy&&out.externalHeadroomUSDC<0n)out.vetoes.push('EXTERNAL_FLOOR')
 if(!buy&&out.feeHeadroomUSDC<0n)out.vetoes.push('EXTERNAL_FEE_CAP')
 return out
}
// Necessary conditions from the observed public book only. Mirror the
// signed-source price rounding and Inventory.quote's final rounded band.
// Never import the V5 inventory, V5 RMS or its hedge into DynamicMarket.
function envelope(tape,buy,size){
 const price=x=>{
  const v=BigInt(x)
  ok(v>0n&&v%S===0n&&v/S<1n<<128n,'PRECISION')
  return v/S
 }
 const oracle=price(tape.external.oracle)
 const sides=[tape.book.bids,tape.book.asks].map((levels,i)=>{
  let depth=0n,last=0n,total=0n
  ok(levels.length>0&&levels.length<=20,'NO_DEPTH')
  for(const row of levels){
   const p=price(row.price),n=BigInt(row.size)
   ok(n>0n&&n<1n<<128n&&(!last||(i?p>last:p<last)),'BOOK')
   last=p
   if(i?p*D>oracle*10050n:p*D<oracle*9950n)continue
   if(depth<size)total+=min(size-depth,n)*p
   depth+=n
  }
  ok(depth>0n&&depth<1n<<128n,'NO_BILATERAL_BAND')
  return {depth,total}
 })
 const {depth,total}=sides[+buy]
 ok(depth>=size,'INSUFFICIENT_BAND_DEPTH')
 const px=buy?total/size:up(total,size)
 const gross=buy?up(px*size,W):px*size/W
 ok(gross>0n,'DUST')
 const bound=buy?px*size*10050n/(W*D):up(px*size*9950n,W*D)
 const budget=(buy?bound-gross:gross-bound)-up(gross,1000n)
 // 50 bp minus 10 bp LP fee minus one bp integer headroom.
 const room=budget<0n?-1n:min(39n,budget*D/gross)
 const minImpact=up(size*100n,depth)
 // Gross units available for all variable expenses within the original
 // external band, AFTER the LP fee. This is not an admissible V5 price.
 const aggregateExpenseCeiling=room<minImpact?0n:min(budget,gross*room/D)
 return {scope:'BOOK_ONLY',minimumImpactBps:minImpact,
  externalBoundUSDC:bound,referenceUSDC:gross,
  maximumAllInExpenseExLPUSDC:aggregateExpenseCeiling,
  feasibleAtMinimumImpact:room>=minImpact,
  requiresOwnSignedFrame:true,mayReplaceV5:false,
  maximumRiskPlusImpactBps:room,maximumVolatilityCostAndSkewBps:room-minImpact,
  bilateralDepthWHYPE:min(sides[0].depth,sides[1].depth),
  minimumScaleWHYPE:room>0n?up(size*100n,room):null,
  capacityProven:false,segregatedMarginProven:false,liveCredit:0}
}
// Conditional reference only. Estimate the cash tied up by one venue lot
// and enough additional spot for one buy before a verified replenishment.
// Displayed levels establish a decimal grid for this scenario, never the
// account's allowed precision. No funding income or LP proceeds credited.
function bootstrap(tape,n,sides){
 if(!sides.every(s=>s.dynamic?.scope==='BOOK_ONLY')||sides.length!==2)
  return {scope:'NO_BILATERAL_BOOK',approved:false}
 let step=W
 for(const row of [...tape.book.bids,...tape.book.asks])
  while(BigInt(row.size)%step!==0n)step/=10n
 const oracle=BigInt(tape.external.oracle)/S
 const low=up(oracle*9950n,D),high=up(oracle*10050n,D)
 const minimum=10000000n,rate=450n
 const lot=up(minimum*W,low*step)*step
 const seed=lot+n,peak=seed+n
 const depth=min(...sides.map(s=>s.dynamic.bilateralDepthWHYPE))
 const hedgeCeiling=up(lot*high,W)
 const opening=up(seed*high,W),residual=up((peak-lot)*high,W)
 return {scope:'ONE_BUY_ONE_SELL_SCENARIO_ONLY',oracleUSDC:oracle,lowUSDC:low,highUSDC:high,
  displayedStepWHYPE:step,assumedMinimumUSDC:minimum,assumedTakerPpm:rate,
  coveredLotTargetWHYPE:lot,lpBaseWHYPE:seed,lpCashUSDC:up(seed*oracle,W),
  openingUnhedgedBackingUSDC:opening,peakWHYPE:peak,runningResidualBackingUSDC:residual,
  displayedDepthCoversPeak:depth>=peak,openingAndClosingTakerUSDC:2n*up(hedgeCeiling*rate,1000000n),
  maximumPairExpenseExLPUSDC:sides.reduce((x,s)=>x+s.dynamic.maximumAllInExpenseExLPUSDC,0n),
  accountPrecisionVerified:false,realMarginUSDC:null,operatorTotalUSDC:null,
  hedgeFilled:false,approved:false,executable:false}
}
function explain(observation,fees,size,now){
 const {frame,tape,live,block}=observation
 validate(frame,now)
 ok(fees?.scope==='READ_ONLY_02'&&fees.chain===99901&&fees.writes===0&&fees.maySign===false&&
  fees.executable===false&&fees.certified===0&&fees.deploymentAllowed===false&&
  fees.blockNumber===frame.height&&block.number===frame.height&&block.hash===frame.hash&&
  block.time*1000<=now&&now-block.time*1000<15000&&frame.until>now+1500,'FEE_ANCHOR')
 ok(typeof size==='bigint'&&size>0n&&size<=BigInt(cfg.maxSize),'SIZE')
 const {model,indicative}=require('../../../vault/live-model.cjs')
 const view=model(live,{key:'mainnet',chain:99901},now)
 ok(view.freshInfo&&view.freshL1&&view.quality==='Within 1% at read'&&view.matched===true&&
  view.orders?.all===0&&!view.sourceGap,'ACCOUNT_OR_SOURCE')
 const sides=[false,true].map(buy=>{
  try{
   const fee=BigInt(buy?fees.feeBuy:fees.feeSell)
   ok(fee>0n&&fee<=BigInt(cfg.executorFeeCaps[+buy]),'FEE_CAP')
   const server=limit(tape,buy,size,now)
   const external=indicative({...view,market:{fee:10n}},size,buy,now)
   const ui=bounds(external,size,buy)
   ok(ui.value===server.value&&ui.maxPoolFee===server.maxPoolFee,'BOOK_MISMATCH')
   const book={...ui,minimum:-min(-ui.minimum,-server.minimum),maximum:min(ui.maximum,server.maximum)}
   const pool=quote(frame,buy,size,now),componentsBps=edge(frame,size,buy)
   ok(Object.values(componentsBps).reduce((a,b)=>a+b)===pool.edge,'EDGE_MISMATCH')
   const costs=split(buy,size,pool,external,book)
   let rejected=false
   try{protect(pool,book,buy)}catch(e){if(e.message!=='V5_BOOK_LIMIT')throw e;rejected=true}
   ok(rejected===(costs.vetoes.length>0),'VETO_MISMATCH')
   let dynamic
   try{dynamic=envelope(tape,buy,size)}
   catch(e){dynamic={scope:'UNAVAILABLE',reason:reason(e),liveCredit:0}}
   return {buy,edgeBps:pool.edge,componentsBps,...costs,dynamic}
  }catch(e){return {buy,error:reason(e)}}
 })
 return plain({scope:'ATTRIBUTION_ONLY',block:frame.height,hash:frame.hash,sizeWHYPE:size,
  executorInBookLimit:false,sides,bootstrap:bootstrap(tape,size,sides),maySign:false,executable:false,writes:0,offers:0,certified:0,deploymentAllowed:false})
}
function reason(e){return /^[A-Z][A-Z_0-9]{1,48}$/.test(e?.message)?e.message:'UNAVAILABLE'}
module.exports={explain,edge,split,envelope,bootstrap}
