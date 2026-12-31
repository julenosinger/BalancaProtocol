'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {pacing}=require('./pacing.cjs')
test('serial fee stream and pinned public continuation leave one start free in every rolling second',()=>{
 for(const latency of [0,22,67,150,200,1001]){
  const times=[]
  let t=0
  for(let i=0;i<34;i++){
   t+=pacing(times,t)
   a.equal(pacing(times,t),0)
   times.push(t)
   a.ok(times.filter(x=>x>t-1000).length<=7)
   t+=latency
   if(i===26&&latency<=67)a.ok(times[26]<3500)
  }
 }
 a.throws(()=>pacing([0,100],90),/CLOCK/)
 a.throws(()=>pacing([2,1],3),/CLOCK/)
})

const {feeQueue}=require('./pacing.cjs')
const q=id=>({id,jsonrpc:'2.0',method:'eth_chainId',params:[]})
const reply=({id})=>({id,jsonrpc:'2.0',result:'r'+id})
test('02 full logical charge, ordered stages and frame headroom under fast and slow replies',async()=>{
 for(const latency of [0,22,67,80,120,160,200,240,1001]){
  let serial=0,t=0,id=0,active=0
  const times=[],original=[],batches=[],signal=new AbortController().signal
  const enqueue=feeQueue(async body=>{
   a.equal(++active,1)
   const rows=[].concat(body)
   a.equal(Array.isArray(body),rows.length>1)
   a.ok(rows.length>0&&rows.length<=3)
   batches.push(rows.length)
   if(times.length)a.ok(t-times.at(-1)>=75)
   for(const row of rows)times.push(t)
   a.ok(times.filter(x=>x>t-1000).length<=7)
   t+=latency
   await Promise.resolve()
   active--
   return Array.isArray(body)?rows.reverse().map(reply):reply(body)
  },()=>t,async ms=>{t+=ms})
  for(const size of [2,1,2,13,1,2,3,1,1,1]){
   const wave=Array.from({length:size},()=>q(++id))
   a.deepEqual(await Promise.all(wave.map(x=>enqueue(x,signal))),wave.map(x=>reply(x).result))
  }
  a.equal(id,27)
  a.equal(times.length,27)
  a.ok(batches.length<27&&batches.slice(-3).every(n=>n===1))
  a.ok(batches.at(-4)>=1&&batches.at(-4)<=3)
  for(let i=0;i<27;i++){
   serial+=pacing(original,serial)
   original.push(serial)
   serial+=latency
  }
  a.ok(t<=serial)
  if(latency===240)a.ok(t<4500&&serial>6400)
  for(let i=0;i<7;i++){
   t+=pacing(times.slice(-7),t)
   times.push(t)
   a.ok(times.filter(x=>x>t-1000).length<=7)
   t+=latency
  }
 }
 for(const n of [0,-1,1.5,4])a.throws(()=>pacing([],0,n),/CLOCK/)
})
test('02 rejects the entire envelope and queued work on partial, forged, throttled or cancelled RPCs',async()=>{
 for(const mode of ['missing','error','duplicate','wrong','version','null','deny','cancel']){
  const ctrl=new AbortController()
  let sent=0
  const lane=feeQueue(async body=>{
   sent++
   const r=body.map(reply)
   if(mode==='missing')r.pop()
   if(mode==='duplicate')r[2].id=r[0].id
   if(mode==='wrong')r[1].id=99
   if(mode==='version')r[0].jsonrpc='1'
   if(mode==='error')r[1].error={code:-32005}
   if(mode==='null')r[0].result=null
   if(mode==='deny')throw Error('RPC_THROTTLED')
   if(mode==='cancel')ctrl.abort()
   return r
  })
  const checks=await Promise.allSettled([1,2,3,4].map(id=>lane(q(id),ctrl.signal)))
  a.ok(checks.every(x=>x.status==='rejected'))
  await a.rejects(lane(q(5),ctrl.signal))
  a.equal(sent,1)
 }
})
test('02 schedule leaves pinned release, accounting and all terminal vetoes intact',()=>{
 const {source,scheduled02}=require('./readers-price.cjs')
 const original=source(),updated=scheduled02(original)
 a.equal(original.split('function rpc(')[0],updated.split('function rpc(')[0])
 const pending="nonce('pending')"
 a.equal(updated.split(pending).length,2)
 a.ok(updated.includes("token(c.tokens[0]),token(c.tokens[1]),"+pending+"]"))
 a.ok(updated.includes("const pending=observedPending\n  ok(await nonce('latest')===pending&&pending===balance.nonce)"))
 const check="ok(await nonce('latest')"
 a.equal(original.split(check)[1].split('const finalized=')[0],
  updated.split(check)[1].split('const [finalized,anchor]=')[0])
 const finality='ok(finalized.number>=last.block'
 a.ok(updated.includes(finality))
 a.equal(original.slice(original.indexOf(finality)),updated.slice(updated.indexOf(finality)))
 a.throws(()=>scheduled02(updated),/READER_SCHEDULE_DRIFT/)
})
