'use strict'
// Test the grant boundary for each distinct owner without shipping any modules.
const test=require('node:test'),a=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const fs=require('node:fs')
const {audit,build}=require('./trace-review.cjs')
const dir=build()
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const {meter}=require(dir+'/meter.cjs')
const {transport}=require(dir+'/reservation.cjs')
const {approved}=require(dir+'/exercise.cjs')
test('reviewed pin still absent, no schema credit',()=>a.equal(approved('0'.repeat(64)),false))
test('10 delivery unknown remains a failure; other roles cannot close or claim it',()=>{
 const trace=audit(14),id=randomUUID(),stat=Array.from({length:14},()=>({closed:1,denied:0}))
 for(const code of ['ENTER','SEND','GRANTED','HANDOFF','BUILT'])trace.mark(9,id,code)
 a.throws(()=>trace.mark(8,id,'PHYSICAL'))
 a.throws(()=>trace.mark(9,id,'RELEASE'))
 trace.mark(9,id,'ABORT')
 trace.returned(9)
 const [row]=trace.report()
 a.equal(row.state,'DELIVERY_UNKNOWN')
 a.equal(row.case,10)
 a.ok(!JSON.stringify(row).includes(id))
 a.deepEqual(row.steps.map(x=>x[0]),['ENTER','SEND','GRANTED','HANDOFF','BUILT','ABORT','RETURN'])
 a.throws(()=>trace.finish(stat))
})
test('10 unique physical event, actual original meter, strictly closed once',async()=>{
 const id=randomUUID()
 const x={op:'start',id,source:'HYPER_INFO_TEST',rank:0,units:2,weight:1,candle:false}
 // The real index is nine. Require zero-based 9 in both the ledger and meter.
 const t=audit(14),m=meter(9,new Set(),t)
 const transportCalls=[]
 const gate=transport({call:async q=>{
   t.sent(q)
   transportCalls.push(q.op)
   const result=q.op==='start'?{admit:true}:{closed:true}
   t.received(q,result)
   return result
 }})
 t.mark(9,id,'ENTER')
 const opened=await gate.dispatch(m,x,{ended:()=>false})
 a.equal(opened.admit,true)
 t.mark(9,id,'HANDOFF')
 t.mark(9,id,'BUILT')
 await m.physical('https://api.hyperliquid-testnet.xyz/info',{type:'l2Book',coin:'HYPE'},async()=>null)
 await gate.dispatch(m,{op:'release',source:x.source,id,inconclusive:true},{ended:()=>false})
 t.returned(9)
 a.equal(m.finish().closed,1)
 a.equal(gate.finish().HANDOFF,1)
 a.deepEqual(transportCalls,['start','release'])
 a.deepEqual(t.report()[0].steps.map(x=>x[0]),['ENTER','SEND','GRANTED','HANDOFF','BUILT','PHYSICAL','FINISHED','RELEASE','CLOSED'])
 a.throws(()=>t.mark(9,id,'CLOSED'))
})
test('14 complete chains required, no single ACK can cover missing handlers',()=>{
 const trace=audit(14),rows=Array.from({length:14},()=>({closed:1,denied:0}))
 for(let i=0;i<14;i++){
   a.throws(()=>trace.finish(rows))
   const id=randomUUID()
   for(const c of ['ENTER','SEND','GRANTED','HANDOFF','BUILT','PHYSICAL','FINISHED','RELEASE','CLOSED'])trace.mark(i,id,c)
   trace.returned(i)
 }
 trace.finish(rows)
 rows[9].closed=2
 a.throws(()=>trace.finish(rows))
})
test('10 pre-handoff cancellation can close but cannot produce credit',()=>{
 const x={id:randomUUID(),op:'start'},t=audit(1)
 t.mark(0,x.id,'ENTER')
 t.sent(x);t.received(x,{admit:true})
 t.mark(0,x.id,'ABORT')
 x.op='release'
 t.sent(x);t.received(x,{closed:true})
 a.equal(t.report()[0].state,'ABANDONED')
 a.throws(()=>t.finish([{closed:1,denied:0}]))
})

test('Early return remains visible and invalid even when a later ACK arrives',()=>{
 const t=audit(1),id=randomUUID()
 for(const c of ['ENTER','SEND','GRANTED','HANDOFF','BUILT','PHYSICAL','FINISHED','RELEASE','RETURN','CLOSED'])t.mark(0,id,c)
 a.throws(()=>t.finish([{closed:1,denied:0}]))
 a.ok(t.report()[0].steps.some(([s])=>s==='RETURN'))
 a.match(fs.readFileSync(dir+'/exercise.cjs','utf8'),/row\.steps\.some/)
})
