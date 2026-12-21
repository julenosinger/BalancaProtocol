'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const B=require('../controlled/bridge.cjs'),C=require('../chain.cjs')
const {postRotation:p}=require('../config.cjs')
const {percentiles}=require('../rehearsal.cjs')
const {meter}=require('../observer.cjs')
const rpc=(q,args=[])=>B.permit('call','witness',p,q,args)
test('RPC capability rejects administrative, unscoped, other-role, write and wallet calls',()=>{
 const rotate=require('../evidence/rotation16.json').transaction
 for(const method of ['eth_sendRawTransaction','eth_sign','personal_sign','eth_sendTransaction','eth_requestAccounts']){
  assert(!rpc(method,['0x']))
 }
 assert(!rpc('eth_estimateGas',[rotate]))
 assert(!rpc('eth_call',[{...rotate,from:p.witness},'0x10']))
 assert(!rpc('eth_getTransactionCount',[p.reconciler,'pending']))
 assert(!rpc('eth_getBlockByNumber',['latest',true]))
 assert(!rpc('eth_call',[{to:p.mandate,data:rotate.data},'0x10']))
 assert(rpc('eth_call',[{to:p.mandate,data:C.h.encodeFunctionData('witness')},'0x10']))
})
test('a callback batches concurrent reads and withholds the entire response on upstream failure',async()=>{
 const calls=[],io={call:async m=>{calls.push(m);if(m==='eth_gasPrice')throw Error('provider-secret');return m}}
 const port={batch:(side,q)=>B.batch(io,'witness',p,side,q)},call=B.client(port,'call')
 assert.deepEqual(await Promise.all([call('eth_chainId'),call('eth_getBalance',[p.witness,'0x15'])]),['eth_chainId','eth_getBalance'])
 const x=await Promise.allSettled([call('eth_chainId'),call('eth_gasPrice')])
 assert(x.every(r=>r.status==='rejected'&&r.reason.message==='SOURCE_OR_VALIDATION_FAILED'))
 const rejected=await port.batch('call',[['eth_chainId',[]],['eth_sendRawTransaction',['ignored']]])
 assert.equal(rejected.error,'RPC_DENIED');assert.equal(calls.length,4)
})
test('read-only port accepts only a pinned observation and no extra transaction parameters',()=>{
 const data=C.h.encodeFunctionData('attestPosition',[[p.account,p.market,3,0,0,100,p.market]])
 const q={to:p.mandate,from:p.witness,data,value:'0x0'}
 assert(rpc('eth_estimateGas',[q]))
 for(const x of [{to:p.amm},{from:p.guardian},{value:'0x1'},{gas:1},{data:data+'00'}])assert(!rpc('eth_estimateGas',[{...q,...x}]))
})
test('prices are measured at the external block and divergence prevents use',async()=>{
 const time=Math.floor(Date.now()/1000)*1000
 const native={time,height:'0x10',hash:p.market}
 const read=mark=>({l1:async (m,[arg,tag])=>{
  if(m==='eth_getBlockByNumber')return {timestamp:'0x'+(time/1000).toString(16),number:arg,hash:p.market}
  assert.equal(tag,native.height)
  return '0x'+(arg.to.endsWith('806')?mark:10000).toString(16).padStart(64,'0')
 }})
 assert.equal((await B.quotes(read(10100),native,p)).mark,10100n)
 await assert.rejects(B.quotes(read(10101),native,p),/DIVERGENT_PRICE/)
 await assert.rejects(B.quotes(read(0),native,p),/INVALID_PRICE/)
})
test('time percentiles exclude failed or incomplete samples, and missing values remain unknown',()=>{
 const r=percentiles([{stage:'simulated',elapsedMs:1},{stage:'simulated',elapsedMs:10},{stage:'blocked',elapsedMs:30}])
 assert.deepEqual(r.elapsedMs,{count:2,p50:1,p95:10,p99:10});assert.equal(r.witnessMs.p99,null)
})
test('two private checks share a hard reservation without increasing the default allowance',()=>{
 for(const [pair,n]of [[false,24],[true,48]]){
  const m=meter(2400,pair)
  for(let i=0;i<n;i++)m.charge({method:'eth_chainId'})
  assert.throws(()=>m.charge({method:'eth_chainId'}),/CU_BUDGET/)
 }
})
