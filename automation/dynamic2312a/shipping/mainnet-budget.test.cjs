'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {matrix,attach,permit,recovery}=require('./mainnet-budget.cjs')
test('preserve sealed identity and use the real reader router in the 99901 subset',async()=>{
 const rows=matrix(),env={},issued=[]
 for(const v of rows)env[v.binding]={[v.proof?'observe':'inspect']:async()=>{issued.push(v.id);return {error:'BUSY'}}}
 const items=require('./readers.cjs').layout()
 const app=attach(items,env)
 a.throws(()=>attach(items.slice(1),env),/MAINNET_SCOPE/)
 a.throws(()=>attach([...items,items[0]],env),/MAINNET_SCOPE/)
 const [first,joined]=await Promise.all([app.reviewCost(),app.read(2),app.market(),app.state(),app.read(5)])
 a.deepEqual(first,joined)
 a.notEqual(first,joined)
 a.deepEqual(issued,[2,1,3,5])
 await app.reviewCost()
 a.deepEqual(issued,[2,1,3,5,2])
 for(const id of [4,6,8,10,12,14])a.throws(()=>app.read(id),/MAINNET_SCOPE/)
 a.deepEqual(rows.filter(x=>x.rank===0).map(x=>x.id),[2,7,9,11,13])
 a.deepEqual(rows.filter(x=>x.proof).map(x=>x.id),[7,9,11,13])
 a.deepEqual(rows.filter(x=>x.archive).map(x=>x.id),[1,5])
 a.ok(rows.every(x=>x.certified===false))
 console.log('MAINNET_READERS eligible=8 r0_proofs=4 executor=02 archive=01,05 certified=0')
})
test('keep unsplittable historical work out of critical classes',async()=>{
 const t={op:'start',id:'00000000-0000-0000-0000-000000000001',source:'HYPER_INFO',rank:3,weight:1,units:120,candle:false}
 for(const i of [1,5])a.equal((await permit(i,t)).rank,3)
 for(const i of [2,3,4,6,7,8,9,10,11,12,13,14])await a.rejects(permit(i,t))
 for(const rank of [0,1,2])await a.rejects(permit(1,{...t,rank}))
})

test('02 respects retry, permits one probe and never blocks independent Mainnet roles',async()=>{
 let time=1000,calls=0,release
 const limit=recovery(()=>time)
 const items=require('./readers.cjs').layout(),env={}
 for(const v of matrix())env[v.binding]={[v.proof?'observe':'inspect']:async()=>({error:'BUSY'})}
 env.READER_02.inspect=async()=>{
  calls++
  if(calls===1)return {error:'RPC_THROTTLED',retryMs:5000}
  return new Promise(done=>{release=done})
 }
 const client=()=>attach(items,env,limit)
 const refusal=await client().reviewCost()
 a.equal(refusal.retryMs,5000)
 a.equal(refusal.executable,false)
 time+=4999
 const denied=await Promise.all(Array.from({length:10},()=>client().reviewCost()))
 a.ok(denied.every(r=>r.retryMs===1&&r.error==='RPC_THROTTLED'&&!r.maySign))
 for(const i of [1,3,5,7,9,11,13])a.equal((await client().read(i)).error,'BUSY')
 a.equal(calls,1)
 time++
 const probe=client().read(2)
 const others=await Promise.all(Array.from({length:10},()=>client().reviewCost()))
 a.equal(calls,2)
 a.ok(others.every(r=>r.error==='BUSY'&&!r.executable))
 release({error:'RPC_THROTTLED',retryMs:2000})
 a.equal((await probe).retryMs,3200)
 a.equal((await client().reviewCost()).retryMs,3200)
 a.equal(calls,2)
 console.log('MAINNET_RETRY reader=02 requests=23 dispatches=2 cooldown=10 overlap=10 subsequent_denied=1')
})
test('late responses cannot release a newer wait and recovered reads do not replay any value',async()=>{
 let now=0,finish
 const limit=recovery(()=>now)
 const old=limit(3,()=>new Promise(done=>{finish=done}))
 await limit(3,async()=>({error:'TIMEOUT'}))
 finish({value:true})
 await old
 a.equal((await limit(3,()=>a.fail())).retryMs,1000)
 now=1000
 await a.rejects(limit(3,async()=>{throw Error('closed')}),/closed/)
 const r=await limit(3,async()=>({value:1}))
 a.equal(r.value,1)
 const fresh=await Promise.all([2,3].map(value=>limit(3,async()=>({value}))))
 a.deepEqual(fresh,[{value:2},{value:3}])
 await a.rejects(limit(7,()=>a.fail()),/MAINNET_SCOPE/)
})

if(process.env.GITHUB_ACTIONS==='true'&&process.env.LAB)test('eight sealed Mainnet workers behind the real SQLite ReadBudget without network egress',{timeout:100000},async()=>{
 const fs=require('node:fs'),path=require('node:path')
 const lab=process.env.LAB,tmp=fs.mkdtempSync(path.join(lab,'scope-mainnet-'))
 require('../audit/compat.cjs').configure(lab,tmp,true)
 const sdk=require('miniflare')
 const {workers,router}=await require('./mainnet-budget.cjs').sandbox(path.join(tmp,'readers'))
 const ids=matrix().map(r=>r.id)
 const bound=workers.find(w=>w.name==='readset').serviceBindings
 a.deepEqual(Object.keys(bound),matrix().map(r=>r.binding))
 for(const v of matrix()){
  const w=workers.find(w=>w.name===bound[v.binding].name)
  a.deepEqual(w.serviceBindings,{RPC_CAPACITY:{name:'profiles',entrypoint:'Meter'+v.binding.slice(-2)}})
 }
 // Private test driver. Its response only exposes denial flags. No raw
 // packets, data, account identifiers or remote delegates enter this test.
 const probe=`export default {async fetch(req,env){
  const id=Number(new URL(req.url).pathname.slice(1))
  const r=await (id===2?env.SET.reviewCost():env.SET.read(id))
  return Response.json({closed:!!r.error&&r.writes===0&&!r.maySign&&!r.executable&&r.certified===0})
 }}`
 workers.push({name:'check',compatibilityDate:'2026-12-26',modules:[{type:'ESModule',path:'check.mjs',contents:probe}],
  serviceBindings:{SET:{name:'readset',entrypoint:'ReaderSet2312A'}},outboundService:()=>new sdk.Response(null,{status:403})})
 const mf=new sdk.Miniflare({workers,host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
  log:new sdk.Log(sdk.LogLevel.NONE),durableObjectsPersist:path.join(tmp,'db')})
 try{
  a.equal((await mf.dispatchFetch('https://local.invalid/')).status,403)
  const client=await mf.getWorker('check'),app=await mf.getWorker('readset')
  a.equal((await app.fetch('https://local.invalid/')).status,404)
  for(const id of ids){
   const r=await client.fetch('https://local.invalid/'+id)
   a.equal(r.status,200,'binding '+id)
   a.deepEqual(await r.json(),{closed:true})
  }
  console.log('MAINNET_WORKERD bound=8 authenticated=0 public=0 external=0 approved=0 router_sha256='+router)
 }finally{await mf.dispose()}
})
