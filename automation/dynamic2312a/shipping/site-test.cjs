'use strict'
const a=require('node:assert/strict'),{pathToFileURL}=require('node:url')
const L=require('../../../vault/liquidity2312a.cjs')
const {request}=require('../../../vault/rpc2311c.cjs')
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
 }finally{global.fetch=before}
 for(const [status,error,count] of [[409,'STATE_CHANGED',2],[503,'RPC_UNAVAILABLE',2],[409,'NO_LIQUIDITY',1],
  [429,'RPC_THROTTLED',1],[409,'PRICE_DIVERGENCE',1],[409,'GAS_REVIEW',1],[503,'BUSY',1]]){
  const worker=await load(error)
  let n=0
  const env={PRICE_2312A:{fetch:async(u,o)=>{
   a.equal(o.method,'GET')
   n++
   return Response.json({error},{status,headers:status===429?{'Retry-After':'8'}:{}})
  }}}
  const r=await query(worker,env)
  a.equal(r.status,status)
  if(error==='NO_LIQUIDITY')a.equal(r.headers.get('X-Quote-Class'),'liquidity')
  if(status===429)a(+r.headers.get('Retry-After')>=8)
  a(!(await query(worker,env)).ok)
  a.equal(n,count,error)
 }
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
