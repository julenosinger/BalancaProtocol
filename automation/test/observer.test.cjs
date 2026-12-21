'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {meter,scoped,sample,status,keys,credentialFor}=require('../observer.cjs')
const {alchemy}=require('../audit/providers.cjs')
const {wake}=require('../head-event.cjs')
const env={ALCHEMY_API_KEY:'synthetic-only'}
function kv(){
 const map=new Map()
 return {get:k=>structuredClone(map.get(k)),put:(k,v)=>map.set(k,structuredClone(v))}
}
test('only assigned RPC receives its credential, no implicit mainnet default',()=>{
 for(const k of keys)assert.equal(credentialFor(k,env),k==='testnet'?env.ALCHEMY_API_KEY:undefined)
 assert.equal(credentialFor('mainnet',{...env,ALCHEMY_MAINNET_API_KEY:'other'}),'other')
})
test('block-scoped code memoization does not hide a reorg or store a failure',async()=>{
 let n=0
 const read=scoped(async()=>{if(++n===1)throw Error();return n})
 await assert.rejects(read('eth_getCode',['a','0x1']))
 for(const tag of ['0x1','0x1','0x2'])await read('eth_getCode',['a',tag])
 for(let i=0;i<2;i++)await read('eth_getBlockByNumber',['0x1',false])
 assert.equal(n,5)
})
test('Alchemy budget counts batch members before fetch and refuses overflow',()=>{
 const m=meter(46)
 m.charge([{method:'eth_call'},{method:'eth_getCode'}])
 assert.equal(m.stats.estimatedCU,46)
 assert.throws(()=>m.charge({method:'eth_call'}),/CU_BUDGET/)
 assert.throws(()=>m.charge({method:'eth_sendTransaction'}),/RPC_DENIED/)
})
test('long retry-after persists across schedule slots without revealing credentials',async()=>{
 const storage=kv()
 let n=0
 const run=async(k,cred,s,m)=>{
  n++;m.charge({method:'eth_getCode'});m.record(Date.now(),429,'900')
  throw Object.assign(Error(cred),{status:429})
 }
 for(const t of [0,301000])await sample(storage,'testnet',env,run,null,()=>Date.now()+t)
 const row=status(storage,'testnet')
 assert.equal(n,1);assert.equal(row.result.error,'RPC_THROTTLED');assert.equal(row.used,20)
 assert(!JSON.stringify(row).includes(env.ALCHEMY_API_KEY))
})
test('duplicate scheduled events share one reservation and recover after a transient failure',async()=>{
 const s=kv()
 let n=0,t=0
 const run=async()=>{if(!n++)throw Error();return {source:'test'}}
 const tick=()=>sample(s,'testnet',env,run,null,()=>t)
 await Promise.all([tick(),tick()]);assert.equal(n,1)
 t=300001;await tick()
 assert.equal(status(s,'testnet').successes,1)
 assert.equal(status(s,'testnet').failures,0)
 assert(status(s,'mainnet').waiting)
})
test('provider response error cannot expose URL in monitor',async()=>{
 const s=kv()
 await sample(s,'testnet',env,async(k,c,signal,m)=>{
  const read=alchemy(c,signal,async url=>new Response(url,{status:401}),k,m)
  await read('eth_chainId')
 })
 const r=status(s,'testnet')
 assert.equal(r.result.error,'RPC_FORBIDDEN');assert.equal(r.result.cost.requests,1)
 assert(!JSON.stringify(r).includes('synthetic-only'))
})
test('websocket ack and fresh event only wake a new read and always close',async()=>{
 let closed=false
 const ws={accept(){},addEventListener(k,f){if(k==='message')this[k]=f},close(){closed=true},send(data){
  assert.equal(JSON.parse(data).method,'eth_subscribe')
  for(const v of [{id:1,result:'id'},{method:'eth_subscription',params:{subscription:'id',result:{
    hash:'0x'+'b'.repeat(64),number:'0xa',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)}}}])
   this.message({data:JSON.stringify({jsonrpc:'2.0',...v})})
 }}
 assert.equal(await wake('synthetic',async()=>({webSocket:ws})),'NEW_HEAD')
 assert(closed)
 assert.equal(await wake('synthetic',async()=>{throw Error()}),'UNAVAILABLE')
})
test('workerd RPC transport enforces manual redirects and checks actual response IDs',async()=>{
 const {edgeClient,context}=require('../fleet.cjs')
 const {c}=context('arc-mainnet')
 const service=reply=>edgeClient(c,AbortSignal.timeout(5000),async(url,o)=>{
  assert.equal(o.redirect,'manual')
  assert.equal(url,c.rpcURL)
  return reply(JSON.parse(o.body))
 })
 const good=service(({id})=>Response.json({jsonrpc:'2.0',id,result:'0x13b2'}))
 assert.equal(await good.call('eth_chainId'),'0x13b2')
 await assert.rejects(service(()=>Response.redirect('https://example.invalid')).call('eth_chainId'))
 await assert.rejects(service(()=>Response.json({id:-1,jsonrpc:'2.0',result:'0x13b2'})).call('eth_chainId'))
 await assert.rejects(good.post('https://example.invalid',{},AbortSignal.timeout(2000)))
})
test('HTTP timeout survives pool cooldown wrapping with a status eligible only after admission',async()=>{
 const read=alchemy('synthetic',AbortSignal.timeout(4000),async()=>new Response(null,{status:503,headers:{'Retry-After':'60'}}))
 await assert.rejects(read('eth_chainId'),e=>e.status===503)
})
test('clock drift across cron slots keeps the emergency lease but allows next healthy slot',async()=>{
 const s=kv()
 const run=async()=>({source:'test'})
 for(const time of [24000,298000,303000])await sample(s,'testnet',env,run,null,()=>time)
 assert.equal(status(s,'testnet').attempts,2)
})
test('two consecutive failures open a per-chain circuit without blocking other networks',async()=>{
 const storage=kv()
 const inspect=async k=>({network:k==='mainnet'?{unavailable:'RPC_THROTTLED'}:{}})
 for(const t of [1,300001,600001]){
  for(const key of ['mainnet','arc-mainnet'])await sample(storage,key,env,null,inspect,()=>t)
 }
 assert.equal(status(storage,'mainnet').attempts,2)
 assert.equal(status(storage,'arc-mainnet').successes,3)
})
test('serialize each paid app, isolate environments and continue after provider failure',async()=>{
 const running=new Set(),seen=[]
 let peak=0
 const rows=await require('../observer.cjs').collectByEnvironment(async k=>{
  const id=require('../fleet.cjs').context(k).c.env
  assert(!running.has(id));running.add(id);seen.push(k)
  peak=Math.max(peak,running.size)
  await new Promise(r=>setImmediate(r));running.delete(id)
  if(k==='testnet')throw Error('unavailable')
 })
 assert.equal(peak,2)
 assert.deepEqual(new Set(seen),new Set(keys))
 assert.deepEqual(rows.flat().filter(x=>!x.ok),[{key:'testnet',ok:false}])
})
test('early cron waits out subsecond jitter and still honors a later provider deadline',async()=>{
 const db=kv(),slot='rpc13/'+require('../fleet.cjs').context('mainnet').namespace
 const {waitBoundary}=require('../observer.cjs')
 let t=300010
 const row={completed:true,slot:0,next:300110,retryUntil:300110}
 db.put(slot,row)
 await waitBoundary(db,slot,()=>t,async ms=>{
  assert.equal(ms,100);t+=ms
  db.put(slot,{...row,next:t+60000,retryUntil:t+60000})
 })
 assert.equal(t,300110)
 await sample(db,'mainnet',{},assert.fail,assert.fail,()=>t)
 assert.equal(db.get(slot).next,t+60000)
 for(const change of [{next:t+60000},{completed:false,next:t+1},{slot:1,next:t+1}]){
  db.put(slot,{...row,...change})
  await waitBoundary(db,slot,()=>t,assert.fail)
 }
})
