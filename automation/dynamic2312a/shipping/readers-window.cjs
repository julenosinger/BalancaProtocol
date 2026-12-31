'use strict'
// Six real Testnet minute closes, no artificial clock. A private Worker RPC
// invokes each role on its own, through the same persistent budget. The
// outer harness validates each grant against the actual outgoing request.
// Never retry a failed observation or replace one with a later reading.
const path=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict')
const {setTimeout:sleep}=require('node:timers/promises')
const {sha}=require('../audit/seal.cjs')
const {providers}=require('../audit/meter.cjs')
const {bounded}=require('../../lab/r0-public.cjs')
const {configure}=require('./readers-runtime.cjs')
const {layout}=require('./readers.cjs')
const info='HYPER_INFO_TEST',evm='HYPER_EVM_TEST'
const safe=v=>/^[A-Z][A-Z_0-9]{0,38}$/.test(v)?v:'CHECK'
async function sample(lab,out,riskFile){
 const dir=fs.realpathSync(out),root=fs.realpathSync(lab)
 const risk=riskFile&&fs.readFileSync(riskFile,'utf8')
 const budget=risk?216:196
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')))
 const get=file=>{
  const code=fs.readFileSync(path.join(dir,file),'utf8')
  a.equal(sha(code),manifest.sha256[file])
  return code
 }
 const items=layout().filter(p=>p.id>=7&&p.chain===99801)
 a.equal(items.length,4)
 const {capacity,close}=await require('./readers-meter.cjs').start(root,fs.mkdtempSync(path.join(root,'windows-')))
 const sdk=require('miniflare')
 let mf,deadline,end,page,wait=0,why='CHECK',sent=0,ack=0,windows=0,stopped=false
 const open=new Map(),seen=new Set(),queries=new Set()
 const meter=async(p,req)=>{
  try{
   a.ok(req.url==='https://capacity.invalid/read'&&req.method==='POST')
   const x=await req.json()
   a.ok(x.lane===p.role&&[info,evm].includes(x.source))
   if(x.op==='start'){
    deadline.throwIfAborted()
    a.ok(!stopped&&x.rank===0&&x.weight===1&&x.candle===page&&!seen.has(x.id)&&seen.size<budget)
    seen.add(x.id)
   }else a.ok(x.op==='release'&&open.get(x.id)?.source===x.source&&open.get(x.id).lane===x.lane)
   const res=await capacity.fetch(req.url,{method:'POST',body:JSON.stringify(x)})
   a.equal(res.status,200)
   const y=await res.json()
   if(x.op==='start'){
    if(!y.admit){stopped=true;why=safe(y.why);wait=y.wait||0}
    else open.set(x.id,x)
   }else{
    a.ok(y.closed&&open.get(x.id).sent&&open.delete(x.id))
    ack++
   }
   return sdk.Response.json(y)
  }catch{stopped=true;return new sdk.Response(null,{status:403})}
 }
 const send=async(p,req)=>{
  const source=[info,evm].find(k=>req.url===providers[k])
  a.ok(!stopped&&source&&req.method==='POST'&&!req.headers.has('authorization')&&!req.headers.has('cookie'))
  const body=await req.text(),q=JSON.parse(body)
  const grants=[...open.values()].filter(x=>x.source===source&&x.lane===p.role&&!x.sent)
  a.equal(grants.length,1)
  if(page)a.deepEqual(q,{type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}})
  else if(source===evm)a.ok(q.jsonrpc==='2.0'&&['eth_chainId','eth_call','eth_getBlockByNumber','eth_getCode'].includes(q.method))
  else if(q.type==='metaAndAssetCtxs')a.deepEqual(q,{type:q.type})
  else if(q.type==='l2Book')a.deepEqual(q,{type:q.type,coin:'HYPE'})
  else{
   a.ok(['clearinghouseState','openOrders'].includes(q.type))
   a.deepEqual(q,{type:q.type,user:p.account})
  }
  const key=[end,p.role,q.type||q.method].join('/')
  a.ok(!queries.has(key))
  queries.add(key)
  grants[0].sent=true
  sent++
  const signal=AbortSignal.any([deadline,AbortSignal.timeout(6000)])
  const r=await fetch(providers[source],{signal,method:'POST',credentials:'omit',redirect:'manual',headers:{'content-type':'application/json'},body})
  if(r.status!==200||r.headers.has('retry-after')){
   stopped=true
   why='HTTP_'+r.status
   const retry=r.headers.get('retry-after')
   wait=Math.max(wait,/^\d+$/.test(retry)?Number(retry)*1000:Math.max(0,Date.parse(retry)-Date.now())||0)
   await r.body?.cancel()
   return new sdk.Response(null,{status:r.status===429?429:503,headers:retry?{'Retry-After':retry}:{}})
  }
  const {data,response}=await bounded(r,source===evm?524288:2097152,signal)
  if(data?.error){stopped=true;why='RPC'}
  return new sdk.Response(await response.arrayBuffer(),{headers:{'content-type':'application/json'}})
 }
 try{
  mf=configure(sdk,items,get,meter,send,get('router.mjs'),risk)
  const worker=await mf.getWorker('invoke')
  const series=[]
  const first=Math.ceil((Date.now()+11000)/60000)*60000
  const call=async(pages)=>{
   page=pages
   await sleep(Math.max(0,end+(pages?2000:-10000)-Date.now()))
   const expires=end+(pages?15000:0)
   a.ok(Date.now()<expires-4000)
   deadline=AbortSignal.timeout(expires-Date.now())
   const response=await worker.fetch('https://checks.invalid/'+(risk?'risk':pages?'pages':'index'))
   const x=await response.json()
   if(x.error&&why==='CHECK')why=safe(x.error)
   a.ok(response.status===200&&!x.error&&!stopped&&Date.now()<expires)
   a.ok(x.executable===false&&x.certified===0&&x.writes===0&&x.maySign===false)
   a.ok(seen.size===ack&&sent===ack&&!open.size)
   return x
  }
  let stress
  for(let j=0;j<6;j++){
   end=first+60000*j
   const x=await call(false)
   a.equal(ack,j*(risk?36:32)+32)
   if(risk)a.ok(x.status==='INDEXED'&&x.end===end)
   else series.push(x.series.map(v=>({...v,lo:BigInt(v.lo),hi:BigInt(v.hi),lots:BigInt(v.lots),height:BigInt(v.height)})))
   windows++
   console.log('READERS_2312A INDEXED='+windows+' ACK='+ack+' CERTIFIED=0')
   if(risk||j===5){
    const y=await call(true)
    if(j<5)a.ok(y.status==='WARMING'&&ack===windows*36)
    else if(risk){
     a.equal(y.status,'MEASURED')
     stress=y.stress
     const report=await (await worker.fetch('https://checks.invalid/summary')).json()
     a.ok(report.scope==='UNSIGNED'&&report.executable===false&&report.maySign===false&&report.end===end&&
       report.actual===stress.actual&&report.missing===stress.missing&&report.stressBps===stress.floor&&
       report.basisVeto===stress.basisVeto&&report.incompleteBook===stress.incompleteBook)
     // Independent service projection. Only the summary is read here.
     a.ok(require('./liquidity.cjs').information({chain:99801,riskWindow:report},Date.now()).endsWith(stress.actual+'/6'))
     a.equal(sent,216)
    }
    else stress=require('../sparse-risk.cjs').measure(series,y.pages,Date.now())
   }
  }
  a.ok(ack===budget&&stress.end===end&&stress.actual+stress.missing===6&&stress.candleCredit===0&&
    !stress.executable&&stress.certified===0&&/^\d+$/.test(stress.floor))
  console.log('READERS_2312A SPARSE ACTUAL='+stress.actual+' MISSING='+stress.missing+' EMPTY='+stress.incompleteBook+
    ' BASIS='+stress.basisVeto+' STRESS_BPS='+stress.floor+' ACK='+ack+' EXECUTABLE=0 CERTIFIED=0')
 }catch{
  console.error('READERS_2312A STOP WINDOW='+windows+' REASON='+why+' START='+seen.size+' SENT='+sent+' ACK='+ack+' WAIT_MS='+wait)
  process.exitCode=1
 }finally{stopped=true;try{if(mf)await mf.dispose()}finally{await close()}}
}
if(require.main===module)sample(...process.argv.slice(2)).catch(()=>{console.error('READERS_2312A STOP SETUP');process.exitCode=1})