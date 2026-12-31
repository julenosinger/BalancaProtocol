'use strict'
// Join a verified, public 02 observation to the V5 pool and book. No key,
// offer store, intent client, transaction route or private binding. The only
// external GETs are the status reads prescribed by net.book(). No /check.
const {setTimeout:sleep}=require('node:timers/promises')
const {createHash}=require('node:crypto')
const {createRequire}=require('node:module')
const {readFileSync}=require('node:fs')
const E=require('../../../vault/node_modules/ethers')
const cfg=require('../../live239/release.json')
const {quote,protect,validate}=require('../../live239/execution-price.cjs')
const {limit}=require('../../live239/policy.cjs')
const {bounded}=require('../../lab/r0-public.cjs')
const {providers}=require('../audit/meter.cjs')
const ok=(x,reason)=>{if(!x)throw Error(reason)}
const named=e=>/^[A-Z][A-Z_0-9]{1,48}$/.test(e?.message)?e.message:e?.name==='TimeoutError'?'TIMEOUT':'READ_FAILED'
function amounts(observation,fees,size,now){
 const {frame,tape,block}=observation
 validate(frame,now)
 ok(fees?.scope==='READ_ONLY_02'&&fees.chain===99901&&fees.maySign===false&&fees.writes===0&&
   fees.executable===false&&fees.certified===0&&fees.deploymentAllowed===false&&
   fees.blockNumber===frame.height&&block.number===frame.height&&block.hash===frame.hash&&
   block.time*1000<=now&&now-block.time*1000<15000,'FEE_ANCHOR')
 ok(now+1500<frame.until,'OFFER_WINDOW')
 ok(typeof size==='bigint'&&size>0n&&size<=BigInt(cfg.maxSize),'SIZE')
 const view=require('../../../vault/live-model.cjs').model(observation.live,{key:'mainnet',chain:99901},now)
 ok(view.freshInfo&&view.freshL1&&view.quality==='Within 1% at read'&&view.matched===true&&
  view.orders?.all===0&&!view.sourceGap,'ACCOUNT_OR_SOURCE')
 // The validated AMM bytecode hash pins the V5 fee constant. This never substitutes
 // for a live pool or an independently verified executable frame.
 const depthView={...view,market:{fee:10n}}
 const sides=[false,true].map(buy=>{
  let book,pool
  try{
   const executor=BigInt(buy?fees.feeBuy:fees.feeSell)
   ok(executor>0n&&executor<=BigInt(cfg.executorFeeCaps[+buy]),'FEE_CAP')
   const server=limit(tape,buy,size,now)
   const external=require('../../../vault/live-model.cjs').indicative(depthView,size,buy,now)
   const ui=require('./book-bound.cjs').bounds(external,size,buy)
   ok(ui.value===server.value&&ui.maxPoolFee===server.maxPoolFee,'BOOK_MISMATCH')
   book={...ui,minimum:ui.minimum>server.minimum?ui.minimum:server.minimum,
    maximum:ui.maximum<server.maximum?ui.maximum:server.maximum}
   pool=quote(frame,buy,size,now)
   const x=protect(pool,book,buy)
   const input=(buy?x.value:size)+executor,output=buy?size:x.value
   ok(input<=x.maximum+executor&&output>=x.minimum,'BOUNDS')
   return {buy,size:String(size),pay:String(input),receive:String(output),poolFeeUSDC:String(x.fee),
     executorFee:String(executor),feeAsset:buy?'USDC':'WHYPE',externalUSDC:String(book.value),
     maxIn:String(x.maximum+executor),minOut:String(x.minimum),maxPoolFee:String(x.maxPoolFee)}
  }catch(error){
   // Keep both outcomes without ever exposing rejected amounts as terms.
   const veto={buy,error:named(error)}
   if(veto.error==='V5_BOOK_LIMIT'&&book&&pool){
    if(!buy)Object.assign(veto,require('./book-bound.cjs').gap(pool,book))
   }
   return veto
  }
 })
 return {block:frame.height,hash:frame.hash,observedAt:now,until:frame.until,sides,
   scope:'INDICATIVE_ONLY',maySign:false,writes:0,executable:false,offers:0,certified:0}
}
// Keep the exact release frame reader, including six-candle history, stress,
// timestamps, liquidity, market policy, quorum and code validations. Inject
// only the closed-over Info transport, never mutate a global fetch binding.
function frameReader(read){
 const file=require.resolve('../../live239/market-frame.cjs'),bytes=readFileSync(file)
 ok(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')==='506460f3c2ac3934262d6cee507d0b8d29598436','FRAME_DRIFT')
 const m={exports:{}}
 new Function('module','require','fetch',bytes.toString())(m,createRequire(file),read)
 return m.exports.makeReader()
}
const root='https://prommx-237-preview.julenosinger.workers.dev'
function source(signal,times,context={}){
 const allowed=new Map(['live','quorum'].map(k=>[root+'/api/v5/'+k+'?network=mainnet',k]))
 return {async fetch(req){
  const k=allowed.get(req.url),start=Date.now()
  ok(k&&cfg.source===root&&req.method==='GET'&&req.body===null&&![...req.headers].length,'PUBLIC_SCOPE')
  allowed.delete(req.url)
  try{
   const r=await fetch(req.url,{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',signal})
   times[k+'HTTP']=r.status
   if(r.status!==200||r.headers.has('retry-after')){
    await r.body?.cancel()
    throw Error(r.headers.has('retry-after')?'RETRY_AFTER':'HTTP_'+r.status)
   }
   const {data:x,response}=await bounded(r,1048576,signal)
   ok(x.chain===99901&&x.planHash===cfg.planHash&&(k==='live'?
    x.writes===0&&x.maySign===false: x.automatic===false&&x.operator===false&&x.broadcast===false),'SOURCE_IDENTITY')
   if(k==='live')context.live=x
   return response
  }finally{times[k+'Ms']=Date.now()-start}
 }}
}
// One pair of anonymous GETs per attempt. Start while 02 reconciles
// independent state. No promise or prior response survives the release
// check. All time, book, exposure and quorum guards run at consumption.
function prepare(){
 const start=Date.now(),ctrl=new AbortController(),times={},context={},pending=new Map()
 const upstream=source(AbortSignal.any([ctrl.signal,AbortSignal.timeout(9800)]),times,context)
 for(const k of ['live','quorum']){
  const url=root+'/api/v5/'+k+'?network=mainnet'
  pending.set(url,upstream.fetch(new Request(url,{credentials:'omit',redirect:'error'}))
   .then(value=>({value}),error=>({error})))
 }
 return {times,context,start,cancel(){ctrl.abort();pending.clear()},async fetch(req){
  ok(req.method==='GET'&&!req.body&&![...req.headers].length&&pending.has(req.url),'PUBLIC_SCOPE')
  const job=pending.get(req.url)
  pending.delete(req.url)
  const r=await job
  req.signal.throwIfAborted()
  ctrl.signal.throwIfAborted()
  if(r.error)throw r.error
  return r.value
 }}
}
// Only share facts already independently checked in this same invocation.
// All new getters use its exact tag. Re-read and compare the block AFTER
// these getters on both providers, even if the cached header is recent.
function atHeight(rows,fees,source,signal,read,starts=[]){
 const tag=E.toQuantity(fees.blockNumber)
 const one=(method,test=()=>true)=>{
  const xs=rows.filter(r=>r.method===method&&test(r.params))
  ok(xs.length&&xs.every(x=>x.result===xs[0].result),'CONFLICT')
  return xs[0].result
 }
 const h=rows.find(r=>r.method==='eth_getBlockByNumber'&&r.params[0]===tag)?.result
 ok(h?.number===tag&&E.isHexString(h.hash,32),'FEE_ANCHOR')
 const queue=[]
 let count=0,headers=0,tail=Promise.resolve(),scheduled=false
 function flush(){
  scheduled=false
  while(queue.length){
   const jobs=queue.splice(0,3)
   const task=tail.then(async()=>{
    const {pacing}=require('./pacing.cjs')
    for(;;){
     signal.throwIfAborted()
     const delay=pacing(starts,Date.now(),jobs.length)
     if(!delay)break
     await sleep(delay,undefined,{signal})
    }
    const queries=jobs.map(({method,params})=>{
     ok(++count<=3,'READ_LIMIT')
     return {id:count,method,params,jsonrpc:'2.0'}
    })
    starts.push(...jobs.map(()=>Date.now()))
    const body=JSON.stringify(queries.length===1?queries[0]:queries)
    const r=await read(providers[source],{method:'POST',headers:{'content-type':'application/json'},body,signal})
    ok(r.status===200&&!r.headers.has('retry-after'),'RPC_THROTTLED')
    const raw=await r.json(),rows=[].concat(raw)
    ok(Array.isArray(raw)===(jobs.length>1)&&rows.length===jobs.length,'BAD_RPC')
    const values=queries.map(q=>{
     const j=rows.find(r=>r?.id===q.id)
     ok(j&&j.jsonrpc==='2.0'&&!Object.hasOwn(j,'error')&&j.result!=null,'BAD_RPC')
     return j.result
    })
    for(const [i,v] of values.entries())jobs[i].resolve(v)
   })
   task.catch(e=>{for(const job of jobs)job.reject(e)})
   tail=task
  }
 }
 function rpc(method,params){
  return new Promise((resolve,reject)=>{
   queue.push({method,params,resolve,reject})
   if(!scheduled){scheduled=true;queueMicrotask(flush)}
  })
 }
 const views=require('./frame-views.cjs').frameViews(rpc,h)
 const runner={
  getBlockNumber:async()=>Number(BigInt(one('eth_blockNumber'))),
  send:async(m,p)=>{ok(m==='eth_chainId'&&!p.length,'METHOD');return one(m)},
  getCode:async(addr,n)=>{
   ok(n===fees.blockNumber&&addr===cfg.amm,'CODE_SCOPE')
   return one('eth_getCode',([a,t])=>a.toLowerCase()===cfg.amm.toLowerCase()&&t===tag)
  },
  getBlock:async n=>{
   ok(n===fees.blockNumber&&++headers<=2,'HEIGHT')
   const b=headers===1?h:await rpc('eth_getBlockByNumber',[tag,false])
   ok(['hash','number','timestamp','baseFeePerGas','parentHash'].every(k=>b[k]===h[k]),'REORG')
   return {number:+b.number,hash:b.hash,timestamp:+b.timestamp,baseFeePerGas:BigInt(b.baseFeePerGas)}
  },
  call:async({to,data,blockTag})=>{
   ok(to.toLowerCase()===cfg.amm.toLowerCase()&&E.toQuantity(blockTag)===tag,'CALL_SCOPE')
   const out=await views.get(data)
   ok(E.isHexString(out,32),'BAD_RESULT')
   return out
  }
 }
 return {runner,evm:views.evm,settle:()=>tail,complete:()=>headers===2&&count===3&&views.complete()}
}

async function review(data,fees,capacity,start,debits,early){
 const begin=Date.now(),times={feesMs:begin-start}
 const stop=new AbortController(),signal=AbortSignal.any([stop.signal,AbortSignal.timeout(9900)])
 const {pipeline}=await import('../../infra2312a/pipeline.mjs')
 const grants=new Set(),pending=new Set(),problems=[]
 let sent=0,logical=0,ack=0,stage='TRANSPORT'
 const send=async(url,opt)=>{
  const q=JSON.parse(opt.body)
  ok(opt.method==='POST'&&(url===providers.HYPER_INFO?q.type==='candleSnapshot':
   [providers.PUBLICNODE,providers.DRPC].includes(url)&&[].concat(q).length>0&&[].concat(q).length<=3&&
   [].concat(q).every(x=>x.method==='eth_getBlockByNumber'?
    x.params[0]===E.toQuantity(fees.blockNumber)&&x.params[1]===false&&x.params.length===2:
    require('./frame-views.cjs').allowed(x)&&x.params[1]===E.toQuantity(fees.blockNumber))),'PUBLIC_SCOPE')
  const guard=AbortSignal.any([signal,opt.signal,AbortSignal.timeout(4800)])
  guard.throwIfAborted()
  sent++;logical+=[].concat(q).length
  const r=await fetch(url,{method:'POST',redirect:'error',credentials:'omit',headers:{'content-type':'application/json'},body:opt.body,signal:guard})
  if(r.status!==200||r.headers.has('retry-after')){
   const hint=r.headers.get('retry-after')
   problems.push('HTTP_'+r.status)
   await r.body?.cancel()
   return new Response(null,{status:r.ok?503:r.status,headers:hint?{'Retry-After':hint}:{}})
  }
  return (await bounded(r,1048576,guard)).response
 }
 const pipe=pipeline({network:'mainnet',role:'public',capacity,send,emit:e=>{
  if(e.event==='lease'){
   if(e.cause==='GRANTED')grants.add(e.id)
   else if(e.cause==='CLOSED'&&grants.delete(e.id))ack++
   else problems.push(e.cause)
  }
  if(e.event==='read'&&e.reason!=='OK')problems.push(e.reason)
 }})
 const read=(url,options)=>{
  signal.throwIfAborted()
  const p=pipe.read(url,{...options,signal:AbortSignal.any([signal,options.signal])})
  pending.add(p)
  const done=()=>pending.delete(p)
  p.then(done,done)
  return p
 }
 const pair=['PUBLICNODE','DRPC'].map(id=>atHeight(data[id],fees,id,signal,read,debits[id].slice(-7)))
 let result
 try{
  stage='FRAME'
  const context=early?.context??{}
  const observation=await frameReader(read)(pair.map(p=>p.runner),early||source(signal,times,context))
  observation.live=context.live
  times.frameMs=Date.now()-begin
  ok(pair.every(p=>p.complete())&&!grants.size&&sent===ack&&logical===7,'LEASE_UNCONFIRMED')
  ok(pair[0].evm()>0n&&pair[0].evm()===pair[1].evm(),'EVM_DIVERGENCE')
  stage='PRICE'
  const t=performance.now()
  result=amounts(observation,fees,2000000000000000n,Date.now())
  times.bilateralMs=Math.ceil(performance.now()-t)
  result.economics=require('./economy-stress.cjs').explain(observation,fees,2000000000000000n,result.observedAt)
  console.log('ECONOMICS_2312A '+JSON.stringify(result.economics))
  signal.throwIfAborted()
  ok(result.until>Date.now()+1500,'OFFER_WINDOW')
  stage=result.sides.some(x=>x.error)?'VETO':'OK'
 }catch(e){
  result={error:named(e),scope:'UNAVAILABLE',offers:0,writes:0,executable:false}
 }finally{
  stop.abort()
  await Promise.allSettled([...pending,...pair.map(x=>x.settle())])
 }
 if(early){
  Object.assign(times,early.times)
  times.prefetchAfterMs=early.start-start
  times.overlapMs=Math.max(0,Math.min(begin-early.start,Math.max(times.liveMs||0,times.quorumMs||0)))
  if(early.context.live){
   const t=early.context.live.tape,end=Date.now()
   const age=ms=>Number.isSafeInteger(ms)?end-ms:null
   times.sourceAgeMs={tape:age(t?.started),book:age(t?.book?.time),
    context:age(t?.context?.received),external:age(t?.external?.time)}
   times.sourceErrors=['book','context','external'].filter(key=>t?.errors?.[key])
  }
 }
 times.totalMs=Date.now()-start
 return {stage,result,times,sent,logical,ack,open:grants.size,problems,
  verifiedAmmFields:pair.every(p=>p.complete())?12:0}
}
module.exports={prepare,review,amounts,atHeight,source,frameReader}
