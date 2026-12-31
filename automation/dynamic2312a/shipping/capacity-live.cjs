'use strict'
// Public smoke test for the actual site → PUBLIC_READ → ReadBudget stack.
// The only network access is the allowlisted callback after a matching R2/R3
// grant. It never exports payloads, identifiers, addresses or error messages.
const fs=require('node:fs'),path=require('node:path')
const {performance}=require('node:perf_hooks')
const {compile,projects,shared}=require('./capacity-build.cjs')
const {snapshot}=require('../../v5/hyper235.cjs')
const {profiles}=require('../../networks.cjs')
const {sourceIssue}=require('../../v5/source239.cjs')
const {reference}=require('../display-depth.cjs')
const {model,indicative}=require('../../../vault/live-model.cjs')
const {gap}=require('./liquidity.cjs')
const {address}=require('../../group.cjs')
const app='https://prommx-2312a-preview.julenosinger.workers.dev'
const check=(v,why)=>{if(!v)throw Error(why)}
const reason=e=>/^[A-Z0-9_]{1,44}$/.test(e?.message)?e.message:'INVALID_INPUT'
const elapsed=start=>Math.round(performance.now()-start)
const log=v=>console.log('CAPACITY_LIVE '+JSON.stringify(v))
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function spec(p){
 // Build the exact approved Multicall request with the production encoder.
 // Abort before dispatch. No arbitrary calls or caller-selected accounts.
 const first={}
 await snapshot(async(m,params)=>{first[m]=params;throw Error('CAPTURE')},p).catch(e=>check(e.message==='CAPTURE','ENCODER'))
 check(first.eth_call?.[0].to===address&&first.eth_call[1]==='latest'&&first.eth_chainId?.length===0,'ENCODER')
 return {first,p,methods:new Set(),rpc:[],status:0}
}
function authorize(row,req,body){
 const {p,first}=row,{network:n,hyper:h}=profiles[p.network]
 check(req.method==='POST'&&!req.headers.has('Authorization')&&!req.headers.has('Cookie'),'ENVELOPE')
 const info=req.url===n.infoURL
 const suffix=p.network==='testnet'?'_TEST':''
 const q=JSON.parse(body),m=info?q.type:q.method
 let units
 if(info){
  const user=p.roles.account
  let canonical
  if(m==='l2Book'){canonical={type:m,coin:'HYPE'};units=2}
  if(m==='metaAndAssetCtxs'){canonical={type:m};units=20}
  if(m==='clearinghouseState'||m==='openOrders'){canonical={type:m,user};units=m==='openOrders'?20:2}
  if(m==='userFillsByTime'){
   const {startTime,endTime}=q
   check(Number.isSafeInteger(startTime)&&Number.isSafeInteger(endTime)&&endTime-startTime===86400000&&
    endTime<=Date.now()&&endTime>=Date.now()-15000,'WINDOW')
   canonical={type:m,user,startTime,endTime};units=120
  }
  check(canonical&&body===JSON.stringify(canonical),'INFO_SCOPE')
 }else{
  check(req.url===h.rpcURL&&Number.isSafeInteger(q.id)&&q.id>0&&q.id<=4,'HYPER_SCOPE')
  const args=m==='eth_call'||m==='eth_chainId'?first[m]:row.height&&m==='eth_getBlockByNumber'?[row.height,false]:
   row.height&&m==='eth_getCode'?[address,row.height]:null
  check(args&&body===JSON.stringify({method:m,params:args,id:q.id,jsonrpc:'2.0'}),'RPC_SCOPE')
  units=1
 }
 check(!row.methods.has(m),'REPLAY')
 row.methods.add(m)
 return {m,units,source:(info?'HYPER_INFO':'HYPER_EVM')+suffix}
}
async function bodyOf(r){
 const chunks=[];let size=0
 for await(const part of r.body){
  size+=part.length
  check(size<=2097152,'SIZE')
  chunks.push(part)
 }
 return Buffer.concat(chunks,size)
}
function verdict(row,data){
 const p=row.p,t=data.tape,now=Date.now(),status=data.marketCondition
 check(data.chain===p.chain&&data.network===p.network&&data.planHash===p.planHash&&
   data.writes===0&&data.maySign===false&&status?.executable===false,'IDENTITY')
 check(!sourceIssue(t,profiles[p.network],p.roles.account),'SOURCE')
 const x=model(data,{key:p.network,chain:p.chain},now)
 check(x.freshInfo&&x.freshL1&&x.readOnly&&!x.maySign&&x.book&&x.orders&&x.matched!==null&&
  !x.errors?.book&&x.sourceGap===status.sourceGap,'FRESHNESS')
 const {asks,bids}=x.book
 const depth=!asks.length?!bids.length?'EMPTY_BOOK':'EMPTY_ASK':!bids.length?'EMPTY_BID':'BILATERAL'
 check(status.depth===depth,'DEPTH')
 const empty=depth!=='BILATERAL'
 if(empty)check(/^No (asks|bids|bids or asks)$/.test(gap(x,now)),'UI_EMPTY_DEPTH')
 const amount=5000000000000000n
 const direct=(a,b)=>(a>b?a-b:b-a)*100n>b
 const diverges=direct(x.mark,x.oracle)||x.sourceGap
 check(status.basis===(direct(x.mark,x.oracle)||direct(x.lmark,x.loracle)),'BASIS')
 const vwap=buy=>{
  const side=buy?asks:bids
  const ref=reference(x,amount,buy,now),raw=indicative(x,amount,buy,now)
  check(ref.executable===false&&(!raw||raw.executable===false),'EXECUTABLE')
  const insufficient=side.reduce((s,r)=>s+r.size,0n)<amount
  if(insufficient)check(raw===null,'FABRICATED_PRICE')
  const expected=diverges?'DIVERGENCE':empty?'INCOMPLETE_BOOK':insufficient?'INSUFFICIENT_DEPTH':raw?'OK':'PRECISION'
  check(ref.reason===expected,'VWAP_VERDICT')
  if(ref.reason==='OK')check(ref.price===raw.price&&ref.price>0n&&ref.until>now,'VWAP_VALUE')
  else check(ref.price===undefined&&ref.until===0,'UNSAFE_PRICE')
  return ref.reason
 }
 return {depth,sourceGap:x.sourceGap,basis:status.basis,accountMatched:x.matched,
  vwapBuy:vwap(true),vwapSell:vwap(false),ageMs:now-Math.min(x.started,x.stamp,x.book.time,x.external.time)}
}
async function run(lab,out,seriesFile){
 const planned=seriesFile?20:1,observations=[],until={mainnet:0,testnet:0}
 const record=x=>{
  if(seriesFile)fs.appendFileSync(seriesFile,JSON.stringify(x)+'\n',{mode:0o600})
  if(x.type==='point')observations.push(x)
  else if(seriesFile)console.log('WINDOW_2312A '+JSON.stringify(x))
 }
 const began=Date.now()
 record({type:'start',utc:new Date(began).toISOString(),planned,run:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT})
 const root=fs.realpathSync(lab),dir=fs.mkdtempSync(path.join(root,'public-site-'))
 const pack=fs.realpathSync(out),is=f=>fs.existsSync(path.join(pack,f))
 const infra=is('infrastructure/capacity.json')?path.join(pack,'infrastructure'):pack
 const site=is('site/index.mjs')?path.join(pack,'site'):is('index.mjs')?pack:path.resolve(pack,'../site')
 const get=(dir,name)=>fs.readFileSync(path.join(dir,name),'utf8')
 const built=compile()
 for(const name of ['capacity.mjs','capacity.json','history-reader.mjs'])check(get(infra,name)===built[name],'BUILD_DRIFT')
 const index=get(site,'index.mjs')
 check(index===get(__dirname,'app.mjs'),'RELAY_DRIFT')
 const rows={}
 for(const [k,p] of Object.entries(projects().scopes))rows[k]=await spec(p)
 require('../audit/compat.cjs').configure(root,dir,true)
 const {Miniflare,Log,LogLevel,Response}=require('miniflare')
 const opts={host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,log:new Log(LogLevel.NONE)}
 const js=(path,contents)=>({type:'ESModule',path,contents})
 const date='2026-12-26'
 let closing=false,violations=0,ledger,web,visualSuppressed=0,granted=0,acked=0,sent=0
 const stop=new AbortController(),active=new Map(),seen=new Set(),fail=[]
 const deny=(why='OUTBOUND')=>{
  violations++
  fail.push(why)
  stop.abort()
  return new Response(null,{status:403})
 }
 try{
  ledger=new Miniflare({...opts,durableObjectsPersist:path.join(dir,'budget'),workers:[
   {name:'meter',compatibilityDate:date,bindings:{READ_LIMITS:shared},
    modules:[js('meter.mjs',built['capacity.mjs'])],outboundService:()=>deny(),
    durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}}]})
  const meter=await ledger.getWorker('meter')
  const gate=async req=>{
   try{
    check(req.method==='POST'&&req.url==='https://capacity.invalid/read','METER_ROUTE')
    const x=await req.json()
    check(/^HYPER_(?:INFO|EVM)(?:_TEST)?$/.test(x.source)&&/^[a-f0-9-]{36}$/.test(x.id),'METER_SCOPE')
    if(x.op==='start'){
     check(!closing&&!stop.signal.aborted&&!seen.has(x.id)&&seen.size<16*planned&&x.weight===1&&!x.candle&&
      (x.source.startsWith('HYPER_INFO')?[2,20]:[1]).includes(x.units)&&
      x.rank===2,'METER_START')
     seen.add(x.id)
    }else check(x.op==='release'&&active.get(x.id)?.source===x.source||
     x.op==='cancel'&&seen.has(x.id)&&!active.has(x.id),'METER_CLOSE')
    const result=await meter.fetch(req.url,{method:'POST',body:JSON.stringify(x)})
    check(result.status===200,'METER_TRANSPORT')
    const y=await result.json()
    if(x.op==='start'){
     if(y.admit){active.set(x.id,{source:x.source,units:x.units,used:false});granted++}
     else fail.push('DENIED_'+(reason({message:y.why})))
    }else{
     check(y.closed===true,'LEASE_ACK')
     if(x.op==='release'){active.delete(x.id);acked++}
    }
    return Response.json(y)
   }catch(e){return deny(reason(e))}
  }
  const wire=async req=>{
   // Optional visual benchmark is outside this test's two RPC families.
   if(req.method==='GET'&&req.url==='https://api.coingecko.com/api/v3/simple/price?ids=hyperliquid&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true'){
    visualSuppressed++;return new Response(null,{status:403})
   }
   let row,body,tag
   try{
    check(!closing&&!stop.signal.aborted,'CLOSED')
    row=Object.values(rows).find(({p})=>{
     const x=profiles[p.network]
     return req.url===x.network.infoURL||req.url===x.hyper.rpcURL
    })
    check(row,'ORIGIN')
    body=await req.text()
    check(body.length<=16384,'REQUEST_SIZE')
    tag=authorize(row,req,body)
    const token=[...active.values()].find(x=>x.source===tag.source&&x.units===tag.units&&!x.used)
    check(token,'UNMETERED')
    token.used=true
   }catch(e){return deny(reason(e))}
   const t=performance.now(),item={method:tag.m,units:tag.units,status:0}
   row.rpc.push(item);sent++
   try{
    const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(7500)])
    const res=await fetch(req.url,{method:'POST',body,headers:{'Content-Type':'application/json'},
     credentials:'omit',redirect:'manual',signal})
    item.status=res.status
    const hint=res.headers.get('Retry-After')
    if(res.status!==200||hint){
     item.failed=true
     await res.body?.cancel()
     return new Response(null,{status:res.status>=400?res.status:503,headers:hint?{'Retry-After':hint}:{}})
    }
    const bytes=await bodyOf(res)
    if(tag.m==='eth_call'){
     const v=JSON.parse(bytes)
     const result=v.result
     if(v.id===JSON.parse(body).id&&typeof result==='string'&&/^0x[a-f0-9]{64}/i.test(result))
      row.height='0x'+(BigInt(result.slice(0,66))-1n).toString(16)
    }
    return new Response(bytes,{headers:{'Content-Type':'application/json'}})
   }catch{item.failed=true;return new Response(null,{status:503})}
   finally{item.ms=elapsed(t)}
  }
  web=new Miniflare({...opts,durableObjectsPersist:path.join(dir,'public'),workers:[
   {name:'site',compatibilityDate:date,modules:[js('index.mjs',index),js('candidate.mjs',get(site,'candidate.mjs'))],
    serviceBindings:{PUBLIC_READ:'publicread'},outboundService:()=>deny('SITE_EGRESS')},
   {name:'publicread',compatibilityDate:date,modules:[js('reader.mjs',built['history-reader.mjs'])],
    durableObjects:{PUBLIC_WINDOWS:{className:'PublicWindows',useSQLite:true}},
    serviceBindings:{RPC_CAPACITY:gate},outboundService:wire}]})
  const client=await web.getWorker('site')
  let nextStart=0
  for(let pass=0;pass<planned;pass++){
   if(pass){
    if(violations||active.size||stop.signal.aborted)break
    await wait(Math.max(0,nextStart-Date.now()))
    for(const [key,row] of Object.entries(rows))rows[key]=await spec(row.p)
   }
   nextStart=Date.now()+31000
   const from=Date.now(),prev=sent,firstIssue=fail.length,publicRead={}
   if(seriesFile){
    for(const key of ['mainnet','testnet']){
     if(Date.now()<until[key]){publicRead[key]={start:Date.now(),network:key,indicative:'BACKOFF'};continue}
     const v=publicRead[key]=await require('../published-depth.cjs').sample(key,true)
     if(v.wait||v.blocked)until[key]=v.blocked?Number.MAX_SAFE_INTEGER:Math.min(Number.MAX_SAFE_INTEGER,Date.now()+v.wait)
    }
   }
  for(const key of ['testnet','mainnet']){
   if(violations)break
   const row=rows[key],start=performance.now()
   try{
    const res=await client.fetch(app+'/api/v5/live?network='+key)
    row.status=res.status
    const data=await res.json()
    row.ms=elapsed(start)
    check(res.status===200,'SITE_HTTP_'+res.status)
    const decodeAt=performance.now()
    row.result=verdict(row,data)
    row.result.bothChecksMs=Math.ceil(performance.now()-decodeAt)
    // A hit must use exactly the same observation, with no extra RPC.
    // Skip expired reads and flag non-reusable data separately.
    if(row.ms<2300&&Date.now()-data.tape.started<2700){
     const next=performance.now(),count=sent
     const again=await client.fetch(app+'/api/v5/live?network='+key)
     const cached=await again.json()
     check(again.status===200&&sent===count&&JSON.stringify(data)===JSON.stringify(cached),'CACHE_MISS')
     verdict(row,cached)
     row.result.reusedBookMs=Math.ceil(performance.now()-next)
    }else row.result.reusedBookMs=null
   }catch(e){row.error=reason(e);fail.push(row.error)}
   finally{row.ms??=elapsed(start)}
  }
  // Without dedicated archive credentials a live read must not trigger R3.
  // Drain all leases before closing either worker. Never retry a provider call.
  await wait(350)
  for(let i=0;i<190&&active.size;i++)await wait(50)
  for(const [network,row] of Object.entries(rows)){
   const {status,ms,error,result,rpc}=row
   if(rpc.some(x=>x.failed||x.status!==200))fail.push('UPSTREAM_HTTP')
   if(result&&rpc.filter(x=>x.units!==120).length!==8)fail.push('INCOMPLETE_TRACE')
   if(!seriesFile)log({network,status,ms,error,result,rpc})
   record({type:'point',pass,from,network,status,ms,error,result,rpc,preview:publicRead[network],
    unclosed:active.size,sent:sent-prev,issues:fail.slice(firstIssue)})
   if(seriesFile)console.log('SAMPLE_2312A '+JSON.stringify({pass,from,network,status,ms,error,result,preview:publicRead[network]}))
  }
  }
  closing=true
  if(seriesFile)for(const network of ['mainnet','testnet']){
   const rr=observations.filter(v=>v.network===network)
   const p95=list=>{
    const v=list.filter(x=>Number.isFinite(x)).sort((a,b)=>a-b)
    return {n:v.length,ms:v[Math.ceil(v.length*.95)-1]??null}
   }
   const both=rr.filter(x=>x.result?.vwapBuy==='OK'&&x.result?.vwapSell==='OK'&&!x.error).length
   const displayed=rr.filter(x=>x.preview.indicative==='OK').length
   record({type:'summary',network,planned,actual:rr.length,first:rr[0]?.from,last:rr.at(-1)?.from,
     packageBooks:both,previewBooks:rr.filter(x=>x.preview.sell==='OK'&&x.preview.buy==='OK').length,
     indicativeBoth:displayed,executableOffers:null,completeQuotes:null,
     p95:{book:p95(rr.map(x=>x.ms)),hit:p95(rr.map(x=>x.result?.reusedBookMs)),
      preview:p95(rr.map(x=>x.preview.ms)),pool:p95(rr.map(x=>x.preview.poolMs)),joined:p95(rr.map(x=>x.preview.totalMs))},
     above10s:rr.filter(x=>x.ms>10000||x.preview.totalMs>10000).length,observedErrors:rr.filter(x=>x.error||x.preview.indicative!=='OK').length})
   if(both!==planned||displayed!==planned)process.exitCode=1
  }
  const totals={sent,granted,acked,unclosed:active.size,violations,visualSuppressed,failures:[...new Set(fail)],financialWrites:0}
  log(totals)
  record({type:'finish',...totals})
  check(!fail.length&&!violations&&!active.size&&granted===acked&&acked===sent&&sent===16*planned&&
   Object.values(rows).every(x=>x.result),'PUBLIC_READ_INCOMPLETE')
 }finally{
  closing=true;stop.abort()
  try{if(web)await web.dispose()}finally{if(ledger)await ledger.dispose()}
 }
}
module.exports={run,verdict,authorize}
if(require.main===module)run(...process.argv.slice(2)).catch(e=>{
 log({stop:reason(e),line:e.stack?.match(/capacity-live\.cjs:(\d+)/)?.[1]})
 process.exitCode=1
})
