'use strict'
const fs=require('node:fs'),{randomUUID}=require('node:crypto'),test=require('node:test'),a=require('node:assert/strict')
const {integrate}=require('../infra2312a/build-budget.cjs')
const {bind02}=require('../live2312a/read-entry.cjs')
const E=require('../../vault/node_modules/ethers')
const code=fs.readFileSync(require.resolve('../infra2312a/capacity.mjs'),'utf8')
const mod=import('../infra2312a/pipeline.mjs')
const load=()=>new Function(integrate(code).split('export default')[0].replaceAll('export ','')+';return decide')()
const state=()=>({q:[],busy:[],starts:[],until:0,errors:0})
const task=(units,rank=0,test=false)=>({op:'start',weight:1,id:randomUUID(),units,candle:units===21,rank,
 source:'HYPER_INFO'+(test?'_TEST':'')})
const limits={critical:472,unitsPerMinute:1200,starts:10,slots:2}
test('admission requires an exact source pin',()=>a.throws(()=>integrate(code+' '),/PIN/))
test('one meter, distinct lease owners and independent candle breakers',()=>{
 const d=load(),s=state()
 const call=(x,t)=>d(s,x,t,limits)
 for(let i=0;i<2;i++){
  const x=task(21,0,true),t=1000+i*2
  a.equal(call(x,t).admit,true)
  a.equal(call({...x,op:'release',source:'HYPER_INFO'},t).why,'SCOPE')
  a.equal(call({...x,op:'release',partial:true},t+1).closed,true)
 }
 a.equal(call(task(21,0,true),1006).why,'CANDLE_PAUSE')
 const peer={...task(21,0,true),lane:'reporter'}
 a.equal(call(peer,1006).admit,true)
 a.equal(call({...peer,op:'release'},1006).closed,true)
 const x=task(21)
 a.equal(call(x,1006).admit,true)
 a.equal(call({...x,op:'release',limited:true,wait:8000},1007).closed,true)
 a.equal(call(task(2,0,true),1008).wait,7999)
})
test('520 + 520 never exhausts reserve, FIFO across a cold JSON roundtrip',async()=>{
 const {deferred}=await mod,d=load()
 let s=state(),now=1000
 const call=x=>d(s,x,now,limits),jobs=[task(520,3),task(520,3,true),task(520,3)]
 for(const x of jobs)x.deadline=now+125000
 const use=x=>{a.equal(call(x).admit,true);a.equal(call({...x,op:'release'}).closed,true)}
 use(jobs[0])
 a.equal(call(jobs[1]).why,'RESERVED')
 a.equal(call(jobs[2]).why,'RESERVED')
 for(let i=0;i<22;i++){now+=200;use(task(21,0,i%2))}
 for(let i=0;i<6;i++){now+=200;use(task(20,1))}
 s=JSON.parse(JSON.stringify(s))
 now=61000
 a.equal(call(jobs[2]).why,'RESERVED')
 use(jobs[1])
 const result=await deferred(jobs[2],call,jobs[2].deadline,new AbortController().signal,()=>now,async ms=>{now+=ms})
 a.equal(result.admit,true)
 a.equal(s.deferred.length,0)
 a.equal(now,121000)
})
test('deadline and loss of a grant reply do not replay history',async()=>{
 const {deferred}=await mod,x=task(520,3),signal=new AbortController().signal
 let calls=0,clock=()=>1000
 await a.rejects(deferred(x,async()=>{calls++;throw Error('lost')},5000,signal,clock),/lost/)
 a.equal(calls,1)
 const sent=[]
 const send=async m=>{sent.push(m.op);return {why:'OPEN',wait:8000}}
 a.equal((await deferred(x,send,5000,signal,clock)).why,'EXPIRED')
 a.deepEqual(sent,['start','cancel'])
})
function harness(pipeline,{close=true,abort,role='witness',send}){
 const events=[],sent=[]
 const capacity={fetch:async(u,o)=>{
  const r=JSON.parse(o.body);sent.push(r)
  if(r.op==='start'){abort?.abort();return Response.json({admit:true})}
  return Response.json({closed:close})
 }}
 const reader=pipeline({network:'testnet',role,emit:x=>events.push(x),capacity,send})
 const run=(body,signal)=>reader.read('https://api.hyperliquid-testnet.xyz/info',{method:'POST',body:JSON.stringify(body),signal})
 return {events,sent,run}
}
test('late ID 10 style abort releases the original lease without any dispatch',async()=>{
 const {pipeline}=await mod,abort=new AbortController()
 let sent=0
 const h=harness(pipeline,{abort,role:'reconciler',send:async()=>{sent++}})
 await a.rejects(h.run({type:'l2Book',coin:'HYPE'},abort.signal))
 a.equal(sent,0)
 a.equal(h.sent.length,2);a.equal(h.sent[0].id,h.sent[1].id)
 a.equal(h.sent[1].inconclusive,true)
 a.equal(h.sent[1].op,'release')
})
test('no accepted payload on malformed or absent release acknowledgement',async()=>{
 const {pipeline}=await mod
 const h=harness(pipeline,{close:false,send:async()=>Response.json({})})
 await a.rejects(h.run({type:'l2Book',coin:'HYPE'}),/LEASE_UNCONFIRMED/)
 a.equal(h.sent.length,2)
})
test('Testnet uses the second authorized attempt, only validated rows from the same interval',async()=>{
 const {pipeline}=await mod
 const end=Math.floor(Date.now()/60000)*60000
 const rows=Array.from({length:6},(_,i)=>({t:end+(i-6)*60000,T:end+(i-5)*60000-1,
  s:'HYPE',i:'1m',o:'30',h:'32',l:'29',c:'31',n:2,v:'1.0'}))
 const b={type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}}
 for(const variant of ['partial','conflict','empty','bad','hint']){
  const widths=[]
  const h=harness(pipeline,{send:async(u,o)=>{
   widths.push((end-JSON.parse(o.body).req.startTime)/60000)
   if(widths.length===1)return Response.json(rows.slice(0,4))
   const last=structuredClone(rows.slice(3))
   if(variant==='conflict')last[0].c='30'
   if(variant==='bad')last[1].v='0'
   if(variant==='hint')return Response.json(last,{headers:{'retry-after':'4'}})
   return Response.json(variant==='empty'?[]:last)
  }})
  await a.rejects(h.run(b),/INCOMPLETE_CANDLES/)
  if(variant==='partial')a.deepEqual(await (await h.run(b)).json(),rows)
  else if(variant==='hint')a.equal((await h.run(b)).status,503)
  else await a.rejects(h.run(b),/CONFLICTING_CANDLES|BAD_CANDLES|INCOMPLETE_CANDLES/)
  a.deepEqual(widths,[6,15])
  a.deepEqual(h.sent.filter(x=>x.op==='start').map(x=>[x.units,x.rank]),[[21,0],[21,0]])
 }
})
test('02 rejects changed ledger, signed requests and busy callers, no provider replay',async()=>{
 const {records}=require('./read02.cjs').reference()
 const pin=E.sha256(E.toUtf8Bytes(JSON.stringify(records)))
 const url='https://private.invalid/intent/fees'
 const request=()=>new Request(url,{credentials:'omit'})
 let release,n=0
 const read=async()=>{n++;await barrier;throw Error('offline')}
 const barrier=new Promise(r=>{release=r})
 a.throws(()=>bind02(records.slice(1),pin,read),/PROJECTION/)
 const run=bind02(records,pin,read)
 a.equal((await run(new Request(url,{headers:{authorization:'forbidden'}}))).status,403)
 a.equal(n,0)
 const work=run(request())
 a.equal((await run(request())).status,409)
 release()
 a.equal((await work).status,409)
 a.equal(n,2)
})

test('dual rollover 688 plus 130: only documented history can fit',()=>{
 const d=load(),s=state(),both={...limits,critical:688}
 let now=1000
 function use(x){
  now+=150
  a.equal(d(s,x,now,both).admit,true)
  a.equal(d(s,{...x,op:'release'},now,both).closed,true)
 }
 const big=task(520,3)
 a.equal(d(s,{...big,deadline:120000},now,both).why,'NO_HEADROOM')
 a.equal(s.deferred.length,0)
 use(task(120,3))
 for(let i=0;i<8;i++)for(const u of [20,2,2,20,21,21])use(task(u,0,i%2))
 for(const u of [20,20,20,20,20,20,2,2,2,2,2])use(task(u,1))
 a.equal(s.charges.reduce((n,r)=>n+r.units,0),938)
})
test('a documented page of fills is distinct from less certain ledger history',async()=>{
 const {pipeline}=await mod
 for(const type of ['userFillsByTime','userNonFundingLedgerUpdates','userFunding']){
  const h=harness(pipeline,{role:'public',send:async()=>Response.json([])})
  a.equal((await h.run({type})).status,200)
  a.equal(h.sent[0].rank,3)
  a.equal(h.sent[0].units,type==='userFillsByTime'?120:520)
 }
})
