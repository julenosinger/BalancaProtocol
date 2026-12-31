'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {enqueue}=require('./rpc-start.cjs')
const fail=()=>Error('THROTTLED')
test('a parked log holds no slot and cannot precede a header arriving during spacing',async()=>{
 const lane={waiting:[],active:0,until:0,next:185}
 const events=[],alarms=[]
 let now=0
 const send=(name,low)=>enqueue(lane,1,185,async()=>events.push([name,now]),low,fail,()=>now,
  (run,ms)=>alarms.push(()=>{now+=ms;run()}))
 const logs=send('logs',true),head=send('header',false)
 a.equal(lane.active,0)
 a.equal(alarms.length,1)
 alarms.shift()()
 await head
 a.deepEqual(events,[['header',185]])
 a.equal(alarms.length,1)
 lane.until=now+7500
 alarms.shift()()
 await a.rejects(logs,/THROTTLED/)
 a.equal(events.length,1)
 a.equal(lane.waiting.length,0)
})
test('logs cannot consume the last active slot or all pending capacity',async()=>{
 const lane={waiting:[],active:0,until:0,next:0}
 let finish
 const hold=new Promise(r=>{finish=r})
 const submit=low=>enqueue(lane,4,0,()=>low?hold:1,low,fail)
 const logs=Array.from({length:63},()=>submit(true))
 a.equal(lane.active,3)
 a.equal(lane.waiting.length,60)
 await a.rejects(submit(true),/THROTTLED/)
 a.equal(await submit(false),1)
 finish()
 await Promise.all(logs)
 a.equal(lane.active,0)
 a.equal(lane.logs,0)
})
test('a failed request closes queued work before the next network call',async()=>{
 const lane={waiting:[],active:0,until:0,next:0}
 let n=0
 const run=async()=>{n++;await Promise.resolve();lane.until=5000;throw fail()}
 const rows=await Promise.allSettled([true,false,true].map(low=>enqueue(lane,1,0,run,low,fail,()=>10)))
 a.equal(n,1)
 a.equal(rows.every(x=>x.status==='rejected'),true)
})
