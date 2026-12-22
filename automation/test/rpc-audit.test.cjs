'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {alchemy,probe,audit}=require('../audit/rpc.cjs')
const key='synthetic-test-only'
const failed=status=>Object.assign(Error('blocked'),{status})
const signal=()=>AbortSignal.timeout(3000)
test('no URL, empty credential or wallet-shaped material accepted',()=>{
 for(const value of ['', 'https://example.invalid', '0x'+'a'.repeat(64),'b'.repeat(64),'a/b','x?token'])assert.throws(()=>alchemy(value,signal()))
})
test('authenticated client targets fixed origin, disallows redirects and writes',async()=>{
 let n=0
 const call=alchemy(key,signal(),async (url,options)=>{
  n++
  assert.equal(url,'https://elysium-testnet.g.alchemy.com/v2/'+key)
  assert.equal(options.redirect,'manual')
  const q=JSON.parse(options.body)
  return Response.json({jsonrpc:'2.0',id:q.id,result:'0x185d9'})
 })
 assert.equal(await call('eth_chainId'),'0x185d9')
 await assert.rejects(call('eth_sendRawTransaction'))
 await assert.rejects(call('eth_getLogs'))
 assert.equal(n,1)
})
test('HTTP auth failure and redirect do not expose credentials or retry',async()=>{
 for(const status of [401,403,302]){
  let n=0
  const call=alchemy(key,signal(),async url=>{n++;return new Response(url,{status})})
  await assert.rejects(call('eth_chainId'),e=>e.status===status&&!e.message.includes(key))
  assert.equal(n,1)
 }
})
test('wrong chain prevents admission even with a healthy second RPC',async()=>{
 const endpoint=id=>async method=>method==='eth_chainId'?id:{}
 await assert.rejects(audit(endpoint('0x3e6'),endpoint('0x185d9')),/WRONG_CHAIN/)
})
test('no switch before comparison succeeds or on an integrity error or quota',async()=>{
 for(const status of [401,403,429,-32017,undefined]){
  let calls=0
  await assert.rejects(probe('A','B',async()=>true,async p=>{calls++;assert.equal(p,'A');throw failed(status)}),/blocked/)
  assert.equal(calls,1)
 }
 await assert.rejects(probe('A','B',async()=>{throw failed(503)},async()=>assert.fail()),/blocked/)
})
test('after admission a transport outage starts one new independent snapshot',async()=>{
 for(const status of [408,502,503,504]){
  const calls=[]
  const r=await probe('A','B',async()=>true,async p=>{calls.push(p);if(p==='A')throw failed(status);return {writes:0}})
  assert.deepEqual(calls,['A','B'])
  assert.equal(r.source,'Elysium public')
  assert.equal(r.snapshot.writes,0)
 }
})
test('common block and finalized anchor must match, stale heads stay blocked',async t=>{
 const C=require('../chain.cjs')
 const stamp='0x'+Math.floor(Date.now()/1000).toString(16)
 const block=(n,h='a')=>({number:n,timestamp:stamp,hash:'0x'+h.repeat(64)})
 const source=(latest,final,alter={})=>async(method,[tag]=[])=>{
  if(method==='eth_chainId')return '0x185d9'
  return alter[tag]||block(tag==='latest'?latest:tag==='finalized'?final:tag)
 }
 const a=source('0x20','0x10'),b=source('0x21','0x11')
 t.mock.method(C,'monitorAt',async(call,block)=>({block,paused:true}))
 const valid=await audit(a,b)
 assert.equal(valid.block.number,'0x20')
 assert.equal(valid.commonFinalized,'0x10')
 for(const tag of ['0x20','0x10']){
  await assert.rejects(audit(a,source('0x21','0x11',{[tag]:block(tag,'b')})),/REORG/)
 }
 await assert.rejects(audit(a,source('0x21','0x11',{latest:{...block('0x21'),timestamp:'0x1'}})),/STALE_BLOCK/)
})
test('two failures return no usable snapshot',async()=>{
 let count=0
 await assert.rejects(probe('A','B',async()=>true,async()=>{count++;throw failed(504)}))
 assert.equal(count,2)
})
