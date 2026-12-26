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
test('operational report keeps failed and missing measurements distinct, omits all packet data',()=>{
 const {DatabaseSync}=require('node:sqlite')
 const {report}=require('./metrics.cjs')
 const db=new DatabaseSync(':memory:'),now=Date.now()
 try{
  const p=require('./plan-99901.json')
  db.exec('CREATE TABLE queue(id TEXT,stage TEXT,network TEXT,tries INTEGER);CREATE TABLE timings239(id TEXT,received INTEGER,started INTEGER,proofStart INTEGER,proofEnd INTEGER,sent INTEGER,ack INTEGER,included INTEGER,final INTEGER)')
  assert.equal(report(db,now).ms.finality.p99,null)
  for(const [id,stage,chain] of [['private1','FINALIZED',99901],['private2','REFUSED',99901],['private3','FINALIZED',99801]]){
   db.prepare('INSERT INTO queue VALUES(?,?,?,?)').run(id,stage,chain+'/'+p.address+'/gas',1)
   db.prepare('INSERT INTO timings239 VALUES(?,?,?,?,?,?,?,?,?)').run(id,now-10000,now-9900,now-9500,now-4500,now-4300,null,now-3200,now)
  }
  const data=report(db,now)
  assert.equal(data.admissions,2)
  assert.equal(data.finalized,1)
  assert.equal(data.ms.dispatch.p50,200)
  assert.equal(data.ms.rpcAcceptance.n,0)
  assert.equal(data.ms.inclusion.p95,1100)
  assert.equal(data.ms.finality.p99,3200)
  assert.equal(data.ms.admissionToFinality.p95,10000)
  assert(!JSON.stringify(data).includes('private'))
 }finally{db.close()}
})
