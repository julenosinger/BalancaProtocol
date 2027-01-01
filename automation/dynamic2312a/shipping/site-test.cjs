'use strict'
const a=require('node:assert/strict'),{pathToFileURL}=require('node:url')
const L=require('../../../vault/liquidity2312a.cjs')
const {request,classify}=require('../../../vault/rpc2311c.cjs')
const release=require('../../live239/release.json')
const url='https://prommx-2312a-preview.julenosinger.workers.dev'
const file=pathToFileURL(process.argv[2]+'/index.mjs')
const load=async k=>(await import(file+'?case='+k)).default
const query=(app,env,path='/intent/fees')=>app.fetch(new Request(url+path),env,{waitUntil(){}})
async function suite(){
 const now=Date.now()
 const view={freshInfo:true,started:now,stamp:now,chain:99801,book:{time:now,bids:[{price:1n}],asks:[]}}
 a.equal(L.gap(view,now),'No asks')
 a.equal(L.gap(view,now+15000),'Depth expired')
 a.equal(L.gap({...view,errors:{book:'TIMEOUT'}},now),'Market source unavailable')
 a.equal(L.gap({...view,market:{paused:true}},now),'Market paused')
 a.equal(classify(409,{message:'header not found'}),'CONFLICT')
 a.equal(classify(409,{message:'missing trie node'}),'CONFLICT')
 const intents=[]
 const offer={until:Date.now()+10000,policy:'2312A'}
 let cached
 a.equal(await require('../../../vault/review2312a.cjs').obtain({
  policy:'2312A',cached:()=>cached,valid:()=>true,stage:()=>{},cooldown:()=>0,sleep:async()=>{},
  read:async force=>{intents.push(force);if(intents.length===1)throw Error('QUOTE_BUSY');return cached=offer}
 },true,1000),offer)
 a.deepEqual(intents,[true,true])
 const recovered={...view,mark:2n,oracle:2n,book:{...view.book,asks:[{price:3n}]},
  riskWindow:{end:Math.floor(now/60000)*60000,actual:0,missing:6,stressBps:'15',basisVeto:2,incompleteBook:2,executable:false}}
 a.equal(L.gap(recovered,now),'Recent index divergence')
 recovered.riskWindow.basisVeto=0
 a.equal(L.gap(recovered,now),'Recent one-sided book')
 recovered.riskWindow.incompleteBook=0
 a.equal(L.gap(recovered,now),'')
 a.ok(L.information(recovered,now).endsWith('0/6'))
 recovered.riskWindow.end-=60000
 a.equal(L.gap(recovered,now),'Risk observation expired')
 const before=global.fetch
 let calls=0
 try{
  const q=(id,num)=>({jsonrpc:'2.0',method:'eth_getBalance',params:['0x'+String(num).repeat(40),'0x21'],id})
  const rpc=release.rpc[0]
  global.fetch=async(_,o)=>{
   calls++
   const batch=JSON.parse(o.body)
   a.equal(batch.length,2)
   return Response.json(batch.reverse().map(x=>({id:x.id,result:x.params[0].slice(0,3),jsonrpc:'2.0'})))
  }
  const rows=await Promise.all([request(rpc,q(1,1)),request(rpc,q(2,2)),request(rpc,q(3,2))])
  a.deepEqual(rows.map(x=>[x.id,x.result]),[[1,'0x1'],[2,'0x2'],[3,'0x2']])
  a.equal(calls,1)
  global.fetch=async()=>Response.json([1,1].map(id=>({jsonrpc:'2.0',id,result:'0x4'})))
  a((await Promise.allSettled([request(rpc,q(4,1)),request(rpc,q(5,2))])).every(x=>x.reason?.message==='RPC_RESPONSE'))
  global.fetch=async()=>{calls++;return new Response(null,{status:503,headers:{'Retry-After':'10'}})}
  await a.rejects(request(rpc,q(4,1)),/UNAVAILABLE/)
  await a.rejects(request(rpc,q(5,1)),/THROTTLED/)
  a.equal(calls,2)
  const backup=release.rpc[1]
  global.fetch=async(_,o)=>Response.json({jsonrpc:'2.0',id:JSON.parse(o.body).id,result:'0x1'},{headers:{'Retry-After':'2'}})
  await a.rejects(request(backup,q(6,1)),/THROTTLED/)
 }finally{global.fetch=before}
 for(const [status,error,count] of [[409,'STATE_CHANGED',2],[503,'RPC_UNAVAILABLE',2],[409,'NO_LIQUIDITY',1],
  [429,'RPC_THROTTLED',1],[409,'PRICE_DIVERGENCE',1],[409,'GAS_REVIEW',1],[409,'ECONOMIC_AUTHORIZATION_REQUIRED',1],[409,'REDUCTION_ONLY',1],[409,'V5_BOOK_LIMIT',1],[503,'BUSY',1]]){
  const worker=await load(error)
  let n=0
  const env={PRICE_2312A:{fetch:async(u,o)=>{
   a.equal(o.method,'GET')
   n++
   return Response.json({error},{status,headers:status===429?{'Retry-After':'8'}:{}})
  }}}
  const r=await query(worker,env)
  a.equal(r.status,status)
  if(['REDUCTION_ONLY','V5_BOOK_LIMIT'].includes(error))a.equal(r.headers.get('X-Quote-Class'),'risk')
  if(['GAS_REVIEW','ECONOMIC_AUTHORIZATION_REQUIRED'].includes(error))a.equal(r.headers.get('X-Quote-Class'),'coverage')
  if(error==='NO_LIQUIDITY')a.equal(r.headers.get('X-Quote-Class'),'liquidity')
  if(status===429)a(+r.headers.get('Retry-After')>=8)
  a(!(await query(worker,env)).ok)
  a.equal(n,count,error)
 }
 // A provider Retry-After on an overloaded read applies across isolates.
 const cacheDescriptor=Object.getOwnPropertyDescriptor(globalThis,'caches')
 try{
  let slot,n=0
  const tasks=[]
  Object.defineProperty(globalThis,'caches',{configurable:true,value:{default:{
   async match(){return slot?.clone()},async put(k,v){slot=v}
  }}})
  const env={PRICE_2312A:{async fetch(){
   n++
   return Response.json({error:'RPC_UNAVAILABLE'},{status:503,headers:{'Retry-After':'8'}})
  }}}
  const r=await (await load('first-pause')).fetch(new Request(url+'/intent/fees'),env,{waitUntil:p=>tasks.push(p)})
  await Promise.all(tasks)
  a.equal(r.status,503)
  const other=await query(await load('another-isolate'),env)
  a.equal(other.status,503)
  a.equal(other.headers.get('X-Quote-Source'),'edge-backoff')
  a.equal(other.headers.get('X-Quote-Attempts'),'0')
  a.equal(other.headers.get('X-Quote-Class'),'source')
  a(+other.headers.get('Retry-After')>=7)
  a.equal(n,1)
 }finally{
  if(cacheDescriptor)Object.defineProperty(globalThis,'caches',cacheDescriptor)
  else delete globalThis.caches
 }
 // Browser cadence observes the exact network's monotonic blackout. A
 // stale preload's negative signal wins even after its data cache expired.
 const M=require('../../../vault/market234.cjs'),D=require('../../../vault/depth237a.cjs')
 const descriptor=Object.getOwnPropertyDescriptor(global,'location')
 const saved=Object.getOwnPropertyDescriptor(global,'prommxMarket2311a')
 const perf=Object.getOwnPropertyDescriptor(global,'performance')
 try{
  let ng=0,ms=30000
  Object.defineProperty(global,'performance',{configurable:true,value:{now:()=>ms}})
  Object.defineProperty(global,'location',{configurable:true,value:{origin:url}})
  const uri='/api/v5/live?network=mainnet',cfg={key:'mainnet',chain:99901}
  const blocked=Response.json({}, {status:503,headers:{'Retry-After':'2'}})
  Object.defineProperty(blocked,'url',{value:url+uri})
  const preload=new Map([[uri,{task:Promise.resolve(blocked),at:0,ctrl:new AbortController()}]])
  Object.defineProperty(global,'prommxMarket2311a',{configurable:true,value:preload})
  global.fetch=async(u,o)=>{
   ng++;a.equal(u,uri);a.equal(o.credentials,'omit')
   return Response.json({chain:99901,network:'mainnet',writes:0,maySign:false,planHash:release.planHash})
  }
  const signal=new AbortController().signal
  a.equal(await M.tape(cfg,signal),null)
  const wait=D.cadence({network:'mainnet'},Date.now(),1)
  a.ok(wait>=2025&&wait<=2275)
  a.equal(M.cooldown('testnet'),0);a.equal(M.cooldown('mainnet','pool'),0)
  a.equal(await M.tape(cfg,signal),null)
  a.equal(ng,0)
  ms+=wait
  a.equal((await M.tape(cfg,signal)).planHash,release.planHash)
  a.equal(ng,1)
  const net={chain:99801,key:'testnet'},base='/api/v5/live?network=testnet'
  const planHash=require('../../v5/releases234.cjs').record(99801).planHash
  const valid=Response.json({chain:99801,network:'testnet',writes:0,maySign:false,planHash})
  Object.defineProperty(valid,'url',{value:url+base})
  const scoped=new Map([[base,{task:Promise.resolve(valid),at:ms,ctrl:new AbortController()}]])
  Object.defineProperty(global,'prommxMarket2311a',{configurable:true,value:scoped})
  a.equal((await M.tape(net,signal)).planHash,planHash)
  a.equal(scoped.size,0)
  a.equal(ng,1)
  const pool='/api/v5/pool?network=testnet'
  const throttled=Response.json({chain:99801,network:'testnet',writes:0,maySign:false,planHash},
   {status:200,headers:{'Retry-After':'7'}})
  Object.defineProperty(throttled,'url',{value:url+pool})
  const boot=new Map([[pool,{task:Promise.resolve(throttled),at:ms-12000,ctrl:new AbortController()}]])
  Object.defineProperty(global,'prommxMarket2311a',{configurable:true,value:boot})
  await a.rejects(M.read(net,'pool',signal),/delayed/)
  a.ok(M.cooldown('testnet','pool')>=7000)
  await a.rejects(M.read(net,'pool',signal),/delayed/)
  a.equal(ng,1)
  const feed=(replay,age)=>{
   Object.defineProperty(replay,'url',{value:url+uri})
   let finish
   const task=new Promise(resolve=>{finish=()=>resolve(replay)})
   Object.defineProperty(global,'prommxMarket2311a',{configurable:true,
    value:new Map([[uri,{task,at:ms-age,ctrl:new AbortController()}]])})
   return finish
  }
  // Cross the 10 s preload boundary while awaiting headers. Never reset
  // the overall budget and never allow a late response into the view.
  const finish=feed(Response.json({}),9000)
  const slow=M.read(cfg,'live',signal)
  ms+=6000
  finish()
  a.equal((await slow).planHash,release.planHash)
  a.equal(ng,2)
  const end=feed(Response.json({}),10000)
  const expired=M.read(cfg,'live',signal)
  ms+=16500
  end()
  await a.rejects(expired,/delayed/)
  a.equal(ng,2)
  for(const status of [200,409,429,503]){
   const send=feed(Response.json({}, {status,headers:{'Retry-After':'7'}}),1000)
   const cancel=new AbortController()
   const read=M.read(cfg,'live',cancel.signal)
   send()
   cancel.abort(Error('navigation'))
   await a.rejects(read,/navigation/)
   a.ok(M.cooldown('mainnet')>=7000)
   a.equal(M.cooldown('testnet'),0)
   a.equal(M.cooldown('mainnet','pool'),0)
   a.equal(await M.tape(cfg,signal),null)
   a.equal(ng,2)
   ms+=7300
  }
 }finally{
  global.fetch=before
  for(const [k,v] of [['location',descriptor],['prommxMarket2311a',saved],['performance',perf]])
   if(v)Object.defineProperty(global,k,v);else delete global[k]
 }
 // Concurrent, one-sided observations should neither become 503s nor
 // cause a newly arriving reader to reuse the previous empty book.
 const display=await load('overlap')
 const account='0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF'
 let reads=0
 const env={PUBLIC_READ:{fetch:async()=>{
  reads++
  await new Promise(done=>setTimeout(done,35))
  const time=Date.now()
  return Response.json({chain:99901,network:'mainnet',writes:0,maySign:false,
    planHash:'0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68',
    marketCondition:{depth:'EMPTY_ASK',executable:false},tape:{
     key:'mainnet',chain:99901,coin:'HYPE',index:159,started:time,completed:time,errors:{},
     orders:{at:time,user:account},account:{user:account,time},external:{account,time,index:159,chain:999,
      hash:'0x'+'1'.repeat(64),mark:'1',oracle:'1'},context:{received:time,index:159,szDecimals:2,issues:[],mark:'1',oracle:'1'},
     book:{time,bids:[{price:'1',size:'2'}],asks:[]}}},{headers:{'cache-control':'public, max-age=2'}})
 }}}
 const get=()=>query(display,env,'/api/v5/live?network=mainnet')
 const together=await Promise.all([get(),get()])
 a.deepEqual(together.map(x=>x.status),[200,200])
 a.equal(reads,1)
 a.equal((await get()).status,200)
 a.equal(reads,2)
 const worker=await load('public')
 const path='/api/v5/funding?network=testnet'
 const x=await query(worker,{PUBLIC_READ:{fetch:async()=>Response.json({error:'BUSY'},{status:429,headers:{
  'Retry-After':'12','X-History-Status':'CAPACITY','set-cookie':'private=1'}})}},path)
 a.equal(x.status,429)
 a.equal(x.headers.get('Retry-After'),'12')
 a.equal(x.headers.get('X-History-Status'),'CAPACITY')
 a.equal(x.headers.get('set-cookie'),null)
 a.equal((await query(worker,{},'/api/v5/live?network=testnet')).status,503)
 a.equal((await query(worker,{},'/api/activation?network=testnet&extra=1')).status,404)
 console.log('SITE_2312A PASS sorted RPC, duplicate ids, throttle, pressure, no fallback, no liquidity, integrity, 409/429/503')
}
suite().catch(e=>{console.error(e);process.exitCode=1})
