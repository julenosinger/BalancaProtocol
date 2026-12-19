// Advisory quotes on hypothetical protocol lots only. All monetary arithmetic is Q18.
const AdaptiveHedge=(()=>{
 const node=typeof module==='object'
 const L=node?require('../multi/protocol'):ProtocolLab
 const {check}=node?require('../balances/common'):BalanceData
 const {estimate}=node?require('../market/analysis'):MarketAnalysis
 const Q=10n**18n,B=10000n,abs=x=>x<0n?-x:x,min=(x,y)=>x<y?x:y
 const ceil=(x,y)=>(x+y-1n)/y
 const strategies=['Full','Partial','Dynamic','Cost-Optimized','Manual']
 function market(sample,key,asset,now){
  check(sample&&sample.key===key&&sample.asset===asset&&now<sample.until&&now>=sample.at,'Refresh matching market')
  const {book,context}=sample.report.observed
  const ctx=context.value,b=book.value
  check([book,context].every(r=>r.asset===asset&&r.chain===sample.chain&&r.env===sample.env&&r.expires>now)&&
    b?.asks.length&&b.bids.length&&ctx?.mark>0n&&ctx.oracle>0n&&ctx.funding!=null,'Missing market evidence')
  const lot=10n**BigInt(18-ctx.szDecimals)
  check([...b.bids,...b.asks].every(l=>l.size%lot===0n),'Bad market lot')
  return {price:ctx.mark,oracle:ctx.oracle,index:ctx.index,lot,book:b,
   funding:ctx.funding<0n?-ceil(-ctx.funding*B,Q):ceil(ctx.funding*B,Q),
   spread:sample.report.derived.spreadBps,vol:sample.vol,until:sample.until,
   source:'Hyperliquid API',l1:sample.l1}
 }
 function plan(account,m,opts){
  const {ratio,maxBasis,volLimit,budget,style,manual,frequency,elapsed}=opts
  const {price,oracle,spread,vol,lot}=m
  check(strategies.includes(style)&&ratio>=0n&&ratio<=B&&price>0n&&oracle>0n&&vol!=null&&vol>=0n&&
    [maxBasis,volLimit,budget,frequency,elapsed,spread].every(x=>typeof x==='bigint'&&x>=0n),'Invalid or missing risk inputs')
  const basis=ceil(abs(price-oracle)*B,oracle)
  check(basis<=maxBasis,'Oracle divergence · hold')
  if(m.l1)check(abs(m.l1.mark-price)*B<=maxBasis*price&&abs(m.l1.oracle-oracle)*B<=maxBasis*oracle,'L1Read divergence · hold')
  check(vol<=volLimit,'Volatility limit · hold')
  check(elapsed>=frequency,'Rebalance interval · hold')
  const delta=account.held-account.target
  const target=style==='Full'?B:style==='Dynamic'?min(B,ratio+vol*5n):ratio
  let desired=-delta*target/B
  if(style==='Manual'){
   check(manual*delta<=0n&&abs(manual)<=abs(delta),'Manual target would increase risk')
   desired=manual
  }
  const buy=desired>account.position
  const side=m.book&&(buy?m.book.asks:m.book.bids)
  const depth=side?side.reduce((sum,l)=>sum+l.size,0n):m.depth
  const size=min(min(abs(desired-account.position),opts.maxSize),depth)
  const walk=side&&size?estimate(side,size,buy):null
  const impact=side?(walk?.slippageBps??0n):m.impactBps
  const opening=account.position*(desired-account.position)>=0n&&size>0n
  if(opening)check(account.equity>0n&&account.margin*B<account.equity*opts.marginLimit,'Margin utilization · hold')
  const request={...opts,lot,price,depth,impactBps:impact,funding:m.funding,ratio:target,
   dynamic:style==='Dynamic',manualTarget:style==='Manual'?manual:undefined}
  const cap=account.equity*opts.marginLimit/B-account.margin
  check(opts.marginLimit>0n&&opts.marginLimit<=B,'Invalid margin limit')
  const riskAccount={...account,freeMargin:min(account.freeMargin,cap>0n?cap:0n)}
  const d=L.decide(riskAccount,request)
  const projectedCost=impact+4n+spread/2n+(d.order*m.funding>0n?abs(m.funding):0n)
  if(style==='Cost-Optimized'&&projectedCost>budget&&d.order){
   d.flags.push('Cost ceiling')
   d.order=d.cost=d.carry=d.notional=0n
   d.residual=delta+d.projected
  }
  const reference=side?side[0].price:price
  const executable=side&&d.order?estimate(side,abs(d.order),buy):null
  const fillPrice=executable?.vwap??(price+(buy?1n:-1n)*price*impact/B)
  const limit=buy?reference*(B+opts.maxBps)/B:ceil(reference*(B-opts.maxBps),B)
  check(opts.maxBps<B&&limit>0n&&(!d.order||(buy?fillPrice<=limit:fillPrice>=limit)),'Price outside limit')
  const carry=d.carry>0n?d.carry:0n
  const risk=ceil(abs(d.residual)*vol,abs(delta)+Q)
  const skew=delta*min(100n,abs(delta)*10n/Q)/(abs(delta)||1n)
  const edge=ceil(spread,2n)+vol+risk+basis+ceil((d.cost+carry)*B,d.notional||1n)
  check(edge+abs(skew)<B,'Unsafe quote')
  return {...d,lot,price,limit,fillPrice,impact,basis,depth,ratio:target,source:m.source,
   bid:price*(B-edge-skew)/B,ask:ceil(price*(B+edge-skew),B),index:m.index,until:m.until}
 }
 return {plan,market,strategies}
})()
if(typeof module==='object')module.exports=AdaptiveHedge
