'use strict'
// CI build with fresh, independently verified public ledger continuation.
// The original twelve records must all still reconcile under two RPCs.
// Discovery uses fixed reviewed hosts, finalized heights and a bounded nonce
// search. Persist only the canonical public accounting projection after match.
const path=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict')
const {setTimeout:sleep}=require('node:timers/promises')
const {archiveReaders,independent}=require('../paired-entry.cjs')
const {rpc}=require('../private-reference.cjs')
const {reference,price}=require('../../lab/read02.cjs')
const {continuation}=require('../../lab/continuity02.cjs')
const {providers}=require('../audit/meter.cjs')
const {bounded}=require('../../lab/r0-public.cjs')
const {compile02,normalize}=require('./readers-price.cjs')
const {configure}=require('./readers-runtime.cjs')
const {layout,router,build}=require('./readers.cjs')
const {sha}=require('../audit/seal.cjs')
const sources=['PUBLICNODE','DRPC']
const allow=new Set(['eth_chainId','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount',
 'eth_blockNumber','eth_getBlockByNumber','eth_getCode','eth_call','eth_getBalance','eth_getStorageAt','eth_gasPrice'])
async function refresh(lab,out,pairedOutput){
 const root=fs.realpathSync(lab)
 a.ok(out&&!fs.existsSync(out))
 const {pipeline}=await import('../../infra2312a/pipeline.mjs')
 const {capacity,close}=await require('./readers-meter.cjs').start(root,fs.mkdtempSync(path.join(root,'archive02-')))
 const sdk=require('miniflare')
 const open=new Map(),seen=new Set(),data={PUBLICNODE:[],DRPC:[]}
 const debits={PUBLICNODE:[],DRPC:[]}
 const deadline=AbortSignal.timeout(185000)
 let mf,group,stopped=false,critical=false,stage='HISTORY',why='CHECK',sent=0,ack=0
 const meter=async(u,o)=>{
  const x=JSON.parse(o.body)
  a.ok(u==='https://capacity.invalid/read'&&sources.includes(x.source))
  if(x.op==='start'){
   a.ok(!stopped&&!seen.has(x.id)&&seen.size<380&&x.weight===1)
   deadline.throwIfAborted()
   if(critical)a.equal(x.rank,0)
   else x.rank=2
   seen.add(x.id)
  }else a.ok(x.op==='release'&&open.get(x.id)?.source===x.source)
  const r=await capacity.fetch(u,{method:'POST',body:JSON.stringify(x)})
  a.equal(r.status,200)
  const y=await r.json()
  if(x.op==='start'){
   if(!y.admit)why='CAPACITY'
   a.ok(y.admit);open.set(x.id,x)
  }else{
   a.ok(y.closed&&open.get(x.id).sent&&open.delete(x.id))
   ack++
  }
  return y
 }
 const send=async(url,opt)=>{
  const source=sources.find(k=>providers[k]===new URL(url).href),q=JSON.parse(opt.body)
  a.ok(source&&!stopped&&opt.method==='POST'&&q.jsonrpc==='2.0'&&allow.has(q.method))
  const grants=[...open.values()].filter(x=>x.source===source&&!x.sent)
  a.equal(grants.length,1)
  grants[0].sent=true;sent++
  if(critical)debits[source].push(Date.now())
  const signal=AbortSignal.any([deadline,opt.signal,AbortSignal.timeout(5400)])
  const r=await fetch(providers[source],{signal,redirect:'manual',credentials:'omit',method:'POST',
   headers:{'content-type':'application/json'},body:opt.body})
  if(r.status!==200||r.headers.has('retry-after')){
   stopped=true;why='HTTP_'+r.status
   await r.body?.cancel()
   return new Response(null,{status:r.ok?503:r.status,headers:r.headers.has('retry-after')?{'Retry-After':r.headers.get('retry-after')}:{}})
  }
  const {data:json,response}=await bounded(r,5242880,signal)
  if(json.error){stopped=true;why='RPC';return response}
  const [pair]=rpc(q,json)
  if(critical)data[source].push(pair)
  return response
 }
 try{
  const pipe=pipeline({network:'mainnet',role:'public',capacity:{fetch:async(u,o)=>Response.json(await meter(u,o))},send})
  const last={}
  group=archiveReaders(async(u,o)=>{
   await sleep(Math.max(0,(last[u]||0)+600-Date.now()),undefined,{signal:o.signal})
   last[u]=Date.now()
   return pipe.read(u,o)
  })
  const [left,right]=await Promise.all(group.map(x=>x.evidence()))
  a.equal(left,right)
  stage='CONTINUITY'
  const {records}=reference(),extra=await continuation(group,records.length)
  const rows=normalize(records.concat(extra))
  a.ok(group.every(x=>x.seen.size===3*rows.filter(r=>r.kind==='settle').length))
  a.ok(!stopped&&!open.size&&sent===ack&&ack===seen.size)
  const history=sent
  stage='BUILD'
  const code=await compile02(rows),items=layout(),app=await router(items)
  await sleep(1100)
  critical=true;stage='WORKER'
  const binding=async(p,r)=>{
   a.ok(p.id===2&&r.method==='POST')
   return sdk.Response.json(await meter(r.url,{body:await r.text()}))
  }
  const outbound=async(p,r)=>{
   a.ok(p.id===2&&r.method==='POST'&&!r.headers.has('authorization')&&!r.headers.has('cookie'))
   const res=await send(r.url,{method:r.method,signal:r.signal,body:await r.text()})
   return new sdk.Response(await res.arrayBuffer(),{status:res.status,headers:{'content-type':'application/json',
    ...(res.headers.has('retry-after')?{'retry-after':res.headers.get('retry-after')}:{})}})
  }
  mf=configure(sdk,[items[1]],()=>code,binding,outbound,app)
  const run=await mf.getWorker('invoke'),started=Date.now(),r=await run.fetch('https://checks.invalid/2')
  a.equal(r.status,200)
  const value=await r.json()
  if(why==='CHECK'&&/^(STATE_CHANGED|RELEASE|BUSY|UNVERIFIED|RPC_THROTTLED|STALE_BLOCK|FEE_CAP|UNRECONCILED)$/.test(value.error))why=value.error
  a.ok(value.id===2&&!value.executable&&!value.maySign&&!value.writes&&value.certified===0)
  stage='COMPARE'
  a.ok(!stopped&&!open.size&&sent===ack&&ack===seen.size&&sent>history)
  a.deepEqual(value.value,price(independent(data),extra))
  // Additional raw decoder: code, slots, finality, both nonce views,
  // exact balances and independent historical arithmetic, same replies.
  stage='INDEPENDENT'
  const {blockNumber,feeSell,feeBuy,gasSell,gasBuy}=value.value
  const observed=require('./readers-vector.cjs').fees(new Map(Object.entries(data)),rows,Date.now())
  a.deepEqual(observed,{blockNumber,feeSell,feeBuy,gasSell,gasBuy})
  console.log('READERS_2312A INDEPENDENT_02=5 CODE=2 LEDGER='+rows.length+' CERTIFIED=0')
  if(pairedOutput){
   stage='INDICATIVE'
   const report=await require('./review-pair.cjs').review(data,value.value,capacity,started,debits)
   fs.writeFileSync(pairedOutput,JSON.stringify(report)+'\n',{flag:'wx',mode:0o600})
   console.log('PAIRED_2312A '+JSON.stringify({...report,result:report.result.error||report.result.scope,
    sides:report.result.sides?.map(x=>x.error?x:{buy:x.buy,status:'INDICATIVE'})}))
  }
  stage='PACKAGE'
  const result=await build(out,rows)
  a.equal(result.sha256['02.mjs'],sha(code))
  a.equal(result.sha256['router.mjs'],sha(app))
  console.log('READERS_2312A MATCH SOURCES=2 RECEIPTS='+rows.length+' HISTORY='+history+' R0='+(sent-history)+
   ' ACK='+ack+' PRIVATE=0 OFFERS=0 CERTIFIED=0')
 }catch{
  console.error('READERS_2312A STOP '+stage+' '+why+' START='+seen.size+' SENT='+sent+' ACK='+ack)
  process.exitCode=1
 }finally{
  stopped=true
  if(group)await Promise.allSettled(group.map(x=>x.drain()))
  try{if(mf)await mf.dispose()}finally{await close()}
 }
}
if(require.main===module)refresh(...process.argv.slice(2)).catch(()=>{console.error('READERS_2312A STOP SETUP');process.exitCode=1})
