'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const R=require('../rehearsal.cjs')
const {context}=require('../fleet.cjs')
const {totals}=require('../admission.cjs')
const {pins}=require('../config.cjs')
const env={ALCHEMY_API_KEY:'local-test',ALCHEMY_MAINNET_API_KEY:'local-main'}
const slot='admission14/'+context('testnet').namespace
function create(){
 const store=new Map([[slot,{result:{},cost:{retryAt:0}}]])
 return {get:k=>structuredClone(store.get(k)),put:(k,v)=>store.set(k,structuredClone(v))}
}
test('scheduled rehearsal uses independent lease, no caller supplied chain or duplicated credentials',async()=>{
 const s=create(),now=()=>1000
 let count=0
 async function run(io,p){
  assert.equal(p,pins)
  assert.equal(io.sign,undefined)
  count++
  return {writes:0,maySign:false,gas:1n}
 }
 for(const k of ['mainnet','hyperevm-testnet','arc-mainnet','unknown'])await R.sample(s,k,env,now,run)
 assert.equal(count,0)
 await assert.rejects(R.sample(s,'testnet',{...env,ALCHEMY_API_KEY:env.ALCHEMY_MAINNET_API_KEY},now,run),/DUPLICATE_CREDENTIAL/)
 await Promise.all([1,2].map(()=>R.sample(s,'testnet',env,now,run)))
 assert.equal(count,1)
 assert.equal(R.report(s,'testnet').data.gas,'1')
 assert.equal(R.report(s,'mainnet'),null)
 assert(!JSON.stringify(R.report(s,'testnet')).includes('local-test'))
})
test('interrupted work reserves CU, same time retry is suppressed and no secret saved',async()=>{
 const s=create(),clock=()=>0
 await assert.rejects(R.sample(s,'testnet',env,clock,async()=>{throw Error('aborted')}))
 await R.sample(s,'testnet',env,clock,assert.fail)
 const row=R.report(s,'testnet')
 assert.equal(row.inProgress,true)
 const usage=totals([{key:'testnet',rehearsal:row}],0)
 assert.equal(usage.httpCUWithReservations,1200)
 assert.equal(usage.dailyCeiling,900000)
})
test('do not query during embargo or with invalid provider status',async()=>{
 for(const blocked of [{error:'RPC_THROTTLED'},{inProgress:true},{cost:{retryAt:8000}}]){
  const s=create();s.put(slot,{...s.get(slot),...blocked})
  await R.sample(s,'testnet',env,()=>100,assert.fail)
  assert.equal(R.report(s,'testnet'),null)
 }
})
test('missing live state blocks before external account lookups',async()=>{
 const r=await R.rehearse({call:async()=>{throw Error('untrusted upstream')},post:assert.fail},pins)
 assert.equal(r.stage,'snapshot');assert(r.error)
 assert.equal(r.maySign,false);assert.equal(r.writes,0)
 assert(!JSON.stringify(r).includes('untrusted upstream'))
})
