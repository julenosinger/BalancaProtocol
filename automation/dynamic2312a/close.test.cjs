'use strict'
// Fault injection only. No candidate may rely on an observation if release
// could not be confirmed, even if the first price page threw internally.
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs')
const {integrate}=require('../infra2312a/build-budget.cjs')
const src=fs.readFileSync(require.resolve('../infra2312a/capacity.mjs'),'utf8')
const mod=import('../infra2312a/pipeline.mjs')
const end=1770000000000
const rows=Array.from({length:6},(_,i)=>({t:end+(i-6)*60000,T:end+(i-5)*60000-1,
 s:'HYPE',i:'1m',o:'30',h:'32',l:'29',c:'31',n:2,v:'1.0'}))
const body=JSON.stringify({type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}})
const call=r=>r.read('https://api.hyperliquid-testnet.xyz/info',{method:'POST',body})
for(const size of [3,6])test('lost ACK quarantines the whole candle window including '+size+' initial rows',async t=>{
 const {pipeline}=await mod
 t.mock.method(Date,'now',()=>end+3000)
 const events=[],meter=[]
 let sent=0
 const reader=pipeline({network:'testnet',role:'witness',emit:e=>events.push(e),capacity:{fetch:async(_,opt)=>{
  const x=JSON.parse(opt.body)
  meter.push(x)
  if(x.op==='start')return Response.json({admit:true})
  return Response.json({closed:meter.length>2})
 }},send:async()=>Response.json(++sent===1?rows.slice(0,size):rows.slice(3))})
 await a.rejects(call(reader),/LEASE_UNCONFIRMED/)
 await a.rejects(call(reader),/LEASE_UNCONFIRMED/)
 a.equal(sent,1);a.equal(meter.length,2)
 a.equal(meter[0].id,meter[1].id)
 a.equal(events.filter(e=>e.reason==='LEASE_EXPIRY').length,1)
})
test('a pending release cannot feed a concurrent recovery in the same reader',async t=>{
 const {pipeline}=await mod
 t.mock.method(Date,'now',()=>end+3000)
 const ack=Promise.withResolvers(),release=Promise.withResolvers()
 let sent=0
 const reader=pipeline({network:'testnet',role:'witness',capacity:{fetch:async(_,opt)=>{
  if(JSON.parse(opt.body).op==='start')return Response.json({admit:true})
  release.resolve()
  await ack.promise
  return Response.json({closed:true})
 }},send:async()=>Response.json(++sent===1?rows.slice(0,3):rows.slice(3))})
 const result=a.rejects(call(reader),/INCOMPLETE_CANDLES/)
 await release.promise
 try{await a.rejects(call(reader),/CANDLE_IN_PROGRESS/)}finally{ack.resolve()}
 await result
 a.deepEqual(await (await call(reader)).json(),rows)
 a.equal(sent,2)
})
test('Testnet witness owns the HyperEVM lease before I/O and closes on abort',async()=>{
 const {pipeline}=await mod
 const decide=new Function(integrate(src).split('export default')[0].replaceAll('export ','')+';return decide')()
 const s={busy:[],q:[],starts:[],until:0,errors:0}
 const limits={slots:2,starts:8,unitsPerMinute:100}
 const abort=new AbortController(),calls=[]
 let sent=0
 const capacity={fetch:async(_,opt)=>{
  const x=JSON.parse(opt.body)
  calls.push(x)
  if(x.op==='release'){
   a.equal(decide(s,{...x,lane:'reconciler'},1010,limits).why,'SCOPE')
   a.equal(decide(s,{...x,source:'HYPER_EVM'},1010,limits).why,'SCOPE')
  }
  const y=decide(s,x,x.op==='start'?1000:1020,limits)
  if(x.op==='start'&&y.admit)abort.abort()
  return Response.json(y)
 }}
 const reader=pipeline({network:'testnet',role:'witness',capacity,send:async()=>{sent++}})
 await a.rejects(reader.read('https://rpc.hyperliquid-testnet.xyz/evm',{method:'POST',signal:abort.signal,
  body:JSON.stringify({id:1,jsonrpc:'2.0',method:'eth_chainId',params:[]})}),e=>e.name==='AbortError')
 a.equal(sent,0);a.equal(calls.length,2)
 a.ok(calls.every(x=>x.lane==='witness'&&x.source==='HYPER_EVM_TEST'))
 a.equal(calls[0].id,calls[1].id)
 a.equal(calls[1].inconclusive,true)
 a.equal(s.busy.length,0)
 a.equal(s.charges.length,1)
})
