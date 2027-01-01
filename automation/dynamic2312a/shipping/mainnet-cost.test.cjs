'use strict'
// Run the exact packaged bytes with no external transport. The fault source
// returns empty HTTP errors only, never financial data or a successful price.
const {test}=require('node:test'),a=require('node:assert/strict')
const fs=require('node:fs'),p=require('node:path')
const {read,sha}=require('../audit/seal.cjs')
if(process.env.GITHUB_ACTIONS==='true'&&process.env.LAB)test('offline mainnet graph restores fee cooldown and rejects unmetered retries',{timeout:90000},async()=>{
 const lab=process.env.LAB,root=fs.mkdtempSync(p.join(lab,'reopen02-'))
 require('../audit/compat.cjs').configure(lab,root,true)
 const sdk=require('miniflare')
 const manifest=await require('./readers.cjs').build(p.join(root,'readers'))
 const pin=await require('./mainnet-bundle.cjs').stage(root,manifest)
 const graph=JSON.parse(read(root,'mainnet/graph.json',pin))
 a.equal(graph.topology.length,11)
 const deny=()=>new sdk.Response(null,{status:403})
 let sends=0
 function boot(status){
  const workers=graph.topology.map(({name,file,sha256,...config})=>{
   const contents=read(root,file,sha256).toString('utf8')
   a.equal(sha(contents),sha256)
   const fault=async req=>{
    a.equal(req.method,'POST')
    sends++
    return new sdk.Response(null,{status,headers:status===429?{'Retry-After':'35'}:{}})
   }
   return {name,...config,modules:[{type:'ESModule',path:name+'.mjs',contents}],
    outboundService:name==='reader02'?fault:deny}
  })
  workers.unshift({name:'closed',compatibilityDate:'2026-12-26',outboundService:deny,
   modules:[{type:'ESModule',path:'closed.mjs',contents:'export default {fetch(){return new Response(null,{status:403})}}'}]})
  workers.push({name:'check',compatibilityDate:'2026-12-26',outboundService:deny,
   serviceBindings:{SET:{name:'readset',entrypoint:'ReaderSet2312A'}},
   modules:[{type:'ESModule',path:'check.mjs',contents:
    'export default {async fetch(r,e){return Response.json(await e.SET.reviewCost())}}'}]})
  return new sdk.Miniflare({workers,host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
   log:new sdk.Log(sdk.LogLevel.NONE),durableObjectsPersist:p.join(root,'db'+status)})
 }
 async function call(client){
  const r=await client.fetch('https://closed.invalid/')
  a.equal(r.status,200)
  const x=await r.json()
  a.ok(x.error&&!x.value&&x.writes===0&&x.maySign===false&&x.executable===false&&x.certified===0)
  return x
 }
 for(const status of [429,409,503]){
  sends=0
  const mf=boot(status)
  let count
  try{
   const client=await mf.getWorker('check')
   const first=await call(client)
   count=sends
   console.log('MAINNET_HTTP_02 status='+status+' refusal='+first.error+' wait='+first.retryMs+' attempts='+count)
   a.ok(count>0&&first.retryMs>0)
   if(status===429)a.ok(first.retryMs>25000)
   if(status===503)a.equal(first.error,'RPC_UNAVAILABLE')
   const next=await Promise.all(Array.from({length:8},()=>call(client)))
   a.ok(next.every(r=>r.retryMs>0))
   a.equal(sends,count)
  }finally{await mf.dispose()}
  if(status===429){
   const restart=boot(status)
   try{
    const next=await call(await restart.getWorker('check'))
    a.ok(next.retryMs>0)
    a.equal(sends,count)
   }finally{await restart.dispose()}
  }
  console.log('MAINNET_COOLDOWN_02 status='+status+' followers=8 extra=0 restart='+(status===429?1:0)+' network=0')
 }
})
