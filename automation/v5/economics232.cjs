'use strict'
// Integer mirror of AtomicCore.quote after _observe resets consumed depth.
// Bounds for a signature only. The final approval is always an eth_call of swapAtomic.
const {check}=require('./finality.cjs')
const abs=x=>x<0n?-x:x,ceil=(n,d)=>(n+d-1n)/d
function price(s,buy,qty,feed){
 const n=BigInt(qty),m=Object.fromEntries(Object.entries(feed).map(([k,v])=>[k,BigInt(v)]))
 const max=BigInt(s.maxSize),inventory=BigInt(s.economicExposure),next=inventory+(buy?-n:n)
 check(typeof buy==='boolean'&&n>0n&&n<=max&&n<=m.depth,'INSUFFICIENT_DEPTH')
 check(m.oracle>0n&&m.mark>0n&&abs(m.mark-m.oracle)*100n<=m.oracle,'PRICE_DIVERGENCE')
 const delta=next-BigInt(s.target),skew=abs(delta)*50n/max
 const edge=(m.spread+1n)/2n+m.volatility+m.slippage+abs(m.funding)+ceil(n*30n,m.depth)+4n+
  ((buy&&delta<0n||!buy&&delta>0n)?(skew>100n?100n:skew):0n)
 check(edge>=0n&&edge<=500n,'RISK_EDGE')
 const mid=(m.oracle+m.mark)/2n,px=buy?ceil(mid*(10000n+edge),10000n):mid*(10000n-edge)/10000n
 const value=buy?ceil(n*px,10n**18n):n*px/10n**18n
 check(value>1n&&value<2n**128n,'DUST_OR_OVERFLOW')
 const fee=ceil(value*10n,10000n),input=buy?value+fee:n,output=buy?n:value-fee
 check(input<2n**128n&&output>0n,'AMOUNT_OVERFLOW')
 return {input,output,fee,next,price:px,mid,edge}
}
function assess(s,o,pair,prices){
 const q=price(s,o.buy,o.size,prices.feed),pos=BigInt(pair.read.size)
 check(q.input===BigInt(o.maxIn)&&q.output===BigInt(o.minOut),'PRICE_BOUNDS')
 check(BigInt(pair.info.size)===pos,'POSITION_DISAGREEMENT')
 check(abs(BigInt(prices.feed.oracle)-BigInt(prices.price))*100n<=BigInt(prices.price)&&BigInt(prices.price)>0n,'PRICE_DIVERGENCE')
 check(q.next>=BigInt(s.minInventory)&&q.next<=BigInt(s.maxInventory)&&
  abs(q.next-BigInt(s.target))<=BigInt(s.maxSkew),'INVENTORY')
 check(o.buy?BigInt(s.baseLedger.available)>=BigInt(o.size):BigInt(s.quote.available)>=q.output+q.fee,'LIQUIDITY')
 check(o.buy||q.next+abs(pos)<=BigInt(s.maxGrossExposure),'GROSS_LIMIT')
 const before=BigInt(s.economicExposure)+pos,after=q.next+pos,limit=BigInt(s.maxResidual)
 const deficit=[pair.info,pair.read].some(x=>BigInt(x.freeMargin)<BigInt(s.minMargin))
 if(deficit||abs(pos)>BigInt(s.maxPosition)||abs(before)>limit){
  check(abs(after)<abs(before)&&before*after>=0n,deficit?'INSUFFICIENT_MARGIN':'REDUCTION_ONLY')
 }else check(abs(after)<=limit,'RESIDUAL_LIMIT')
 if(BigInt(s.volumeDay)===BigInt(s.block.timestamp)/86400n)
  check(BigInt(s.dailyVolume)+BigInt(o.size)<=BigInt(s.dailyVolumeLimit),'DAILY_VOLUME')
 return q
}
module.exports={price,assess}
