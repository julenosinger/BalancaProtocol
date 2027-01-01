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
const {priceRuntime}=require('./mainnet-bundle.cjs')
const {layout,router,build}=require('./readers.cjs')
const {sha}=require('../audit/seal.cjs')
const sources=['PUBLICNODE','DRPC']
const allow=new Set(['eth_chainId','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount',
 'eth_blockNumber','eth_getBlockByNumber','eth_getCode','eth_call','eth_getBalance','eth_getStorageAt','eth_gasPrice'])
async function refresh(lab,out,pairedOutput,series){
 a.ok(!series||series==='window'&&pairedOutput&&path.isAbsolute(pairedOutput))
 const rounds=series?3:1
 let attempt=0,invoked=0
 const blocks=new Set()
 const root=fs.realpathSync(lab)
 a.ok(out&&!fs.existsSync(out))
 const {pipeline}=await import('../../infra2312a/pipeline.mjs')
 const {capacity,close}=await require('./readers-meter.cjs').start(root,fs.mkdtempSync(path.join(root,'archive02-')))
 const sdk=require('miniflare')
 const open=new Map(),seen=new Set(),data={PUBLICNODE:[],DRPC:[]}
 const debits={PUBLICNODE:[],DRPC:[]}
 const deadline=AbortSignal.timeout(185000)
 let early,logical=0,charged=0,accepted=0,closed=0
 const requests=new Set()
 let mf,group,stopped=false,critical=false,stage='HISTORY',why='CHECK',sent=0,ack=0
 const meter=async(u,o)=>{
  const x=JSON.parse(o.body)
  a.ok(u==='https://capacity.invalid/read'&&sources.includes(x.source))
  if(x.op==='start'){
   a.ok(!stopped&&!seen.has(x.id)&&Number.isSafeInteger(x.weight)&&x.weight>0&&
    x.weight<=(critical?3:1)&&charged+x.weight<=380)
   charged+=x.weight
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
   a.ok(y.admit);accepted+=x.weight;open.set(x.id,x)
  }else{
   const grant=open.get(x.id)
   a.ok(y.closed&&grant.sent&&open.delete(x.id))
   closed+=grant.weight
   ack++
  }
  return y
 }
 const send=async(url,opt)=>{
  const source=sources.find(k=>providers[k]===new URL(url).href),q=JSON.parse(opt.body)
  const list=[].concat(q)
  a.ok(source&&!stopped&&opt.method==='POST'&&list.length>=1&&list.length<=(critical?3:1)&&
   list.every(x=>x.jsonrpc==='2.0'&&allow.has(x.method)))
  if(critical){
   a.ok(Array.isArray(q)===(list.length>1)&&data[source].length+list.length<=27)
   for(const x of list){
    a.ok(Number.isSafeInteger(x.id)&&x.id>0&&!requests.has(x.id))
    requests.add(x.id)
   }
  }
  const grants=[...open.values()].filter(x=>x.source===source&&!x.sent)
  a.equal(grants.length,1)
  a.equal(grants[0].weight,list.length)
  grants[0].sent=true;sent++;logical+=list.length
  if(critical){
   const at=Date.now()
   for(const x of list)debits[source].push(at)
  }
  const signal=AbortSignal.any([deadline,opt.signal,AbortSignal.timeout(5400)])
  const r=await fetch(providers[source],{signal,redirect:'manual',credentials:'omit',method:'POST',
   headers:{'content-type':'application/json'},body:opt.body})
  if(r.status!==200||r.headers.has('retry-after')){
   stopped=true;why='HTTP_'+r.status
   await r.body?.cancel()
   return new Response(null,{status:r.ok?503:r.status,headers:r.headers.has('retry-after')?{'Retry-After':r.headers.get('retry-after')}:{}})
  }
  const {data:json,response}=await bounded(r,5242880,signal)
  if([].concat(json).some(x=>x?.error)){stopped=true;why='RPC';return response}
  const replies=rpc(q,json)
  if(critical){
   data[source].push(...replies)
   // Do not start the book until BOTH independent fee streams have
   // reached the third rolling window. Never refetch a stale observation.
   if(pairedOutput&&!early&&sources.every(k=>data[k].length>=15))
    early=require('./review-pair.cjs').prepare()
  }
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
  a.ok(logical===sent&&logical===charged&&charged===accepted&&accepted===closed)
  const history=sent
  stage='BUILD'
  const code=await compile02(rows),items=layout(),app=await router(items)
  const result=await build(out,rows)
  a.equal(result.sha256['02.mjs'],sha(code))
  a.equal(result.sha256['router.mjs'],sha(app))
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
  mf=await priceRuntime(sdk,out,result,{codeHash:sha(code),binding,outbound,state:path.join(root,'public-window-02')})
  // Keep the archive, public meter, runtime and absolute deadline alive.
  // Never reuse a fee or a market frame. The original 380-unit ceiling
  // applies to the whole session, including all three sets of 54 reads.
  a.ok(charged+rounds*54<=380)
  for(attempt=1;attempt<=rounds;attempt++){
   if(attempt>1){
    await sleep(16000,undefined,{signal:deadline})
    a.ok(!stopped&&!open.size&&accepted===closed&&sent===ack)
    requests.clear()
    for(const k of sources){data[k].length=0;debits[k].length=0}
   }
   stage='WORKER'
   early=null
   invoked=Date.now()
   const run=await mf.getWorker('invoke'),started=Date.now(),r=await run.fetch('https://checks.invalid/2')
   a.equal(r.status,200)
   const value=await r.json()
   if(why==='CHECK'&&/^(STATE_CHANGED|RELEASE|BUSY|UNVERIFIED|RPC_THROTTLED|RPC_UNAVAILABLE|TIMEOUT|STALE_BLOCK|FEE_CAP|UNRECONCILED)$/.test(value.error))why=value.error
   a.ok(value.id===2&&!value.executable&&!value.maySign&&!value.writes&&value.certified===0)
   stage='COMPARE'
   a.ok(!stopped&&!open.size&&sent===ack&&ack===seen.size&&sent>history)
   a.ok(logical===charged&&charged===accepted&&accepted===closed&&logical-history===54*attempt&&
    requests.size===54&&sources.every(k=>debits[k].length===27&&data[k].length===27))
   a.deepEqual(value.value,price(independent(data),extra))
   // Additional raw decoder: code, slots, finality, both nonce views,
   // exact balances and independent historical arithmetic, same replies.
   stage='INDEPENDENT'
   const {blockNumber,feeSell,feeBuy,gasSell,gasBuy}=value.value
   const observed=require('./readers-vector.cjs').fees(new Map(Object.entries(data)),rows,Date.now())
   a.deepEqual(observed,{blockNumber,feeSell,feeBuy,gasSell,gasBuy})
   console.log('READERS_2312A INDEPENDENT_02=5 CODE=2 LEDGER='+rows.length+' CERTIFIED=0')
   if(pairedOutput){
    a.ok(early&&early.start>=started)
    stage='INDICATIVE'
    const report=await require('./review-pair.cjs').review(data,value.value,capacity,started,debits,early)
    Object.assign(report,{attempt,started,blockNumber,feeSell:String(feeSell),feeBuy:String(feeBuy)})
    const file=attempt===1?pairedOutput:pairedOutput+'.'+attempt+'.json'
    fs.writeFileSync(file,JSON.stringify(report)+'\n',{flag:'wx',mode:0o600})
    console.log('PAIRED_2312A '+JSON.stringify({...report,result:report.result.error||report.result.scope,
     sides:report.result.sides?.map(x=>x.error?x:{buy:x.buy,status:'INDICATIVE'})}))
    early.cancel()
    if(series){
     a.ok(!blocks.has(blockNumber)&&report.open===0&&
      report.result.executable===false&&report.result.offers===0&&report.result.writes===0)
     blocks.add(blockNumber)
     if(report.sent!==report.ack||report.problems.length||!['VETO','OK'].includes(report.stage)||
        report.result.sides?.length!==2){
      // An unusable frame stops sampling. Its negative record is mandatory.
      // The separate bilateral gate rejects it or any missing round. The
      // immutable fee ledger already corroborated above can still be sealed.
      console.error('PAIRED_STOP ATTEMPT='+attempt+' PLANNED='+rounds+' STAGE='+report.stage)
      break
     }
    }
   }
  }
  stage='PACKAGE'
  a.equal(result.sha256['02.mjs'],sha(code))
  a.equal(result.sha256['router.mjs'],sha(app))
  console.log('READERS_2312A MATCH SOURCES=2 RECEIPTS='+rows.length+' HISTORY='+history+' R0='+(logical-history)+
   ' POST='+(sent-history)+' LOGICAL_ACK='+closed+
   ' ACK='+ack+' PRIVATE=0 OFFERS=0 CERTIFIED=0')
 }catch{
  console.error('READERS_2312A STOP '+stage+' '+why+' START='+seen.size+' SENT='+sent+' ACK='+ack+' LOGICAL='+logical+' LOGICAL_ACK='+closed+
   ' ATTEMPT='+attempt+' PLANNED='+rounds+' ELAPSED_MS='+(invoked?Date.now()-invoked:0))
  process.exitCode=1
 }finally{
  stopped=true
  early?.cancel()
  if(group)await Promise.allSettled(group.map(x=>x.drain()))
  try{if(mf)await mf.dispose()}finally{await close()}
 }
}
if(require.main===module)refresh(...process.argv.slice(2)).catch(()=>{console.error('READERS_2312A STOP SETUP');process.exitCode=1})
