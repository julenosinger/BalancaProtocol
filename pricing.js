// Snapshot prices in USDC per base unit, quantities in the selected asset. Pure, read-only model.
const Pricing = (() => {
  // Illustrative prices only. One simulation unit represents $3,000 at tick zero.
  const markets=Object.freeze(Object.entries({ETH:3000,BTC:60000,HYPE:50,SOL:100}).map(([base,price])=>{
    return Object.freeze({base,market:base+'/USDC',price,unit:3000/price,min:base==='BTC'?0.0001:0.01})
  }))
  function asset(base){
    const spec=markets.find(x=>x.base===base)
    if(!spec)throw new RangeError('Unsupported market')
    return spec
  }
  const feeRate = 0.00035
  function synthetic({price,depth,time,scenario,base='ETH'}) {
    const {market,unit}=asset(base)
    const gap = (scenario==='High volatility'?2:1)*Math.sqrt(10/depth)
    const levels = sign => [0.8,1.5,2.6,4.2,7].map((bps,i)=>({
      price:price*(1+sign*bps*gap/10000),
      size:unit*depth*[.10,.15,.20,.25,.30][i]
    }))
    return {market,height:time,timestampMs:time*1000,
      bids:levels(-1),asks:levels(1)}
  }
  function valid(book,now,reference,base='ETH'){
    if(!book||book.market!==asset(base).market||!Number.isSafeInteger(book.height)||book.height<0||
      !Number.isSafeInteger(book.timestampMs)||book.timestampMs<0||!Number.isFinite(now)||
      book.timestampMs>now||now-book.timestampMs>1500||!Number.isFinite(reference)||reference<=0)return false
    for(const side of ['bids','asks']){
      const rows=book[side]
      if(!Array.isArray(rows)||!rows.length||rows.length>100)return false
      let prev=side==='asks'?0:Infinity
      for(const row of rows){
        if(!row||!Number.isFinite(row.price)||!Number.isFinite(row.size)||row.size<=0||
           !Number.isFinite(row.size*row.price)||Math.abs(row.price/reference-1)>.1||
           (side==='asks'?row.price<=prev:row.price>=prev))return false
        prev=row.price
      }
    }
    return book.bids[0].price<book.asks[0].price
  }
  // Signed base amount: positive buys lift asks, negative sells hit bids.
  function walk(book,qty,reference){
    if(!Number.isFinite(qty))throw new RangeError('Invalid hedge size')
    const direction=Math.sign(qty),requested=Math.abs(qty)
    const levels=direction>0?book.asks:book.bids
    let filled=0,notional=0,count=0
    for(const level of levels){
      const take=Math.min(level.size,requested-filled)
      if(take<=0)break
      filled+=take
      notional+=take*level.price
      count++
    }
    const vwap=filled?notional/filled:null
    const fee=notional*feeRate
    const impact=direction*(notional-reference*filled)
    return {qty:direction*filled,vwap,fee,impact,count,unfilled:Math.max(0,requested-filled),cost:fee+impact}
  }
  function quote(m,book,size,side){
    const sign=side==='buy'?1:-1
    const deltaAfter=m.delta-sign*size
    const projected=Math.abs(deltaAfter)*m.price
    const on=m.hedging&&!m.offline
    const cap=Math.max(0,m.margin)*4.75/m.price
    function estimate(delta){
      const target=Math.max(-cap,Math.min(cap,m.perp-delta))
      return walk(book,target-m.perp,m.price)
    }
    // Allocate the incremental cost only. Do not charge again for existing exposure.
    const hedge=estimate(deltaAfter)
    const residual=Math.abs(deltaAfter+hedge.qty)
    const before=estimate(m.delta)
    const addedResidual=Math.max(0,residual-Math.abs(m.delta+before.qty))
    const cost=on?Math.max(0,hedge.cost-before.cost):0
    const reserve=on?addedResidual*m.price*.003:0
    const base=5+(m.offline?20:0)+(m.scenario==='High volatility'?8:0)
    const skew=-(m.inventory-m.target)/m.spec.unit*2.4
    const rawPrice=m.price*(1+(skew+sign*base)/10000)+sign*(cost+reserve)/size
    const price=Math.round(rawPrice*1e6)/1e6
    let error=''
    if(m.inventory-sign*size<0||m.cash+sign*size*price<0)error='Insufficient pool inventory.'
    else if(projected>=m.exposure&&(m.restricted||projected>m.limits.exposure))
      error='Exposure limit reached. Only risk-reducing orders are allowed.'
    return {price,error,base,skew,cost,reserve,projected,hedge:on?hedge:null,
      residual:on?residual:Math.abs(deltaAfter),triggered:on&&projected>=m.limits.trigger}
  }
  return {asset,markets,synthetic,valid,walk,quote}
})()
if(typeof module!=='undefined')module.exports=Pricing
