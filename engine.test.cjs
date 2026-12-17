const test=require('node:test'),assert=require('node:assert/strict'),Market=require('./engine.js')
test('no overdraft on either side',()=>{
 for(const side of ['buy','sell']){
  const m=new Market()
  for(let i=0;i<10;i++){m.perp=50-m.eth;assert.equal(m.trade(side,5),'')}
  m.perp=50-m.eth
  assert.match(m.trade(side,5),/inventory/)
  assert.ok(m.eth>=0&&m.cash>=0)
 }
})
test('invalid inputs do not mutate balances',()=>{
 const m=new Market()
 for(const n of [NaN,0,-1,Infinity,6])assert.ok(m.trade('sell',n))
 assert.equal(m.volume,0)
})
test('hedge offsets only deviation from target',()=>{
 const m=new Market();m.trade('sell',4);m.step();assert.equal(m.perp,-4)
 assert.ok(m.cost>0)
})
for(const scenario of ['Normal','Flash crash','Thin liquidity','Oracle outage','Hedge outage']){
 test(scenario+' deterministic replay and accounting',()=>{
  const m=new Market(scenario),r=new Market(scenario)
  for(let i=0;i<500;i++){
   m.step();r.step()
   assert.ok(m.eth>=0&&m.cash>=0&&Number.isFinite(m.pnl))
   assert.ok(Math.abs(m.pnl-(m.cash+m.eth*m.price+m.margin-340000))<1e-7)
   if(m.stale)assert.ok(m.trade('buy',1))
   if(m.offline)assert.ok(!m.events.some(e=>e[0]>=20&&e[1]==='Perp hedge'))
  }
  assert.deepEqual(m,r)
 })
}
test('limit changes are atomic and validate relationships',()=>{
 const m=new Market(),prev=m.limits
 for(const bad of [{trigger:70000},{maxSize:0},{loss:NaN},{exposure:0}]){
  assert.throws(()=>m.configure({...prev,...bad}),RangeError)
  assert.equal(m.limits,prev)
 }
 m.configure({...prev,maxSize:1})
 assert.ok(m.trade('sell',2))
})
test('offline accepts strictly reducing trades only',()=>{
 const m=new Market('Hedge outage');m.time=20;m.eth=52
 assert.ok(m.trade('sell',1))
 assert.ok(m.trade('buy',4))
 assert.equal(m.trade('buy',1),'')
})
test('partial hedge never exceeds book depth',()=>{
 const m=new Market('Thin liquidity')
 m.trade('sell',5);m.step()
 assert.equal(m.perp,-1)
 assert.ok(m.cost>0&&m.fees+m.impact===m.cost)
})
test('loss stop latches across settings changes and blocks execution',()=>{
 const m=new Market('Flash crash')
 m.configure({...m.limits,loss:5000})
 for(let i=0;i<35;i++)m.step()
 assert.equal(m.time,30)
 assert.equal(m.state,'Loss stop')
 m.configure({...m.limits,loss:50000})
 assert.ok(m.trade('buy',1))
 m.step();assert.equal(m.time,30)
})
test('P&L attribution reconciles independently from ETH mark changes',()=>{
 for(const s of ['Bull market','Bear market','High volatility','Liquidity crisis']){
  const m=new Market(s);let carry=0
  for(let i=0;i<400;i++){
   const {eth,price}=m;m.step();carry+=eth*(m.price-price)
   assert.ok(Math.abs(m.spread+carry+m.gross+m.funding-m.impact-m.fees-m.pnl)<1e-6)
   if(s==='Liquidity crisis'&&m.time>=20)assert.equal(m.depth,.25)
  }
 }
})
const bookPricing=require('./pricing.js')
test('VWAP uses the correct side and the last level only as needed',()=>{
 const book={asks:[{price:101,size:1},{price:104,size:2}],bids:[{price:99,size:1},{price:96,size:2}]}
 const long=bookPricing.walk(book,1.5,100),short=bookPricing.walk(book,-1.5,100)
 assert.equal(long.vwap,102)
 assert.equal(short.vwap,98)
 assert.equal(long.impact,3)
 assert.equal(short.impact,3)
 assert.equal(long.count,2)
 assert.equal(long.fee,153*.00035)
 assert.equal(bookPricing.walk(book,-5,100).unfilled,2)
 assert.equal(bookPricing.walk(book,0,100).vwap,null)
})
test('thin book raises price of new exposure and discloses unfilled amount',()=>{
 const m=new Market('Thin liquidity'),a=m.quote(5),b=new Market().quote(5)
 assert.ok(a.ask>b.ask&&a.bid<b.bid)
 assert.equal(a.buy.hedge.qty,1)
 assert.equal(a.sell.hedge.qty,-1)
 assert.equal(a.buy.residual,4)
 assert.equal(a.buy.reserve,36)
 assert.equal(b.buy.reserve,0)
 assert.equal(b.buy.residual,0)
 assert.equal(m.trade('buy',5),'')
 assert.equal(m.events[0][3],a.ask)
 assert.equal(m.quote(2).sell.cost,0)
 assert.equal(m.quote(2).sell.reserve,0)
})
test('hedge off does not charge simulated hedge costs',()=>{
 const q=new Market('Thin liquidity',false).quote(5)
 assert.equal(q.sell.hedge,null)
 assert.equal(q.sell.cost+q.sell.reserve,0)
})
test('quotes fail closed on invalid, unavailable and stale snapshots',()=>{
 const b=new Market().snapshot()
 for(const invalid of [null,{...b,bids:[]},{...b,height:-1},{...b,market:'BTC/USDC'},
  {...b,timestampMs:3000},{...b,timestampMs:0},{...b,timestampMs:2000,asks:b.bids},
  {...b,timestampMs:2000,bids:b.bids.slice().reverse()},
  {...b,timestampMs:2000,asks:[{price:3100,size:NaN}]}]){
   const m=new Market('Normal',true,()=>invalid);m.time=2
   assert.ok(m.quote(1).error)
   assert.ok(m.trade('buy',1))
   assert.equal(m.events.length,0)
 }
 const unavailable=new Market('Normal',true,()=>{throw Error('Offline')})
 unavailable.eth+=3;unavailable.step()
 assert.equal(unavailable.perp,0)
 assert.equal(unavailable.events.length,0)
})
test('injected asymmetric book drives actual hedge and P&L',()=>{
 const m=new Market('Normal',true,({price,time})=>({
  height:time,timestampMs:time*1000,market:'ETH/USDC',
  asks:[{price:price+1,size:5}],bids:[{price:price-3,size:2}]
 }))
 const q=m.quote(4)
 assert.equal(q.buy.hedge.qty,4)
 assert.equal(q.sell.hedge.qty,-2)
 m.trade('sell',4);m.step()
 assert.equal(m.perp,-2)
 assert.equal(m.impact,6)
 assert.equal(m.events.find(x=>x[1]==='Perp hedge')[3],m.price-3)
})
test('deterministic quotes are read-only across a price ladder',()=>{
 const m=new Market(),state=JSON.stringify(m)
 let previous=0
 for(const size of [.1,1,2,3,4,5]){
  const q=m.quote(size)
  assert.ok(q.ask>=previous&&q.ask>q.bid)
  previous=q.ask
 }
 assert.equal(state,JSON.stringify(m))
})

test('all pairs have equivalent initial risk, independent inventory and scaled hedges',()=>{
 const pricing=require('./pricing.js')
 for(const base of ['ETH','BTC','HYPE','SOL']){
  const m=new Market('Normal',true,undefined,base)
  const {unit}=m.spec
  assert.equal(m.pnl,0)
  assert.equal(m.snapshot().market,base+'/USDC')
  assert.equal(m.target*m.price,150000)
  assert.equal(m.trade('buy',4*unit),'')
  assert.ok(Math.abs(m.exposure-12000)<1e-6)
  m.step()
  assert.ok(Math.abs(m.perp-4*unit)<1e-8)
  assert.ok(m.quote(11*unit).error)
  const wrong=new Market('Normal',true,x=>pricing.synthetic({...x,base:base==='ETH'?'BTC':'ETH'}),base)
  assert.equal(wrong.snapshot(),null)
  assert.ok(wrong.trade('sell',unit))
  assert.equal(wrong.inventory,wrong.target)
 }
 assert.throws(()=>new Market('Normal',true,undefined,'UNKNOWN'))
})
