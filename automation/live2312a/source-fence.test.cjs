'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const {inputFence2312a}=require('./source-fence.cjs')
const input=(type,source='info')=>({method:'POST',redirect:'manual',signal:new AbortController().signal,
 body:JSON.stringify(source==='info'?{type,user:'PRIVATE'}:{method:type,params:['PRIVATE']})})
function mock(send){
 const events=[]
 let now=1000
 return {events,advance:n=>{now+=n},read:inputFence2312a(send,async ms=>{now+=ms},()=>now,x=>events.push(x))}
}
test('same-source backoff persists across reads, not across sources, no body or URL in diagnostics',async()=>{
 let calls=0
 const m=mock(async()=>++calls===1?new Response(null,{status:429,headers:{'Retry-After':'7'}}):Response.json({result:'PRIVATE'}))
 a.equal((await m.read('info','PRIVATE',input('openOrders'))).status,429)
 await a.rejects(m.read('info','PRIVATE',input('clearinghouseState')),e=>e.status===429&&e.retryMs===7000)
 a.equal(calls,1)
 a.equal((await (await m.read('l1','PRIVATE',input('eth_call','l1'))).json()).result,'PRIVATE')
 m.advance(7000)
 a.equal((await m.read('info','PRIVATE',input('metaAndAssetCtxs'))).status,200)
 a.equal(calls,3)
 a.deepEqual(m.events.map(e=>e.state),['HTTP','LOCAL_COOLDOWN'])
 a.equal(m.events[0].http,429)
 a.equal(m.events[1].sent,false)
 a(!JSON.stringify(m.events).includes('PRIVATE'))
})
test('rate limit and non-throttle RPC failures are distinguished before normalisation',async()=>{
 for(const code of [-32017,-32005,-32002,-32016,-32602]){
  const error={code,message:'PRIVATE'}
  const m=mock(async()=>Response.json([{id:1,error}]))
  a.deepEqual(await (await m.read('l1','PRIVATE',input('eth_call','l1'))).json(),[{id:1,error}])
  a.equal(m.events[0].code,code)
  a.equal(m.events[0].state,[-32017,-32005].includes(code)?'RPC_LIMIT':'RPC_ERROR')
  a(!JSON.stringify(m.events).includes('PRIVATE'))
 }
})
test('bounded reader limits even stalled response bodies and never transmits',async()=>{
 let release
 const m=mock(async()=>new Response(new ReadableStream({start(ctrl){release=()=>ctrl.close()}})))
 const first=m.read('info','url',input('l2Book'))
 await a.rejects(m.read('info','url',input('candleSnapshot')),/TIMEOUT/)
 a.equal(m.events[0].state,'QUEUE_TIMEOUT')
 release();await first
 await a.rejects(m.read('l1','url',input('eth_sendRawTransaction','l1')),/READ_ONLY/)
 await a.rejects(m.read('info','url',input('order')),/READ_ONLY/)
})
test('date-valued Retry-After, cancellation and malformed responses are fail closed',async()=>{
 const m=mock(async()=>new Response(null,{status:503,headers:{'Retry-After':new Date(10000).toUTCString()}}))
 await m.read('info','url',input('metaAndAssetCtxs'))
 a.equal(m.events[0].waitMs,9000)
 const opts=input('openOrders');opts.signal=AbortSignal.abort()
 await a.rejects(m.read('info','url',opts),/TIMEOUT/)
 a.equal(m.events[1].sent,false)
 const x=mock(async()=>new Response('invalid'))
 await a.rejects(x.read('l1','url',input('eth_chainId','l1')))
 a.equal(x.events[0].state,'INVALID_RESPONSE')
})
