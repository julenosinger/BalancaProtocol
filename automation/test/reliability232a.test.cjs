'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {id,toQuantity}=require('../v5/hash23.mjs')
const {budget,walletReads,fault}=require('../v5/batch23.cjs')
const {explain}=require('../v5/diagnostics232a.cjs')
const {verifyHistory,invalidate,review}=require('../v5/treasury23.cjs')
const p=require('../v5/manifest23.json'),h=id('first deployment')
const read=['eth_getCode',[p.amm,'0x78']],skip=async()=>{}
function fixture(){
 const now=1700000000000
 const b=i=>({number:toQuantity(i),timestamp:toQuantity(now/1000-200+i),hash:id(String(i)),transactions:i===100?[h]:[]})
 const entry=b(100),common={blockNumber:entry.number,blockHash:entry.hash}
 const tx={...common,from:p.roles.treasury,hash:h,nonce:17,chainId:p.chain,to:null,input:p.actions[0].data,value:'0x0'}
 const receipt={...common,status:'0x1',transactionHash:h,transactionIndex:'0x0',gasUsed:'0x7a',effectiveGasPrice:'0x1',
  contractAddress:p.amm,logs:[{...p.actions[0].logs[0],...common,address:p.amm,transactionHash:h}]}
 const views=[0,1].map(()=>({calls:[],finalized:125,safe:135,clock:now,receipt:structuredClone(receipt)}))
 let t=now
 const rpc=views.map(v=>async (q,stage)=>{
  v.calls.push([stage,...q.map(x=>x[0])])
  if(v.slow)t+=v.slow
  return q.map(([method,[tag,at]])=>{
   if(method==='eth_chainId')return toQuantity(v.chain??p.chain)
   if(method==='eth_getTransactionReceipt')return v.receipt
   if(method==='eth_getTransactionByHash')return tx
   if(method==='eth_getTransactionCount')return at==='pending'?v.pending||'0x12':'0x12'
   if(method==='eth_getBlockByNumber'){
    if(tag==='latest')return {...b(200),timestamp:toQuantity(Math.floor(t/1000)-(stage==='Live block'?v.age||0:0))}
    if(v.unsupported?.includes(tag))throw fault('Wallet RPC',[method,[tag,false]],stage,{code:4200},200,1)
    if(tag==='safe'||tag==='finalized')return v[tag]?b(v[tag]):null
    if(+tag===v.replaced)return {...b(+tag),hash:id('reorg')}
    if(+tag===100&&v.removed)return {...b(+tag),transactions:[]}
    return b(+tag)
   }
   throw Error('Unexpected read '+method)
  })
 })
 const check=opts=>verifyHistory(p,[h],rpc,()=>t,opts)
 const run=()=>review(p,[h],rpc,()=>t)
 return {rpc,views,check,run,b,advance:n=>t+=n}
}
test('232a a partial -32017 retries only rejected rows and preserves identity and order',async()=>{
 const calls=[],progress=[]
 const send=budget(async rows=>{
  calls.push(rows.map(x=>x.id))
  return rows.map(x=>calls.length===1&&[1,5].includes(x.id)?{id:x.id,error:{code:-32017}}:{id:x.id,result:x.id}).reverse()
 },skip,{progress:x=>progress.push(x)})
 assert.deepEqual(await send(Array(8).fill(read),'Simulation'),[0,1,2,3,4,5,6,7])
 assert.deepEqual(calls,[[0,1,2,3,4,5,6,7],[1,5]])
 assert.equal(progress.length,2)
 assert.equal(progress[0].stage,'Simulation')
})
test('232a HTTP 429 and 503 use bounded read retries and stop for long Retry-After',async()=>{
 let calls=0
 const send=budget(async()=>{
  if(++calls===1)throw {status:429}
  if(calls===2)throw {status:503}
  return [{id:0,result:'ok'}]
 },skip)
 assert.deepEqual(await send([read]),['ok'])
 assert.equal(calls,3)
 let stopped=0
 await assert.rejects(budget(async()=>{stopped++;throw {status:429,retryAfter:60_000}},skip)([read]),/THROTTLED/)
 assert.equal(stopped,1)
})
test('232a no ambiguous, missing, duplicated or mixed error and result IDs',async()=>{
 for(const value of [[{id:1,result:'x'},{id:1,result:'y'}],[{id:0,result:'x'}],
  [{id:0,result:1,error:{code:3}},{id:1,result:0}],[{id:0,result:1},{id:2,result:0}]]){
  await assert.rejects(budget(async()=>value,skip)([read,read]),/INCOMPLETE/)
 }
})
test('232a explicit refusal of batch format can fall back to keyed individual reads',async()=>{
 let calls=0
 const send=budget(async(rows,single)=>{
  calls++
  if(!single)return {error:{code:-32600},id:null}
  assert.equal(rows.length,1)
  return {id:rows[0].id,result:rows[0].id}
 },skip)
 assert.deepEqual(await send([read,read]),[0,1])
 assert.equal(calls,3)
})
test('232a neither queue can sign, send, change network or prompt for accounts',async()=>{
 for(const method of ['eth_sendTransaction','eth_sendRawTransaction','eth_signTypedData_v4','eth_requestAccounts','wallet_switchEthereumChain']){
  for(const send of [budget(assert.fail),walletReads(assert.fail)])await assert.rejects(send([[method,[]]]),/BATCH_DENIED/)
 }
})
test('232a wallet concurrency bounded across origins of work and wrapped MetaMask throttling recovered',async()=>{
 let active=0,max=0,count=0,first=true
 const send=walletReads(async()=>{
  count++;max=Math.max(max,++active)
  await new Promise(r=>setTimeout(r,1));active--
  if(first){first=false;throw {code:-32603,data:{originalError:{code:-32017}}}}
  return 7
 },{sleep:skip})
 const results=await Promise.all([send(Array(6).fill(read)),send(Array(9).fill(read))])
 assert.deepEqual(results.flat(),Array(15).fill(7))
 assert.equal(max,3);assert.equal(count,16)
})
test('232a stalled extension does not get another request, rejection and revert do not retry',async()=>{
 let attempts=0
 await assert.rejects(walletReads(()=>{attempts++;return new Promise(()=>{})},{timeout:3})([read]),/TIMEOUT/)
 for(const code of [4001,4900,3,-32602]){
  await assert.rejects(walletReads(async()=>{attempts++;throw {code}},{sleep:skip})([read]),e=>e.rpc.code===code)
 }
 assert.equal(attempts,5)
})
test('232a only historical transaction and receipt reads have the cold wallet download budget',async()=>{
 const slow=()=>new Promise(r=>setTimeout(()=>r('value'),25))
 const send=walletReads(slow,{timeout:4,historyTimeout:400})
 const tx=['eth_getTransactionByHash',[h]],receipt=['eth_getTransactionReceipt',[h]]
 assert.deepEqual(await send([tx,receipt],'Receipts'),['value','value'])
 await assert.rejects(send([read],'Receipts'),/RPC_TIMEOUT/)
 await assert.rejects(send([tx],'Live block'),/RPC_TIMEOUT/)
})
test('232a settled generic internal error on a receipt has one retry, specific rejection has none',async()=>{
 const q=[['eth_getTransactionByHash',[h]]]
 for(const [error,retries] of [[{code:-32603},1],[{code:-32603,data:{originalError:{code:4001}}},0]]){
  let attempts=0
  const send=walletReads(async()=>{attempts++;throw error},{sleep:skip})
  await assert.rejects(send(q,'Receipts'))
  assert.equal(attempts,1+retries)
 }
})
test('232a diagnostics name stage, transport, method, tag, code and latency without echoing arbitrary messages',()=>{
 const e=fault('Wallet RPC',['eth_getBlockByNumber',['finalized',false]],'Finality',
  {code:-32603,data:{originalError:{code:-32017,message:'secret https://private-provider'}}},752,2)
 const s=explain(e)
 for(const text of ['Wallet RPC','eth_getBlockByNumber','finalized','-32017','752 ms','Finality','attempt 2'])assert(s.includes(text))
 assert(!s.includes('secret'));assert(!explain(Error('secret')).includes('secret'))
})
test('232a two finality checks skip only proven byte payloads, re-read both heights and revalidate after 120 seconds',async()=>{
 const x=fixture()
 await x.check();await x.check()
 for(const v of x.views){
  assert.equal(v.calls.filter(q=>q.includes('eth_getTransactionByHash')).length,1)
  for(const stage of ['Finality','Canonical blocks','History head'])assert.equal(v.calls.filter(q=>q[0]===stage).length,2)
 }
 x.advance(120000);await x.check()
 invalidate(x.rpc);await x.check()
 for(const v of x.views)assert.equal(v.calls.filter(q=>q.includes('eth_getTransactionReceipt')).length,3)
})
test('232a a previously verified receipt still rejects replacement, missing inclusion, reversed finality, and wrong network',async()=>{
 for(const [bad,code] of [[{replaced:100},/REORG/],[{removed:true},/TX_NOT_IN_BLOCK/],[{finalized:124},/REGRESSED/],
  [{finalized:130,replaced:125},/REORG/],[{chain:99901},/WRONG_CHAIN/]]){
  const x=fixture();await x.check();Object.assign(x.views[1],bad)
  await assert.rejects(x.check(),code)
 }
})
test('232a no cache on incomplete pair and no substitution for a genuinely lagging finalized tag',async()=>{
 const x=fixture()
 x.views[0].finalized=99
 await assert.rejects(x.check({checkpoint:assert.fail}),e=>/Included 100 · finalized 99/.test(explain(e))&&e.view.source==='Wallet RPC')
 x.views[0].finalized=100
 await x.check()
 assert.equal(x.views[1].calls.filter(q=>q.includes('eth_getTransactionReceipt')).length,2)
})
test('232a safe is optional but finalized is mandatory, including in a wallet without named tags',async()=>{
 const x=fixture()
 x.views[0].unsupported=['safe']
 await x.check()
 x.views[0].unsupported.push('finalized')
 await assert.rejects(x.check(),/CHECK_FINALITY/)
 const cp={chain:p.chain,source:'Alchemy',scope:'HISTORICAL_ONLY',writes:0,maySign:false,finalized:x.b(125)}
 for(const bad of [{chain:99901},{writes:1},{scope:'LIVE'},{maySign:true},{source:'unknown'}])
  await assert.rejects(x.check({checkpoint:async()=>({...cp,...bad})}),/CHECK_FINALITY/)
 await x.check({checkpoint:async()=>cp})
 x.views[1].finalized=null
 await assert.rejects(x.check({checkpoint:async()=>cp}),/CHECK_FINALITY/)
})
test('232a lagging Alchemy checkpoint is corroborated by number on the faster public path',async()=>{
 const x=fixture()
 x.views[0].unsupported=['safe','finalized']
 const checkpoint=async()=>({chain:p.chain,source:'Alchemy',scope:'HISTORICAL_ONLY',writes:0,maySign:false,finalized:x.b(110)})
 await x.check({checkpoint})
 assert.equal(x.views[1].calls.filter(q=>q[0]==='Shared finalized block').length,1)
 x.views[1].replaced=110
 await assert.rejects(x.check({checkpoint}),/REORG/)
})
test('232a reversed provider lag checks the shared anchor on the wallet and rejects a fork',async()=>{
 const x=fixture()
 x.views[1].finalized=112
 x.views[0].replaced=112
 await assert.rejects(x.check(),/REORG/)
 assert(x.views[0].calls.some(q=>q[0]==='Shared finalized block'))
 x.views[0].replaced=null
 await x.check()
 assert(x.views.every(v=>v.calls.filter(q=>q.includes('eth_getTransactionReceipt')).length===2))
})
test('232a old inputs can take longer than 15 seconds but cannot authorize an expired live view',async()=>{
 const x=fixture()
 x.views[0].slow=6000
 await x.check()
 x.views[0].slow=0;x.views[1].age=15
 await assert.rejects(x.run(),/STALE_BLOCK/)
 for(const v of x.views)assert.equal(v.calls.filter(q=>q[0]==='Live block').length,2)
})
test('232a a stale live sample restarts both views once without repeating historical downloads',async()=>{
 const x=fixture()
 x.views[1].age=18
 let attempts=0
 await assert.rejects(review(p,[h],x.rpc,()=>1700000000000,{progress:s=>{
  if(s.startsWith('Block expired')){
   attempts++;x.views[1].age=0;x.views[1].pending='0x13'
  }
 }}),/NONCE_BUSY_OR_ALREADY_SENT/)
 assert.equal(attempts,1)
 for(const v of x.views){
  assert.equal(v.calls.filter(q=>q[0]==='Live block').length,2)
  assert.equal(v.calls.filter(q=>q.includes('eth_getTransactionReceipt')).length,1)
 }
})
test('232a wallet receipt unavailable, reverted or tampered cannot advance the step',async()=>{
 for(const [value,re] of [[null,/PENDING/],[{status:'0x0'},/REVERTED/],[{gasUsed:'0xffffff'},/GAS_OUT_OF_SCOPE/]]){
  const x=fixture()
  x.views[0].receipt=value&&{...x.views[0].receipt,...value}
  await assert.rejects(x.check(),re)
 }
})
test('232a fresh live nonce and pending count still checked after finalized receipt cache hit',async()=>{
 const x=fixture();await x.check()
 x.views[0].pending='0x13'
 await assert.rejects(x.run(),/NONCE_BUSY_OR_ALREADY_SENT/)
})
