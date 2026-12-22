'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {bounds,prepareSwap}=require('../v5/swap231.cjs')
const p=require('../v5/manifest23.json')
const hash=n=>'0x'+n.repeat(64)
const order={trader:hash('a').slice(0,42),buy:true,size:1n,maxIn:1n,minOut:1n,version:12n,nonce:0n,sequence:3n,anchor:hash('a'),deadline:130}
const state={...p.roles,chain:p.chain,planHash:p.planHash,amm:p.amm,proofs:p.proofs,mandate:p.mandate,verified:true,
 paused:false,stop:false,breaker:false,pending:false,authorizedFor:'SWAP_ATOMIC',trader:order.trader,nonce:0n,
 epoch:1,roleEpoch:1,revision:12n,sequence:2n,maxSize:p.limits.maxSize,anchor:order.anchor,marketId:p.genesis.marketId}
const point={user:p.roles.account,market:state.marketId,next:3n,size:0}
const pair={sourceChain:998,asset:135,firstHeight:20,nextHeight:21,firstBlock:hash('b'),nextBlock:hash('c'),
 info:{...point,observedAt:98},read:{...point,observedAt:99}}
const prices={sourceBlock:pair.nextBlock,time:99,feed:{time:100}}
test('231 V5 keeps source review, signed order and on-chain inclusion deadlines separate',()=>{
 assert.deepEqual(bounds(p,order,pair,prices,state,100000),{reviewUntil:113000,inclusionUntil:129000})
 assert.throws(()=>bounds(p,order,pair,prices,state,113000),/EXPIRED/)
 assert.throws(()=>bounds(p,{...order,deadline:131},pair,prices,state,100000),/EXPIRED/)
})
test('231 V5 refuses the diagnostic pilot, pending operations and stops before collecting proofs',async()=>{
 for(const patch of [{stop:true},{paused:true},{breaker:true},{pending:true},{authorizedFor:'PAUSED_PILOT_V1'}]){
  await assert.rejects(prepareSwap({plan:p,order,pair,prices,state:{...state,...patch},clock:()=>100000,
   bundle:()=>assert.fail('proof call')}),/SWAP_UNAVAILABLE/)
 }
})
test('231 V4 and Mainnet cannot reuse a V5 Testnet request',()=>{
 for(const patch of [{schema:'balanca/4'},{network:'mainnet'},{proofs:p.amm}]){
  assert.throws(()=>bounds({...p,...patch},order,pair,prices,state,100000),/WRONG_TARGET/)
 }
 for(const patch of [{asset:159},{sourceChain:999},{nextHeight:20},{firstBlock:pair.nextBlock}]){
  assert.throws(()=>bounds(p,order,{...pair,...patch},prices,state,100000),/SOURCE_CHANGED/)
 }
})
test('231 changing the nonce, revision, epoch, size or anchor requires a new order',()=>{
 for(const patch of [{nonce:1},{revision:11},{epoch:2},{anchor:hash('d')},{maxSize:0}]){
  assert.throws(()=>bounds(p,order,pair,prices,{...state,...patch},100000),/ORDER_CHANGED/)
 }
 assert.throws(()=>bounds(p,order,pair,prices,{...state,witness:state.reconciler},100000),/WRONG_ROLE/)
})
