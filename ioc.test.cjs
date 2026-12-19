const test=require('node:test'),assert=require('node:assert/strict')
const {sweep,tickFor}=require('./execution/strategy')
for(const buy of [false,true]){
 test((buy?'buy':'sell')+' IOC does not cross an ineligible second level at an acceptable VWAP',()=>{
  const r=sweep([{price:100n,size:1n},{price:buy?102n:98n,size:1n}],buy,2n,buy?101n:99n,1n,1n)
  assert.deepEqual([r.filled,r.remaining,r.worst,r.vwap],[1n,1n,100n,100n])
 })
 test('rounds '+(buy?'buy down':'sell up')+' and excludes sublots',()=>{
  const r=sweep([{price:100n,size:19n},{price:buy?105n:95n,size:30n}],buy,27n,buy?104n:96n,10n,5n)
  assert.deepEqual([r.limit,r.depth,r.filled,r.remaining],[100n,10n,10n,17n])
 })
}
test('integer tick exception and maximum perp decimal places',()=>{
 assert.equal(tickFor(123456n*10n**18n,10n**16n),10n**18n)
 assert.equal(tickFor(1234n*10n**18n,10n**16n),10n**17n)
 assert.equal(tickFor(10n**13n,10n**16n),10n**14n)
})
test('partial final level and worst price',()=>{
 const r=sweep([{price:100n,size:12n},{price:99n,size:30n}],false,20n,99n,1n,1n)
 assert.equal(r.fills[1].size,8n)
 assert.equal(r.worst,99n)
 assert.equal(r.slippageBps,40n)
})
