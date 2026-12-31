'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {batchDelay,feeQueue,pacing}=require('./pacing.cjs')

test('only coalesce the tail of a forced pause within the extra wait bound',()=>{
 const history=[0,0,140,280,280,420,420]
 a.equal(batchDelay(history,560,3),595)
 for(const n of [1,2])a.equal(batchDelay(history,560,n),455)
 for(const t of [800,1015,1300])a.equal(batchDelay(history,t,3),pacing(history,t))
 const slow=[0,0,181,360,360,540,540]
 a.equal(batchDelay(slow,620,3),395)
 a.throws(()=>batchDelay(history,400,3),/CLOCK/)
})

test('two independent queues preserve 54 debits and ordered replies with fewer envelopes',async()=>{
 async function stream(){
  let t=0,seq=0,posts=0,busy=false
  const stamps=[],signal=new AbortController().signal
  const run=feeQueue(async body=>{
   a.equal(busy,false)
   busy=true
   const rows=[].concat(body)
   a.ok(rows.length<=3)
   if(stamps.length)a.ok(t-stamps.at(-1)>=75)
   for(const row of rows)stamps.push(t)
   a.ok(stamps.filter(x=>t-x<1015).length<=7)
   posts++
   t+=140
   await Promise.resolve()
   busy=false
   const results=rows.map(({id})=>({id,result:id,jsonrpc:'2.0'}))
   return Array.isArray(body)?results.reverse():results[0]
  },()=>t,async ms=>{t+=ms})
  for(const n of [2,1,2,13,1,2,3,1,1,1]){
   const ids=Array.from({length:n},()=>++seq)
   a.deepEqual(await Promise.all(ids.map(id=>run({id},signal))),ids)
  }
  a.equal(stamps.length,27)
  a.equal(posts,15)
  a.ok(t<=3745)
 }
 await Promise.all([stream(),stream()])
})

test('cancellation during a forced gap stops the entire queue',async()=>{
 const stop=new AbortController()
 let t=0,sent=0
 const run=feeQueue(async body=>{
  const rows=[].concat(body)
  sent+=rows.length
  t+=140
  const replies=rows.map(({id})=>({id,jsonrpc:'2.0',result:id}))
  return rows.length===1?replies[0]:replies
 },()=>t,async ms=>{t+=ms;stop.abort(new Error('cancelled'))})
 const result=await Promise.allSettled(Array.from({length:13},(_,i)=>run({id:i+1},stop.signal)))
 a.equal(sent,7)
 a.ok(result.slice(7).every(x=>x.status==='rejected'&&x.reason.message==='cancelled'))
})
