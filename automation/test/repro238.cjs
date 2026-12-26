'use strict'
// Isolated deterministic regression. The input deliberately represents an expired ticket.
const T=require('../../vault/ticket237a.cjs')
const assert=require('node:assert/strict')
const now=1800000000000
const p={kind:'swap',block:{time:now-14000},until:now,proof:{order:{deadline:now/1000+5},expires:now,pair:{info:{observedAt:now/1000-15},read:{observedAt:now/1000-14}}}}
let tries=0
;(async()=>{
 await assert.rejects(T.renew({prior:p,clock:()=>now,valid:()=>true,measure:(k,task)=>task(),prepare:async()=>{tries++;return {p}},progress:()=>{}}),e=>{
  console.log('replay',e.message)
  return e.message.includes('5s to inclusion and 0s of evidence')})
 assert.equal(tries,2)
 const sw=require('../../vault/swap-wallet.cjs')
 const data=sw.amounts({base:{balance:1n},quote:{balance:1n},native:1n,block:{time:now-60000}},false,'0.001',null,now)
 assert.equal(data.base,null)
 console.log('expired display snapshot',data.base,'native',data.native)
})()
