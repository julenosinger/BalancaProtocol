'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {failure,at}=require('../v5/failure235.cjs')
for(const reason of ['CANDLE_ROLLOVER','CANDLES_UNAVAILABLE','STALE_CANDLES','RPC_KINETIQ_CALL_THROTTLED','SOURCE_IDENTITY']){
 test('239 preserve '+reason+' at the proof boundary',async()=>{
  const entry={role:'coordinator',stage:'assembly',error:reason}
  assert.deepEqual(failure({...entry,providerText:'restricted'}),entry)
  await assert.rejects(at('coordinator','assembly',async()=>entry),e=>e.error===reason&&e.stage==='assembly'&&e.role==='coordinator')
 })
}
test('239 no unexpected provider text crosses the boundary',()=>{
 assert.equal(failure({stage:'assembly',error:'external information'}).error,'ASSEMBLY_UNAVAILABLE')
})
