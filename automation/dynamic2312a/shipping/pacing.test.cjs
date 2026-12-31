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
