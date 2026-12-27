'use strict'
// Informational routing only. Manual approvals and reserves are independent of this assessment.
// Work from one network's projection, never an arbitrary price override or a desired position.
function assess(view,now=Date.now()){
 const m=view?.market,g=m?.state
 const out={maySign:false,writes:0,renewal:[],hedge:[],rebalance:[],marginNeeded:null,unlocked:null,net:null}
 const stop=reason=>{out.renewal.push(reason);out.hedge.push(reason);out.rebalance.push(reason)}
 if(!g||!m||!['testnet','mainnet'].includes(view.key)||view.chain!==(view.key==='testnet'?99801:99901)||
   view.hyper!==(view.key==='testnet'?998:999)||view.index!==(view.key==='testnet'?135:159)){
  stop('UNVERIFIED_DEPLOYMENT');return out
 }
 // V5 projections can omit legacy maintenance fields. Unknown is never zero.
 const uint=v=>typeof v==='bigint'&&v>=0n||Number.isSafeInteger(v)&&v>=0||
  typeof v==='string'&&/^(?:[0-9]{1,78}|0x[0-9a-fA-F]{1,64})$/.test(v)
 if(!uint(g.pending)||!uint(g.firstAt)||!uint(g.operator)){
  stop('UNVERIFIED_MAINTENANCE_STATE');out.next='OBSERVE';return out
 }
 if(view.controls?.emergency!==false)stop('EMERGENCY_OR_UNKNOWN')
 if(view.controls?.breaker!=='CLOSED')stop('BREAKER_OR_UNKNOWN')
 if(m.historical||m.stamp>now+2000||now-m.stamp>=15000)stop('STALE_HEAD')
 const age=now-m.stamp,lag=view.finalityLag
 if(!Number.isSafeInteger(lag)||lag<0||lag+90+Math.ceil(Math.max(0,age)/1000)>=300)out.renewal.push('FINALITY_WINDOW')
 if(view.quality!=='Within 1% at read'||!view.freshInfo||!view.freshL1||view.sourceGap!==false){
  out.renewal.push('PRICE_QUALITY');out.hedge.push('PRICE_QUALITY')
 }
 if(!view.matched||view.position==null||view.free==null)stop('INDEPENDENT_OBSERVATIONS')
 else{
  out.net=m.base.reserves+view.position
  out.marginNeeded=view.free<m.minimum?m.minimum-view.free:0n
  if(out.marginNeeded>0n){
   out.hedge.push('MARGIN_DEFICIT')
   if(m.base.reserves!==0n||view.position!==0n)out.renewal.push('MARGIN_DEFICIT')
  }
  if(out.net===0n)out.hedge.push('FLAT')
 }
 if(!view.orders||view.orders.hype!==0||BigInt(g.pending)!==0n)stop('CHECK_OPEN_ORDERS')
 if(BigInt(g.firstAt)>0n)out.renewal.push('RECOVER_FIRST')
 if(m.paused){out.hedge.push('MARKET_PAUSED');out.rebalance.push('MARKET_PAUSED')}
 if(!g.marginFresh||!g.positionFresh||g.riskBreach||g.marginDeficit)out.hedge.push('RECONCILE_RISK')
 if(!BigInt(g.operator))out.hedge.push('OPERATOR_REVOKED')
 // No execution credit for an external L1Read, an intended route or a pending bridge.
 out.hedge.push('VERIFY_EXECUTION_ROUTE')
 out.unlocked=m.quote.available
 if(!out.unlocked)out.rebalance.push('NO_UNLOCKED_USDC')
 if(!out.marginNeeded)out.rebalance.push('NO_CONFIRMED_SHORTFALL')
 if(view.controls?.enabled!==true||view.controls?.dryRun!==false)stop('NO_AUTOMATIC_WRITES')
 out.next=out.renewal.includes('RECOVER_FIRST')?'RECOVER':out.renewal.length?'OBSERVE':'REQUEST_SCOPED_GRANT'
 return out
}
module.exports={assess}
