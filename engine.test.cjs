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
