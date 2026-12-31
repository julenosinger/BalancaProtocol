'use strict'
// Isolated integer identities, with no timestamps, credentials or credited observations.
const {test}=require('node:test'),a=require('node:assert/strict')
const {price}=require('../../v5/economics232.cjs')
const {protect}=require('../../live239/execution-price.cjs')
const {bounds}=require('./book-bound.cjs')
const {edge,split,envelope}=require('./economy-stress.cjs')
const {assess,burden}=require('./economy-margin.cjs')
const {batch,net,unwrap}=require('../../live2311/cost-policy.cjs')
const W=10n**18n,S=W/1000n,P=67000000n,Q=10n**12n
test('integer attribution matches V5 at both floor and fee boundaries, with buy asymmetry intact',()=>{
 const seen=new Set()
 for(const buy of [false,true])for(const tick of [-1n,0n,1n]){
  const size=S+tick
  const state={maxSize:5n*S,economicExposure:40n*S,target:30n*S}
  const feed={oracle:P,mark:P+1n,volatility:2n,funding:-1n,depth:40n*S,spread:3n,slippage:1n}
  const q=price(state,buy,size,feed),parts=edge({state,feed},size,buy)
  a.equal(Object.values(parts).reduce((x,y)=>x+y),q.edge)
  a.equal(parts.inventory,buy?0n:100n)
  const value=buy?q.input:q.output
  const pool={mid:q.mid*Q,gross:buy?value-q.fee:value+q.fee,fee:q.fee,value,edge:q.edge,
   ...bounds({value,fee:q.fee},size,buy)}
  for(const gross of [64000n,65000n,66000n,67000n,68000n,69000n]){
   const fee=(gross+999n)/1000n,external={gross,fee,value:buy?gross+fee:gross-fee}
   const book=bounds(external,size,buy)
   const x=split(buy,size,pool,external,book)
   a.equal(x.externalCapEnforced,!buy)
   a.equal(x.adverseUSDC,x.basisUSDC+x.edgeUSDC+x.feeDeltaUSDC)
   if(x.vetoes.length)a.throws(()=>protect(pool,book,buy),/V5_BOOK_LIMIT/)
   else a.equal(protect(pool,book,buy).value,value)
   if(!buy){
    seen.add(x.vetoes.join())
    a.equal(x.floorEdgeCeilingBps<q.edge,value<book.minimum)
   }else a.equal(x.vetoes.length,0)
  }
 }
 a.ok(seen.has('EXTERNAL_FLOOR')&&seen.has('EXTERNAL_FEE_CAP')&&seen.has(''))
})
test('public book provides only necessary dynamic conditions, preserves absent and insufficient depth',()=>{
 const row=(price,size)=>({price:price*Q,size})
 const tape={external:{oracle:P*Q},book:{bids:[row(P-1n,S),row(P-2n,S)],asks:[row(P+1n,5n*S)]}}
 const out=envelope(tape,false,S)
 a.equal(out.liveCredit,0)
 a.equal(out.capacityProven,false)
 a.equal(out.minimumImpactBps,50n)
 a.ok(out.maximumVolatilityCostAndSkewBps<0n)
 a.throws(()=>envelope(tape,false,3n*S),/INSUFFICIENT_BAND_DEPTH/)
 tape.book.asks=[row(2n*P,S)]
 a.throws(()=>envelope(tape,false,S),/NO_BILATERAL_BAND/)
 tape.book.asks=[]
 a.throws(()=>envelope(tape,false,S),/NO_DEPTH/)
})
const s={x:40n*S,y:2680000n,supply:40n*S,shares:40n*S,a:W,b:10000000n,
 fee:0n,nonce:0n,rev:1n,capital:1n,paused:false}
const f={sourceChain:999,asset:159,freeInfo:10n**9n,freeRead:10n**9n,
 bid:P,bestBid:P,ask:P,bestAsk:P,oracle:P,infoPosition:0n,readPosition:0n,openOrders:0n,
 hedgeDepth:W,bidDepth:W,askDepth:W,volatilityBps:2n,costBps:1,marginBps:2000}
test('signed candidate inventory and capacity, conditional replacement and unhedged stress remain separate',()=>{
 for(const buy of [false,true]){
  const order={buy,size:S,executorFee:2n,maxIn:buy?67110n:S+2n,minOut:buy?S:66892n,maxPoolFee:67n,nonce:0n}
  const q={input:buy?67108n:S,output:order.minOut,capacity:40n*S*36n/100n,impactBps:3n,
   riskBps:3n,skewBps:0n,poolFee:67n,bookBound:buy?67335n:66665n}
  const t={kind:'swap',s,q,message:order,total:order.maxIn}
  const p={kind:'swap',order,f:{...f,pricedSize:S}}
  const o=assess(t,p)
  a.equal(o.hedgedCushionExFeeUSDC,19n)
  a.equal(o.unhedgedBandDeltaUSDC,-227n)
  a.equal(o.realized,false)
  a.equal(o.liveCredit,0)
  for(const change of [{capacity:q.capacity+1n},{skewBps:1n},{riskBps:4n,impactBps:2n}])
   a.throws(()=>assess({...t,q:{...q,...change}},p),/DYNAMIC_RISK/)
  a.throws(()=>assess(t,{...p,f:{...p.f,freeRead:1n}}),/SEGREGATED_SHORTFALL/)
  a.throws(()=>assess(t,{...p,f:{...p.f,readPosition:1n}}),/EXPOSURE/)
 }
})
test('LP mint and paused redemption reconcile each asset independently without trade evidence on exit',()=>{
 const p={kind:'join',a:S,b:67001n,f:{...f,pricedSize:0n}}
 const t={kind:'join',s,n:S,a:S,b:67000n}
 a.equal(assess(t,p).baseRemainder,0n)
 a.equal(assess({...t,s:{...s,x:0n,y:0n,supply:0n,shares:0n}},p).initial,true)
 const exit={kind:'exit',n:3n,s:{...s,x:12n,y:17n,shares:7n,supply:7n,paused:true},a:5n,b:7n,approvals:[]}
 const partial=assess(exit,{kind:'exit',shares:3n})
 a.equal(partial.baseRemainder,1n)
 a.equal(partial.cashRemainder,2n)
 a.equal(assess({...exit,n:7n,a:12n,b:17n},{kind:'exit',shares:7n}).exhausted,true)
})
test('one unit short in either asset is an explicit deficit and conversion is never realized',()=>{
 for(const buy of [true,false]){
  const amount=buy?batch:net+unwrap
  const row=burden(buy,amount-1n,net)
  a.equal(row.contingentSurplus,-1n)
  a.equal(row.realizedWei,0n)
  a.equal(burden(buy,amount,net).contingentSurplus,0n)
 }
})
