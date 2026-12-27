'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {sourceIssue}=require('../v5/source239.cjs')
const {failure}=require('../v5/failure235.cjs')
const spec={network:{env:'mainnet',chain:99901},hyper:{chain:999},index:159}
const tape={key:'mainnet',chain:99901,coin:'HYPE',index:159,account:{user:'a'},orders:{user:'a'},
 context:{index:159,szDecimals:2},external:{chain:999,index:159,account:'a',hash:'0x'+'d'.repeat(64)}}
for(const role of ['witness','reconciler','reporter','verifier']){
 test('239 propagate the failing participant and the exact missing input for '+role,()=>{
  for(const [k,code] of [['account','ACCOUNT_UNAVAILABLE'],['orders','ORDERS_UNAVAILABLE'],['context','CONTEXT_UNAVAILABLE'],['external','HYPER_RPC_UNAVAILABLE']]){
   const issue=sourceIssue({...tape,[k]:null},spec,'a')
   assert.equal(issue,code)
   assert.deepEqual(failure(Error(issue),role,'evidence'),{error:code,role,stage:'evidence'})
   for(const error of ['TIMEOUT','RPC_THROTTLED']){
    assert.equal(sourceIssue({...tape,errors:{[k]:error}},spec,'a'),error)
    assert.deepEqual(failure(Error(error),role,'evidence'),{error,role,stage:'evidence'})
   }
  }
 })
}
test('239 failed transport never makes a wrong market, reorg or account acceptable',()=>{
 for(const errors of [{orders:'RPC_THROTTLED'},{context:'TIMEOUT'},{account:'BACKWARDS_BLOCK'}]){
  assert.equal(sourceIssue({...tape,context:{...tape.context,index:160},errors},spec,'a'),'SOURCE_IDENTITY')
  assert.equal(sourceIssue({...tape,external:{...tape.external,account:'b'},errors},spec,'a'),'UNVERIFIED_ACCOUNT')
  assert.equal(sourceIssue({...tape,errors:{...errors,external:'REORG'}},spec,'a'),'REORG')
 }
 assert.equal(sourceIssue(tape,spec,'a'),null)
})
