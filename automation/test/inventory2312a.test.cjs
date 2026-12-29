'use strict'
// These are public quote and contract tests. No provider, account, or transaction.
const {test}=require('node:test'),a=require('node:assert/strict')
const c=require('../live239/release.json'),plan=require('../v5/mainnet-history234.json')
const {price,assess}=require('../v5/economics232.cjs')
const {quote,protect}=require('../live239/execution-price.cjs')
const {estimate}=require('../../vault/intent239-ui.cjs')
const limits=plan.input,T=BigInt(limits.target),cap=BigInt(c.maxSize),W=10n**18n
const excess=2n*T,usd=6n*10n**6n,total=10n**15n
const ceil=(n,d)=>(n+d-1n)/d,mid=67000000n
// Illustrative fee fixtures only. No production balances or execution samples are used.
const fees=['200000000000000','30000'],size=total-BigInt(fees[0])
function frame(base=T,cash=usd,vol='4'){
 const at=Date.now()
 return {at,until:at+12000,chain:c.chain,market:c.amm,plan:c.planHash,height:1,hash:'0x'+'1'.repeat(64),
  state:{target:limits.target,maxSize:c.maxSize,economicExposure:String(base),whype:String(base),usdc:String(cash)},
  feed:{time:String(Math.floor(at/1000)),depth:String(100n*W),mark:String(mid),oracle:String(mid),
   spread:'4',slippage:'2',volatility:vol,funding:'0'}}
}
function preview(f,buy=false,bid=mid){
 const level=n=>[{price:n*10n**12n,size:W}]
 const view={chain:c.chain,market:{address:c.amm,fee:10n,paused:false},atomic:true,freshInfo:true,
  started:f.at,stamp:f.at,oracle:mid*10n**12n,mark:mid*10n**12n,
  book:{time:f.at,bids:level(bid),asks:level(bid+1000n)}}
 const budget=buy?90000n:total
 const q=estimate({...c,frame:f,executorFees:fees},{buy,budget},view)
 const fee=BigInt(fees[+buy]),p=quote(f,buy,q.size)
 a(q.budget<=budget&&q.budget>=fee+(buy?p.value:q.size))
 a.equal(q.poolFee,p.fee)
 a(q.maxPoolFee>=p.fee&&q.maxPoolFee<=ceil(p.fee*10050n,10000n))
 if(buy){a.equal(q.minOut,q.size);a(q.budget<=p.maximum+fee)}
 else{
  a.equal(q.size+fee,total)
  a.equal(q.minOut,ceil((p.value>q.book?p.value:q.book)*9950n,10000n))
  a(p.value>=q.minOut)
 }
 return q
}
function risk(f,buy,pos,margin=BigInt(limits.minMargin),delta=0n,extra={}){
 const s={...limits,...f.state,baseLedger:{available:f.state.whype},quote:{available:f.state.usdc},
  block:{timestamp:f.feed.time},volumeDay:BigInt(f.feed.time)/86400n,dailyVolume:0n,...extra}
 const q=price(s,buy,size,f.feed)
 return assess(s,{size,buy,maxIn:q.input,minOut:q.output},
  {read:{size:pos,freeMargin:margin},info:{size:pos+delta,freeMargin:margin}},
  {feed:f.feed,price:f.feed.mark})
}
test('public contract profile and protected slippage match',()=>{
 a.equal(plan.planHash,c.planHash);a.equal(limits.maxSize,c.maxSize)
 a.equal(c.slippageBps,50)
})
test('every positive sale saturates the inventory term at twice the target',()=>{
 a((excess+1n-T)*50n/cap>=100n)
 const f=frame(excess)
 for(const n of [total-BigInt(c.executorFeeCaps[0]),size,total,cap]){
  const sell=quote(f,false,n),buy=quote(f,true,n)
  a.equal(sell.edge,113n);a.equal(buy.edge,13n)
  a(sell.gross<=usd&&sell.value<buy.value)
 }
 a.throws(()=>preview(f),/V5_BOOK_LIMIT/);preview(f,true)
 a.throws(()=>quote(f,false,cap+1n),/INSUFFICIENT_DEPTH/)
})
test('both sides at target, excess quote, proportional deposit and withdrawal',()=>{
 const base=frame(T,T*mid/W),larger=frame(T*2n,T*2n*mid/W)
 preview(base);preview(base,true)
 a.equal(base.state.target,larger.state.target)
 a.equal(BigInt(larger.state.whype)*BigInt(base.state.usdc),BigInt(base.state.whype)*BigInt(larger.state.usdc))
 a.throws(()=>preview(larger),/V5_BOOK_LIMIT/);preview(larger,true)
 const restored=frame(BigInt(larger.state.whype)-T,BigInt(larger.state.usdc)-T*mid/W)
 a.deepEqual(restored.state,base.state);a.deepEqual(preview(restored),preview(base))
 const light=frame(T-2n*cap,usd)
 preview(light);preview(light,true);a.equal(quote(light,false,size).edge,13n)
 a.equal(quote(light,true,size).edge,113n)
})
test('book movement, volatility, freshness, precision and liquidity remain binding',()=>{
 const f=frame(),q=quote(f,false,size)
 a.throws(()=>preview(f,false,mid*102n/100n),/V5_BOOK_LIMIT/)
 a.throws(()=>preview(frame(T,usd,'60')),/V5_BOOK_LIMIT/)
 a.throws(()=>quote(frame(T,usd,'501'),false,size),/RISK_EDGE/)
 a.throws(()=>quote(f,false,size,f.until),/V5_FRAME/)
 a.throws(()=>quote({...f,feed:{...f.feed,mark:String(mid*102n/100n)}},false,size),/PRICE_DIVERGENCE/)
 a.throws(()=>quote(frame(size-1n),true,size),/NO_LIQUIDITY/)
 a.throws(()=>quote(frame(T,q.gross-1n),false,size),/NO_LIQUIDITY/)
 a.equal(quote(frame(T,q.gross),false,size).gross,q.gross)
 const book={value:q.value,minimum:q.value,maximum:size,maxPoolFee:q.fee}
 a.equal(protect(q,book,false).minimum,q.value)
 a.throws(()=>protect(q,{...book,minimum:q.value+1n},false),/V5_BOOK_LIMIT/)
 a.throws(()=>protect(q,{...book,maxPoolFee:q.fee-1n},false),/V5_BOOK_LIMIT/)
})
test('independent hypothetical hedge and margin gates cannot override price protection',()=>{
 const f=frame(excess)
 a.throws(()=>risk(f,false,0n),/REDUCTION_ONLY/)
 risk(f,true,0n)
 // A sale reduces a net short, but worsens a net long. Test both
 // signs under a deficit before testing the excess-inventory veto.
 const short=-(excess+2n*cap)
 a(risk(f,false,short,0n).output>0n)
 a.throws(()=>risk(f,true,short,0n),/INSUFFICIENT_MARGIN/)
 const pos=-(excess-2n*cap)
 risk(f,false,pos)
 a.throws(()=>preview(f),/V5_BOOK_LIMIT/)
 a.throws(()=>risk(f,false,pos,0n),/INSUFFICIENT_MARGIN/)
 a.throws(()=>risk(f,false,pos,BigInt(limits.minMargin),1n),/POSITION_DISAGREEMENT/)
 a.throws(()=>risk(frame(T),false,0n,BigInt(limits.minMargin),0n,{dailyVolume:limits.dailyVolumeLimit}),/DAILY_VOLUME/)
 a.throws(()=>risk(frame(BigInt(limits.maxInventory)),false,pos),/INVENTORY/)
})
test('integer reserves, fee conservation and same-mid round trips on a finite grid',()=>{
 for(const b of [T-cap,T,T+cap,excess])for(const n of [size,cap/2n,cap]){
  const f=frame(b),sell=quote(f,false,n)
  const baseAfter=b+n,cashAfter=usd-sell.gross
  a(cashAfter>=0n&&baseAfter<=BigInt(limits.maxInventory))
  a.equal(cashAfter+sell.value+sell.fee,usd)
  const buy=quote(frame(baseAfter,cashAfter),true,n)
  a.equal(baseAfter-n,b);a.equal(buy.value,buy.gross+buy.fee)
  a.equal(cashAfter+buy.gross+buy.fee+sell.fee,usd+buy.value-sell.value)
  a(buy.value>sell.value)
  const first=quote(f,true,n),reverse=quote(frame(b-n,usd+first.gross),false,n)
  a(first.value>reverse.value)
 }
})
