'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const O=require('../v5/operations232.cjs')
const {fixture}=require('./operation-fixture232.cjs')
for(const network of ['testnet','mainnet']){
 for(const buy of [true,false])test('232 '+network+' four independent proofs '+(buy?'buy':'sell'),async()=>{
  const x=await fixture({network,buy})
  const b=await O.aggregate(x.args)
  assert.equal(new Set(b.signatures).size,4)
  assert.equal(b.chain,x.p.chain)
  assert.equal(b.order.sequence,'2')
  assert.equal(b.method,'swapAtomic')
  assert.ok(b.expires>x.clock()&&b.expires<x.clock()+15000)
  assert.equal(x.db.prepare('select count(*) as n from v5_lease').get().n,4)
 })
 test('232 '+network+' reconciliation requires two observations and no prices',async()=>{
  const x=await fixture({network,policy:{purpose:'RECONCILE_ATOMIC',size:'0',max_in:'0',min_out:'0'}})
  const b=await O.aggregate(x.args)
  assert.equal(b.signatures.length,2)
  assert.equal(b.prices,null)
  assert.equal(b.method,'reconcileAtomic')
 })
}
test('232 lost replies and restart recover only the same signed statements',async()=>{
 const x=await fixture()
 const original=await O.aggregate(x.args)
 const resume=await x.j.resume(x.s)
 for(const k of Object.keys(x.services))x.services[k]=O.roleService(x.inputs[k])
 const retry=await O.aggregate({...x.args,resume})
 assert.deepEqual(retry,original)
 await assert.rejects(O.aggregate(x.args),/ROUND_CONFLICT/)
 assert.equal(x.db.prepare('select count(*) as n from v5_lease').get().n,4)
})
test('232 interrupted signing round before first seal can resume based on each local reading',async()=>{
 const x=await fixture()
 await assert.rejects(O.aggregate({...x.args,save:async c=>{await x.j.save(c);throw Error('connection')}}),/connection/)
 const resume=await x.j.resume(x.s)
 for(const k of Object.keys(x.services))x.services[k]=O.roleService(x.inputs[k])
 assert.equal((await O.aggregate({...x.args,resume})).signatures.length,4)
})
test('232 replacement requires both clocks past the deadline',async()=>{
 const x=await fixture()
 const b=await O.aggregate(x.args)
 await x.wait(23000)
 await assert.rejects(x.j.resume(x.s),/STALE_BLOCK/)
 x.s.block.timestamp=E.toQuantity(Math.floor(x.clock()/1000))
 assert.equal(await x.j.resume(x.s),undefined)
 const c=await O.aggregate(x.args)
 assert.notDeepEqual(c.signatures,b.signatures)
})
test('232 changed treasury terms or chain cannot authorize signing',async()=>{
 const {p,g,row,clock}=await fixture()
 assert.throws(()=>O.validate(p,g,{...row,buy:1},clock()),/TREASURY/)
 assert.throws(()=>O.validate(p,{...g,chain:99901},row,clock()),/STOP/)
 assert.throws(()=>O.validate(p,{...g,emergency_stop:1},row,clock()),/STOP/)
 assert.throws(()=>O.validate(p,g,row,g.end_ms),/STOP/)
})
test('232 insufficient margin blocks increasing inventory, permits strict reduction',async()=>{
 await assert.rejects(O.aggregate((await fixture({free:'0'})).args),/MARGIN/)
 const b=await O.aggregate((await fixture({free:'0',buy:true})).args)
 assert.equal(b.order.buy,true)
})
for(const [name,edit] of Object.entries({
 'stop':x=>x.controls.witness.emergency_stop=1,
 'nonce':x=>x.s.nonce=2,'wrong contract':x=>x.s.amm=x.p.mandate,
 'changed revision':x=>x.s.revision=10,
 'pending IOC':x=>x.s.pending=1,
 'expired block':x=>x.s.block.timestamp='0x1',
 'deficit':x=>x.s.quote.available=0,
 'reorganization':x=>x.services.verifier=O.roleService({...x.inputs.verifier,canonical:async()=>false}),
 'wrong key':x=>x.services.witness=O.roleService({...x.inputs.witness,wallet:x.people.reporter}),
 'concurrent break':x=>x.db.exec('UPDATE v5_grant SET emergency_stop=1'),
 'daily volume':x=>{x.s.volumeDay=Math.floor(x.clock()/86400000);x.s.dailyVolume=x.p.limits.dailyVolumeLimit}
}))test('232 refuses '+name,async()=>{
 const x=await fixture();edit(x)
 await assert.rejects(O.aggregate(x.args))
})
test('232 individual worker disagreement fails even with three matching roles',async()=>{
 const x=await fixture({edit:(r,k)=>{if(k==='verifier')r.t.external.oracle='110000000000000000000'}})
 await assert.rejects(O.aggregate(x.args),/PRICE/)
})
