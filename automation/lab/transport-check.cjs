'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {meter}=require('../dynamic2312a/audit/meter.cjs')
const {independent}=require('./archive-oracle.cjs')
const {transport,handoff}=require('./reservation.cjs')
const {setImmediate:next}=require('node:timers/promises')
const base=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const archive=require('../../reports/prommx-2312a/ACTIVATION.json').published
test('independent historical fee projection before invoking the implementation',()=>{
 const {units,stress,cases}=independent(base,archive)
 const {records,ledger}=require('./fee-history.cjs').history()
 const {table}=require('../live2312a/policy.cjs')
 for(const [price,fees,gas] of cases){
  const rows=table(ledger,records,price)
  a.equal(rows.map(r=>r.fee).join('/'),fees)
  a.equal(rows.map(r=>r.expected).join('/'),gas)
  a.deepEqual(rows.map(r=>r.units),units)
  a.deepEqual(rows.map(r=>r.stress),stress)
 }
 a.equal(cases.length,3)
})
for(const [kind,edit] of Object.entries({
 order:s=>s.records.reverse(),missing:s=>s.records.pop(),duplicate:s=>s.records[9].hash=s.records[0].hash,
 anchor:s=>s.number++,paid:s=>s.records[1].cost='1',balance:s=>s.balance.native='1',
 holdout:(_,r)=>{const f=r.windows[0].feePairsByFrequency,k=Object.keys(f)[0];f[k+'1']=f[k];delete f[k]},
 projection:(_,r)=>{r.probe=r.probe.map(w=>w.map(x=>String(x).replace('341853500000000/','341853500000001/')))},
 fee:(_,r)=>{r.probe=r.probe.map(w=>w.map(x=>String(x).replace('/40596 ','/40597 ')))}
}))test('oracle rejects '+kind,()=>{
 const s=structuredClone(base),r=structuredClone(archive)
 edit(s,r);a.throws(()=>independent(s,r),/VECTOR_MISMATCH/)
})
const make=(rank=3,source='HYPER_INFO')=>({id:randomUUID(),op:'start',source,rank,candle:false,weight:1,units:2})
const end=x=>({id:x.id,op:'release',source:x.source,inconclusive:true})
const options={ended:()=>false}
test('one background Info lane for both networks, 14 simultaneous entrants and direct priority',async()=>{
 const ids=new Set(),counts=[],starts=[]
 let inUse=0
 const gate=transport({call:async x=>{
    if(x.op==='start'){
      starts.push(x.rank)
      if(x.rank===3)counts.push(++inUse)
      return {admit:true}
    }
    if(x.id!==critical.id)inUse--
    return {closed:true}
 }})
 const critical=make(0),p=meter(6,ids)
 async function flow(m,x){
  a.equal((await gate.dispatch(m,x,options)).admit,true)
  await next()
  await m.physical(x.source.endsWith('_TEST')?'https://api.hyperliquid-testnet.xyz/info':'https://api.hyperliquid.xyz/info',
    {type:'l2Book',coin:'HYPE'},()=>null)
  a.equal((await gate.dispatch(m,end(x),options)).closed,true)
  a.equal(m.finish().closed,1)
 }
 const background=Array.from({length:14},(_,i)=>flow(meter(i%2?3:0,ids),make(3,i%2?'HYPER_INFO_TEST':'HYPER_INFO')))
 await next()
 await Promise.all([flow(p,critical),...background])
 a.ok(starts.indexOf(0)<3)
 a.deepEqual(counts,Array(14).fill(1));a.equal(inUse,0)
 a.deepEqual(gate.finish(),{QUEUED:13,HANDOFF:15})
})
test('a cancelled waiter never starts, queue length bounded, no cross-handler release',async()=>{
 const ids=new Set(),m=meter(0,ids),x=make(),ac=new AbortController()
 let calls=0
 const gate=transport({limit:1,call:async q=>{calls++;return q.op==='start'?{admit:true}:{closed:true}}})
 await gate.dispatch(m,x,options)
 const w=gate.dispatch(meter(0,ids),make(),{...options,signal:ac.signal})
 await a.rejects(gate.dispatch(meter(0,ids),make(),options),/LOCAL_FULL/)
 await a.rejects(gate.dispatch(meter(0,ids),end(x),options),/RELEASE/)
 ac.abort()
 await a.rejects(w,/LOCAL_DEADLINE/)
 a.equal(calls,1);a.throws(()=>gate.finish())
 await m.physical('https://api.hyperliquid.xyz/info',{type:'l2Book'},()=>null)
 await gate.dispatch(m,end(x),options)
 a.equal(calls,2);a.equal(gate.finish().LOCAL_FULL,1)
})
test('elapsed budget includes request parsing and queuing',async()=>{
 const start=make()
 let n=0
 const r=await handoff({...options,start,clock:()=>2400,arrival:0,call:async()=>n++})
 a.equal(r.state,'BEFORE_START');a.equal(n,0)
})
test('losing the reply after handoff cannot create a read or fake release',async()=>{
 const m=meter(0,new Set()),x=make()
 const gate=transport({call:async()=>({admit:true})})
 await gate.dispatch(m,x,options)
 await a.rejects(gate.dispatch(m,end(x),options),/RELEASE/)
 a.throws(()=>m.finish(),/INCOMPLETE/);a.throws(()=>gate.finish(),/LEASE_INPUT/)
})
