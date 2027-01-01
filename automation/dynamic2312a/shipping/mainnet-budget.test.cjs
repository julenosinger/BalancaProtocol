'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {matrix,attach,permit}=require('./mainnet-budget.cjs')
test('preserve sealed identity and use the real reader router in the 99901 subset',async()=>{
 const rows=matrix(),env={},issued=[]
 for(const v of rows)env[v.binding]={[v.proof?'observe':'inspect']:async()=>{issued.push(v.id);return {error:'BUSY'}}}
 const items=require('./readers.cjs').layout()
 const app=attach(items,env)
 a.throws(()=>attach(items.slice(1),env),/MAINNET_SCOPE/)
 a.throws(()=>attach([...items,items[0]],env),/MAINNET_SCOPE/)
 const [first,joined]=await Promise.all([app.reviewCost(),app.read(2),app.market(),app.state(),app.read(5)])
 a.deepEqual(first,joined)
 a.notEqual(first,joined)
 a.deepEqual(issued,[2,1,3,5])
 await app.reviewCost()
 a.deepEqual(issued,[2,1,3,5,2])
 for(const id of [4,6,8,10,12,14])a.throws(()=>app.read(id),/MAINNET_SCOPE/)
 a.deepEqual(rows.filter(x=>x.rank===0).map(x=>x.id),[2,7,9,11,13])
 a.deepEqual(rows.filter(x=>x.proof).map(x=>x.id),[7,9,11,13])
 a.deepEqual(rows.filter(x=>x.archive).map(x=>x.id),[1,5])
 a.ok(rows.every(x=>x.certified===false))
 console.log('MAINNET_READERS eligible=8 r0_proofs=4 executor=02 archive=01,05 certified=0')
})
test('keep unsplittable historical work out of critical classes',async()=>{
 const t={op:'start',id:'00000000-0000-0000-0000-000000000001',source:'HYPER_INFO',rank:3,weight:1,units:120,candle:false}
 for(const i of [1,5])a.equal((await permit(i,t)).rank,3)
 for(const i of [2,3,4,6,7,8,9,10,11,12,13,14])await a.rejects(permit(i,t))
 for(const rank of [0,1,2])await a.rejects(permit(1,{...t,rank}))
})
