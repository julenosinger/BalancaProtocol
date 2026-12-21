'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {gaps}=require('../audit/gate-report.cjs')
function row(){
 return {start:1000,elapsedMs:1000,chain:99801,hyper:998,writes:0,signing:false,errors:[],screen:false,
  info:{mark:'1010000000000000000',oracle:'1000000000000000000',started:1000,received:1900,index:135,divergent:false},
  external:{index:135,block:'0x1',anchor:{number:'0x1'},mark:'10100',oracle:'10000',divergent:false},
  head:{number:'0x10',timestamp:'0x110'},finalized:{number:'0x1',timestamp:'0x40'},lag:208,gasPrice:'120000000'}
}
test('offline audit compares exact Q18 prices before basis point rounding and accounts for session deadline',()=>{
 const a=row(),b=gaps([a],302000)
 assert.equal(b.priceWithinLimit,1)
 assert.equal(b.finalityRoom,1)
 assert.equal(gaps([a],300000).finalityRoom,0)
 a.info.mark='1010000000000000001'
 assert.throws(()=>gaps([a],302000))
 a.info.divergent=true
 const v=gaps([a],302000)
 assert.equal(v.priceWithinLimit,0)
 assert.equal(v.crossSourceOutside,0)
 assert.deepEqual(v.infoGapBpsFloor,['100','100'])
})
test('offline audit distinguishes cross-provider gaps from mark and oracle deviations',()=>{
 const a=row()
 a.external.mark=a.external.oracle='20000'
 const r=gaps([a],330000)
 assert.equal(r.crossSourceOutside,1)
 assert.equal(r.infoOutside+r.externalOutside+r.priceWithinLimit,0)
 delete a.external
 a.errors=['STALE_OBSERVATION']
 delete a.info.started
 const b=gaps([a],330000)
 assert.equal(b.both,0)
 assert.equal(b.priceWithinLimit,0)
 assert.equal(b.missingInfoStart,1)
})
test('offline audit rejects repeated samples, mixed networks, changed block lag or out-of-window observations',()=>{
 const a=row()
 assert.throws(()=>gaps([a,a],310000))
 for(const change of [{chain:99901},{hyper:999},{lag:204},{signing:true},{writes:1},{start:310000}]){
  assert.throws(()=>gaps([{...a,...change}],310000))
 }
})
