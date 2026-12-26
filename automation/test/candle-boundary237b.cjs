'use strict'
// Scope limited to the public HYPE candle feed. No quote, grant, key or RPC write.
const assert=require('node:assert/strict')
const {candles}=require('../live.cjs')
const {requestProof}=require('../../vault/review235.cjs')
const {setTimeout:pause}=require('node:timers/promises')

async function stopOnInvalidSeries(){
 // Replay the exact pair of HTTP refusals observed on the Preview. Never
 // substitute a synthetic success. A fresh, separate request remains possible.
 const rejections=['witness','coordinator'],attempts=[],waits=[]
 const read=async(url,opts)=>{
  assert.equal(url,'/api/v5/quote')
  assert.equal(opts.body,'{}')
  assert(rejections.length>0)
  return Response.json({error:'STALE_CANDLES',role:rejections.shift(),stage:'assembly'},{status:409})
 }
 await assert.rejects(requestProof(false,'{}',new AbortController().signal,read,
  async ms=>waits.push(ms),i=>attempts.push(i),true),/coordinator.*assembly.*six closed market candles/)
 assert.deepEqual(attempts,[0,1])
 assert.equal(waits.length,1)
 assert(waits[0]>0&&waits[0]<=20000)
 console.log('bounded',JSON.stringify({attempts,waits}))
}

async function collect(start){
 await pause(Math.max(0,start-Date.now()))
 const at=Date.now(),startMinute=Math.floor(at/60000)*60000
 let count=0,usable=false,reason,end,code
 try{
  const current=await candles('mainnet',async (url,opts)=>{
   const p=JSON.parse(opts.body)
   assert.equal(p.type,'candleSnapshot')
   assert.equal(p.req.interval,'1m')
   assert.equal(p.req.coin,'HYPE')
   const r=await fetch(url,opts)
   code=r.status
   return r
  },at)
  count=current.count
  end=current.end
  assert.equal(end,startMinute)
  assert.equal(current.key,'mainnet')
  assert.equal(count,6)
  const now=Date.now()
  usable=now>=end&&now-end<60000
  if(!usable)reason='ROLLOVER'
 }catch(e){
  if(e instanceof assert.AssertionError)throw e
  reason=/^(NO_CANDLES|BAD_CANDLES)$/.test(e.message)?e.message:'SOURCE_UNAVAILABLE'
 }
 const result={network:'mainnet',at,offset:at-startMinute,elapsed:Date.now()-at,code,end,count,usable,reason}
 console.log('candle',JSON.stringify(result))
 return result
}
;(async()=>{
 await stopOnInvalidSeries()
 const boundary=Math.ceil((Date.now()+1300)/60000)*60000
 const sample=await Promise.all([-1000,100,1500,3500,6000,10000].map(ms=>collect(boundary+ms)))
 assert(sample.some(x=>x.usable),'No current six-candle sample during the observation')
 console.log('accepted',sample.filter(x=>x.usable).length,'of',sample.length)
})().catch(e=>{console.error(e.message);process.exitCode=1})
