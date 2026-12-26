'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const ui=require('../../vault/intent239-ui.cjs')
const {history,summary}=require('../../vault/latency239.cjs')
test('no missing, negative or synthetic samples in percentiles',()=>{
 const stats=summary([{balances:null},{balances:-1},{balances:NaN},...Array.from({length:100},(_,i)=>({balances:i+1}))])
 assert.deepEqual(stats.balances,{n:100,p50:50,p95:95,p99:99,max:100,target:2000,over:0})
 assert.equal(stats.inclusion.n,0)
 assert.equal(stats.finality.p95,null)
 const h=history()
 h.record({approvalRequest:2001,signature:'never include',intentRequest:2000})
 assert.equal(h.read().approvalRequest.over,1)
 assert.equal(h.read().intentRequest.over,0)
 assert.equal(h.read().signature,undefined)
})
test('only reuse an exact latest canonical snapshot once for the same account and release',async()=>{
 const c={chain:99901},timestamp=Math.floor(Date.now()/1000),provider={},owner='owner'
 const state={timestamp,anchor:'a',block:21}
 const warm={owner,c,provider,buy:false,read:Promise.resolve(state)}
 const rpc={send:async()=>99901,getBlock:async()=>({number:21,timestamp,hash:'a'})}
 const ctx={owner,c,provider,providers:[rpc],warm}
 assert.equal(await ui.openingState(ctx,false),state)
 assert.equal(ctx.warm,null)
 // An incompatible warm record must fall back to full live checks.
 for(const patch of [{c:{chain:99801}},{provider:{}},{owner:'different'},{buy:true}]){
  await assert.rejects(ui.openingState({...ctx,warm:{...warm,...patch}},false))
 }
 await assert.rejects(ui.openingState({...ctx,warm,providers:[{...rpc,send:async()=>99801}]},false),/CHAIN/)
 await assert.rejects(ui.openingState({...ctx,warm,providers:[{...rpc,getBlock:async()=>({number:21,timestamp,hash:'b'})}]},false))
})
