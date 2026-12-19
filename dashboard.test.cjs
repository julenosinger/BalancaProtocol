const {test}=require('node:test')
const assert=require('node:assert/strict')
const {valuation,series,display,dollars}=require('./vault/dashboard.cjs')

const unit=10n**18n,now=1800000000000
function snapshot(){
 return {unit,mark:31000000n,priceUntil:now+1000,
  summary:{base:{token:'0xaa',reserves:4n*unit},quote:{token:'0xbb',reserves:1500000n}},
  core:{observedAt:now-100,coin:'HYPE',position:-3n*unit,rows:[]},
  guard:{maxAge:300n,positionAt:BigInt(now/1000)-299n,nativeAligned:true,marginFresh:true},
  reported:{position:-3n*unit}}
}
function row(amount,stamp,change={}){
 return {stamp,body:JSON.stringify({unit:String(unit),base:{token:'0xAA',reserves:String(amount*unit)},
  quote:{token:'0xbb',reserves:'1500000'},mark:'31000000',nav:String(amount*31000000n+1500000n),...change})}
}

test('an empty or unverified market has no monetary series',()=>{
 assert.deepEqual(valuation(null),{})
 assert.deepEqual(series(null,{history:[row(1n,now)]},24,now),{pool:[],hedge:[]})
 assert.equal(dollars(null,6),'—')
 assert.equal(dollars(0n,6),'$0.00')
 assert.equal(display(1n,18),'<0.0001')
 assert.equal(dollars(-1040000n,6),'−$1.04')
})
test('marked reserves, net position and coverage use integer units and independent expiry',()=>{
 const s=snapshot()
 const v=valuation(s,now)
 assert.equal(v.nav,125500000n)
 assert.equal(v.exposure.residual,unit)
 assert.equal(v.exposure.ratio,'75.00%')
 assert.equal(valuation(s,now+1001).nav,null)
 assert.equal(valuation(s,now+1001).exposure.ratio,'75.00%')
 assert.equal(valuation(s,now+2000).exposure,null)
 s.summary.base.reserves=0n
 assert.equal(valuation(s,now).exposure.ratio,'—')
})
test('a stale observation, liquidation, invalid margin or suspended hedge cannot reduce live exposure',()=>{
 for(const change of [s=>s.core=null,s=>s.core.observedAt=now-15000,s=>s.core.position=0n,
   s=>s.core.position=-unit,s=>s.guard.nativeAligned=false,s=>s.guard.marginFresh=false,s=>s.guard.positionAt=0n]){
  const s=snapshot()
  change(s)
  assert.equal(valuation(s,now).exposure,null)
  assert.equal(valuation(s,now).nav,125500000n)
 }
})
test('NAV changes from capital flows never become P&L, invalid or foreign D1 rows are skipped',()=>{
 const history=[row(7n,now+1),row(6n,now),row(9n,now),row(5n,now-1,{nav:'1'}),
  row(5n,now-2,{unit:'1'}),row(3n,now-3,{quote:{token:'0xcc',reserves:0}}),
  row(10n,now-4,{mark:null,nav:null}),{stamp:now-5,body:'{'},row(1n,now-6),row(3n,now-3600001)]
 const {pool,hedge}=series(snapshot(),{history},1,now)
 assert.deepEqual(pool,[{t:now-6,value:32500000n},{t:now,value:187500000n}])
 assert.deepEqual(hedge,[])
})
test('only returned fills in the selected period and market contribute to gross closed P&L',()=>{
 const s=snapshot()
 const fill=(tid,closedPnl,time,coin='HYPE')=>({coin,time,closedPnl,tid})
 s.core.rows=[fill(1,'2',now-2),fill(2,'-0.1',now),fill(2,'-0.1',now),fill(3,'1',now),
  fill(4,'99',now,'BTC'),fill(5,'45',now+100),fill(6,'22',now-3600001)]
 assert.deepEqual(series(s,null,1,now).hedge,[{t:now-2,value:2n*unit},{t:now,value:29n*unit/10n}])
 assert.equal(series(s,null,6,now).hedge.at(-1).value,249n*unit/10n)
 s.core.rows.push(fill(7,'not a price',now))
 assert.deepEqual(series(s,null,1,now).hedge,[])
})
