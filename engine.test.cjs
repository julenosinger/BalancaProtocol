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
