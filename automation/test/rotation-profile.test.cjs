'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {ZeroHash}=require('../readonly-ethers.mjs')
const {pins,nominated}=require('../config.cjs')
const A=require('../rotation.cjs')
const before={...A.beforeRotation,paused:true,active:ZeroHash,pending:0n,first:{evidence:ZeroHash},
 attestation:ZeroHash,witness:pins.witness,operator:pins.operator}
const review={...A.request(before,nominated),signed:false,nonce:23n,pendingNonce:23n}
for(const [stage,profile] of Object.entries({before:A.beforeRotation,after:A.afterRotation})){
 test(stage+' rotation rejects each isolated limit, epoch and sequence drift',()=>{
  A.checkProfile({...profile},profile)
  for(const [k,v] of Object.entries(profile)){
   assert.throws(()=>A.checkProfile({...profile,[k]:v+1n},profile),/ROTATION_PROFILE_DRIFT/,k)
   assert.throws(()=>A.checkProfile({...profile,[k]:undefined},profile),/ROTATION_PROFILE_DRIFT/,k)
  }
 })
}
test('the two snapshots differ only by one sequence and one revision',()=>{
 assert.deepEqual(A.afterRotation,{...A.beforeRotation,sequence:2n,revision:7n})
 assert.equal(A.beforeRotation.sequence,1n)
 assert.equal(A.beforeRotation.revision,6n)
})
test('offline review pins the two arguments, sender, target, value and exact call',()=>{
 const validate=patch=>A.checkReview({...review,...patch},before,nominated)
 validate({nonce:'18',pendingNonce:'18'})
 for(const change of [{from:nominated},{to:pins.amm},{data:'0x'},{value:'0x1'},{nonce:1}]){
  assert.throws(()=>validate({transaction:{...review.transaction,...change}}),/BAD_REVIEW/)
 }
 for(const patch of [{signed:true},{calldataHash:ZeroHash},{decoded:[...review.decoded].reverse()},{pendingNonce:24n}]){
  assert.throws(()=>validate(patch),/BAD_REVIEW/)
 }
})
test('Treasury draft comparison rejects network, role order and extra wallet requests',()=>{
 const {match}=require('../audit/treasury.cjs')
 const r={...review,before,chain:pins.chain,witness:nominated}
 const draft={chainId:pins.chain,...r.transaction}
 assert.equal(match(r,draft).maySign,false)
 for(const x of [{chainId:99901},{nonce:23},{from:nominated},{value:'0x1'},{to:pins.amm},
  {data:require('../chain.cjs').h.encodeFunctionData('rotateObserver',[nominated,pins.reconciler])}]){
  assert.throws(()=>match(r,{...draft,...x}))
 }
})
