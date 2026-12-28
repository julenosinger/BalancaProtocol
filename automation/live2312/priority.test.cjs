'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {create}=require('../../vault/priority2312.cjs')
test('display poll yields only in the submitting tab and can never extend itself',()=>{
 let now=0
 const p=create(()=>now),other=create(()=>now)
 p.start('one')
 a.equal(p.delay(99901),6500)
 a.equal(p.delay(99801),0);a.equal(other.delay(99901),0)
 now+=250
 for(const stage of ['QUEUED','PREPARING'])p.observe({id:'one',stage})
 p.observe({id:'different',stage:'INCLUDED'})
 a.equal(p.delay(99901),6250)
 now+=6300
 a.equal(p.delay(99901),0)
})
test('no additional delivery or gas reads after a refusal and no stale suppression after inclusion',()=>{
 let now=10
 const p=create(()=>now)
 p.start('A')
 p.observe({id:'A',stage:'REFUSED',reason:'RPC_THROTTLED'})
 a.equal(p.delay(99901),3000)
 now+=1000
 p.observe({id:'A',stage:'REFUSED',reason:'RPC_THROTTLED'})
 a.equal(p.delay(99901),2000)
 p.start('B')
 p.observe({id:'B',stage:'PENDING',hash:'mining'})
 a.equal(p.delay(99901),0)
})
