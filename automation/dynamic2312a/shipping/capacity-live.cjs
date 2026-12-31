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
// Single-run public reserve verification. Use only the selected deployment,
// the original release checkpoint and the two designated R2 providers.
function poolSpec(network,pack,prior=false){
 const p=pack.plans[network],{art}=pack
 const {Interface,id}=require('../../../vault/node_modules/ethers')
 const r=require('../../v5/releases234.cjs').pinned(p.chain,p)
 const T=require('../../v5/tokens23.cjs').resolve(p.chain)
 const source=network==='mainnet'?'PUBLICNODE':'KINETIQ_TEST'
 const allowed=require('../audit/meter.cjs').providers
 const origins=network==='mainnet'&&!prior?['PUBLICNODE','DRPC','KINETIQ']:[source]
 const origin=allowed[source]
 const arb=require('../../v5/anchor233.cjs').address
 const key=(a,v)=>a.toLowerCase()+'/'+v
 const getters=new Set(),portfolio=new Set(),group=new Set()
 const owners=[p.roles.account,p.roles.treasury]
 const abi=new Interface([
  'function aggregate((address target,bytes callData)[])',
  'function tryAggregate(bool,(address target,bytes callData)[])',
  'function getChainId()','function getCurrentBlockTimestamp()',
  'function getEthBalance(address)','function balanceOf(address)',
  'function ledger(address)','function available(address)','function reconcile(address)'])
 for(const [a,v] of [[p.amm,art.AtomicAMM],[p.mandate,art.AtomicMandate]]){
  new Interface(v.abi).forEachFunction(f=>{
   if(f.constant&&!f.inputs.length)group.add(key(a,f.selector))
  })
 }
 for(const t of p.tokens){
  for(const name of ['ledger','available','reconcile'])portfolio.add(key(p.amm,abi.encodeFunctionData(name,[t])))
  for(const a of owners)portfolio.add(key(t,abi.encodeFunctionData('balanceOf',[a])))
 }
 for(const a of owners)portfolio.add(key(address,abi.encodeFunctionData('getEthBalance',[a])))
 for(const name of ['getChainId','getCurrentBlockTimestamp']){
  const k=key(address,abi.encodeFunctionData(name))
  portfolio.add(k);group.add(k)
 }
 getters.add(key(p.proofs,id('vault()').slice(0,10)))
 getters.add(key(T.beacon,'0x5c60da1b'))
 for(const name of ['arbBlockNumber()','arbChainID()','arbOSVersion()'])getters.add(key(arb,id(name).slice(0,10)))
 const contracts=[p.amm,p.mandate,p.proofs,...p.tokens,...Object.keys(T.code),address].map(x=>x.toLowerCase())
 const slots=[key(p.tokens[0],T.wrapSlot),key(p.tokens[1],T.beaconSlot)]
 const entry=r.history[7],tx=r.hashes[7]
 check(tx===entry.tx&&origin&&entry.hash,'POOL_RELEASE')
 const row={p,origin,origins,source,pinned:new Set(),chains:new Set(),rpc:[],ids:new Set(),counts:{},starts:0,weight:0,acks:0,
  codes:new Set(),slots:new Set(),status:0,entry,tx,contracts}
 function call(arg){
  check(Object.keys(arg).sort().join('/')==='data/to'&&typeof arg.to==='string'&&
   typeof arg.data==='string'&&/^0x(?:[0-9a-f]{2}){4,}$/i.test(arg.data),'POOL_CALL')
  const k=key(arg.to,arg.data)
  if(getters.has(k)||portfolio.has(k)||group.has(k))return
  if(k===key(arb,id('arbBlockHash(uint256)').slice(0,10)+(BigInt(row.head.number)-1n).toString(16).padStart(64,'0')))return
  check(arg.to.toLowerCase()===address.toLowerCase(),'POOL_TARGET')
  const decoded=abi.parseTransaction({data:arg.data})
  check(decoded&&['aggregate','tryAggregate'].includes(decoded.name)&&
   abi.encodeFunctionData(decoded.name,decoded.args)===arg.data,'POOL_ENCODING')
  const small=decoded.name==='tryAggregate'
  const list=decoded.args[small?1:0]
  check((!small||decoded.args[0]===false)&&list.length>2&&list.length<=(small?14:66)&&
   list.every(([to,data])=>(small?portfolio:group).has(key(to,data))),'POOL_GETTERS')
 }
 row.authorize=(req,body)=>{
  const lane=origins.find(k=>allowed[k]===req.url)
  check(lane&&req.method==='POST'&&!req.headers.has('Authorization')&&!req.headers.has('Cookie')&&
   body.length<=65536&&row.rpc.length<22,'POOL_EGRESS')
  const raw=JSON.parse(body),jobs=[].concat(raw)
  check(jobs.length>0&&jobs.length<=3&&JSON.stringify(raw)===body,'POOL_BATCH')
  for(const q of jobs){
   const {method:m,params:a,id}=q
   check(Object.keys(q).sort().join('/')==='id/jsonrpc/method/params'&&q.jsonrpc==='2.0'&&
    Number.isSafeInteger(id)&&id>0&&!row.ids.has(id)&&Array.isArray(a),'POOL_REQUEST')
   row.ids.add(id)
   const [x,y]=a,h=row.head?.number
   if(lane!==source){
    check(h,'POOL_PIN')
    if(!row.pinned.has(lane)){
     check(jobs.length===3&&jobs[0].method==='eth_chainId'&&
      jobs[1].method==='eth_getBlockByNumber'&&jobs[1].params[0]===h,'POOL_PIN')
    }
    if(row.pinned.has(lane)||q===jobs[2]){
     if(lane==='KINETIQ')check(m==='eth_getCode','POOL_LANE')
     else check(m==='eth_getTransactionByHash'||m==='eth_getTransactionReceipt'||
       m==='eth_getBlockByNumber'||m==='eth_call'&&x?.to===arb,'POOL_LANE')
    }
   }
   if(m==='eth_chainId')check(a.length===0,'POOL_CHAIN')
   else if(m==='eth_getBlockByNumber'){
    const heights=['latest','finalized','0x'+entry.height.toString(16)]
    if(h)heights.push(h,'0x'+(BigInt(h)-1n).toString(16))
    if(row.final)heights.push(row.final.number)
    check(a.length===2&&y===false&&heights.includes(x),'POOL_BLOCK')
   }else if(m==='eth_getTransactionReceipt'||m==='eth_getTransactionByHash')
    check(a.length===1&&x===tx,'POOL_DEPLOYMENT')
   else{
    check(h&&a.at(-1)===h,'POOL_CHECKPOINT')
    if(m==='eth_getStorageAt'){
     check(a.length===3&&slots.includes(key(x,y)),'POOL_STORAGE')
     row.slots.add(key(x,y))
    }else{
     check(a.length===2,'POOL_INPUT')
     if(m==='eth_getCode'){
      check(contracts.includes(x.toLowerCase()),'POOL_CODE')
      row.codes.add(x.toLowerCase())
     }else if(m==='eth_getBalance')check(owners.includes(x),'POOL_BALANCE')
     else{check(m==='eth_call','POOL_METHOD');call(x)}
    }
   }
   row.counts[m]=(row.counts[m]||0)+1
  }
  return {source:lane,units:jobs.length,jobs,m:jobs.map(q=>q.method).join('/'),batched:Array.isArray(raw)}
 }
 return row
}
function poolReply(row,tag,bytes){
 const value=JSON.parse(bytes),list=[].concat(value)
 check(Array.isArray(value)===tag.batched&&list.length===tag.jobs.length,'POOL_ENVELOPE')
 for(const q of tag.jobs){
  const match=list.filter(x=>x?.id===q.id)
  check(match.length===1&&match[0].jsonrpc==='2.0'&&
   Object.hasOwn(match[0],'result')!==Object.hasOwn(match[0],'error'),'POOL_RESPONSE')
  if('error' in match[0]){
   check(Number.isInteger(match[0].error?.code),'POOL_ERROR')
   tag.rpcError=true
   continue
  }
  const v=match[0].result
  check(v!=null,'POOL_RESPONSE')
  if(q.method==='eth_chainId'){check(BigInt(v)===BigInt(row.p.chain),'POOL_CHAIN');row.chains.add(tag.source)}
  if(q.method==='eth_getBlockByNumber'){
   const target=q.params[0]
   check(/^0x[0-9a-f]+$/i.test(v.number)&&/^0x[0-9a-f]{64}$/i.test(v.hash)&&BigInt(v.hash)>0n,'POOL_HEADER')
   if(target==='latest'||target==='finalized'){
    const k=target==='latest'?'head':'final'
    check(!row[k]||row[k].hash===v.hash,'POOL_CHANGED')
    row[k]={number:v.number,hash:v.hash,stamp:Number(BigInt(v.timestamp))*1000}
   }else{
    check(v.number===target,'POOL_HEIGHT')
    if(target===row.head?.number){check(row.head.hash===v.hash,'POOL_CHANGED');row.pinned.add(tag.source)}
    if(target===row.final?.number)check(row.final.hash===v.hash,'POOL_FINALITY')
    if(BigInt(target)===BigInt(row.entry.height))check(v.hash===row.entry.hash,'POOL_ARCHIVE')
   }
  }
  if(q.method==='eth_getTransactionReceipt'||q.method==='eth_getTransactionByHash')
   check((q.method==='eth_getTransactionReceipt'?v.transactionHash:v.hash)===row.tx&&
    v.blockHash===row.entry.hash&&Number(BigInt(v.blockNumber))===row.entry.height,'POOL_TRANSACTION')
 }
}
function poolVerdict(row,data){
 const {p,counts,head,final}=row
 const config={key:p.network,chain:p.chain,wrapped:p.tokens[0],usdc:p.tokens[1]}
 const now=Date.now()
 const parsed=require('../../../vault/market234.cjs').projection(config,data,now)
 check(!data.error&&head&&final&&parsed.hash===head.hash&&BigInt(parsed.height)===BigInt(head.number)&&
  parsed.stamp===head.stamp&&now-parsed.stamp<15000&&parsed.finalized.hash===final.hash&&
  BigInt(parsed.finalized.height)===BigInt(final.number)&&BigInt(final.number)>=BigInt(row.entry.height)&&
  BigInt(final.number)<=BigInt(head.number),'POOL_FRESHNESS')
 check(counts.eth_chainId===row.origins.length&&row.origins.every(k=>row.chains.has(k)&&row.pinned.has(k))&&
  counts.eth_getTransactionReceipt===1&&counts.eth_getTransactionByHash===1&&
  counts.eth_getBlockByNumber>=5&&counts.eth_call>=4&&row.codes.size===row.contracts.length&&
  row.slots.size===2&&row.ids.size===row.weight,'POOL_INCOMPLETE')
 return {verified:true,paused:parsed.paused,ageMs:now-parsed.stamp}
}
async function run(lab,out,seriesFile,integrated,baseline){
 const compare=!!baseline
 check(!compare||integrated==='integrated'&&seriesFile,'SCOPE')
 const prolonged=integrated==='integrated'
 check(!integrated||prolonged&&seriesFile,'SCOPE')
 const planned=seriesFile?20:1,observations=[],until={mainnet:0,testnet:0}
 const pools=[],controls=[],published=[]
 const record=x=>{
  if(seriesFile)fs.appendFileSync(seriesFile,JSON.stringify(x)+'\n',{mode:0o600})
  if(x.type==='point')observations.push(x)
  else if(x.type==='control'||x.type==='preview'){
   ;(x.type==='control'?controls:published).push(x)
   console.log('COMPARISON_2312A '+JSON.stringify({...x,rpc:undefined,counts:undefined}))
  }
  else if(x.type==='pool'){pools.push(x);console.log('POOL_2312A '+JSON.stringify({...x,rpc:undefined,counts:undefined}))}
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
 let closing=false,violations=0,ledger,web,priorWeb,visualSuppressed=0,granted=0,acked=0,sent=0
 let pool=null,poolSent=0,poolPassed=0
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
    const reserve=pool&&pool.origins.includes(x.source)?pool:null
    check((reserve||!pool&&/^HYPER_(?:INFO|EVM)(?:_TEST)?$/.test(x.source))&&/^[a-f0-9-]{36}$/.test(x.id),'METER_SCOPE')
    if(x.op==='start'){
     if(reserve){
      check((!seriesFile||prolonged)&&!closing&&!stop.signal.aborted&&!seen.has(x.id)&&x.rank===2&&
       !x.candle&&Number.isInteger(x.weight)&&x.weight>=1&&x.weight<=3&&
       (x.units===undefined||x.units===x.weight)&&reserve.starts<22,'POOL_METER')
      reserve.starts++
      reserve.weight+=x.weight
     }else check(!closing&&!stop.signal.aborted&&!seen.has(x.id)&&seen.size<16*planned+poolSent&&x.weight===1&&!x.candle&&
      (x.source.startsWith('HYPER_INFO')?[2,20]:[1]).includes(x.units)&&
      x.rank===2,'METER_START')
     seen.add(x.id)
    }else check(x.op==='release'&&active.get(x.id)?.source===x.source||
     x.op==='cancel'&&seen.has(x.id)&&!active.has(x.id),'METER_CLOSE')
    const result=await meter.fetch(req.url,{method:'POST',body:JSON.stringify(x)})
    check(result.status===200,'METER_TRANSPORT')
    const y=await result.json()
    if(x.op==='start'){
     if(y.admit){active.set(x.id,{source:x.source,units:reserve?x.weight:x.units,used:false});granted++}
     else fail.push('DENIED_'+(reason({message:y.why})))
    }else{
     check(y.closed===true,'LEASE_ACK')
     if(x.op==='release'){
      if(reserve){if(!active.get(x.id)?.used)fail.push('POOL_UNUSED');reserve.acks++}
      active.delete(x.id);acked++
     }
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
    row=pool||Object.values(rows).find(({p})=>{
     const x=profiles[p.network]
     return req.url===x.network.infoURL||req.url===x.hyper.rpcURL
    })
    check(row,'ORIGIN')
    body=await req.text()
    if(pool)tag=row.authorize(req,body)
    else{
     check(body.length<=16384,'REQUEST_SIZE')
     tag=authorize(row,req,body)
    }
    const token=[...active.values()].find(x=>x.source===tag.source&&x.units===tag.units&&!x.used)
    check(token,'UNMETERED')
    token.used=true
   }catch(e){return deny(reason(e))}
   const t=performance.now(),item={source:tag.source,method:tag.m,units:tag.units,status:0}
   row.rpc.push(item);sent++
   if(tag.jobs)poolSent++
   try{
    const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(7500)])
    const res=await fetch(req.url,{method:'POST',body,headers:{'Content-Type':'application/json'},
     credentials:'omit',redirect:'manual',signal})
    item.status=res.status
    const hint=res.headers.get('Retry-After')
    if(res.status!==200||hint||tag.jobs&&hint!==null){
     item.failed=true
     await res.body?.cancel()
     return new Response(null,{status:res.status>=400?res.status:503,headers:hint?{'Retry-After':hint}:{}})
    }
    const bytes=await bodyOf(res)
    if(tag.jobs){
     poolReply(row,tag,bytes)
     if(tag.rpcError){item.failed=true;item.error='POOL_RPC_ERROR'}
    }
    else if(tag.m==='eth_call'){
     const v=JSON.parse(bytes)
     const result=v.result
     if(v.id===JSON.parse(body).id&&typeof result==='string'&&/^0x[a-f0-9]{64}/i.test(result))
      row.height='0x'+(BigInt(result.slice(0,66))-1n).toString(16)
    }
    return new Response(bytes,{headers:{'Content-Type':'application/json'}})
   }catch(e){
    item.failed=true
    if(tag.jobs)item.error=reason(e)
    return new Response(null,{status:503})
   }
   finally{item.ms=elapsed(t)}
  }
  web=new Miniflare({...opts,durableObjectsPersist:path.join(dir,'public'),workers:[
   {name:'site',compatibilityDate:date,modules:[js('index.mjs',index),js('candidate.mjs',get(site,'candidate.mjs'))],
    serviceBindings:{PUBLIC_READ:'publicread'},outboundService:()=>deny('SITE_EGRESS')},
   {name:'publicread',compatibilityDate:date,modules:[js('reader.mjs',built['history-reader.mjs'])],
    durableObjects:{PUBLIC_WINDOWS:{className:'PublicWindows',useSQLite:true}},
    serviceBindings:{RPC_CAPACITY:gate},outboundService:wire}]})
  const client=await web.getWorker('site')
  let priorClient,nextStart=0,previewUntil=0
  if(compare){
   // Unmodified 3e588a3 from the independently pinned archive. Both
   // isolates get the same request, runner, meter, ACL and budget. No
   // cross-build cache and no concurrent access to the same RPC quota.
   const prev=fs.realpathSync(baseline)
   const priorSite=path.join(prev,'site'),priorInfra=path.join(prev,'infrastructure')
   check(require(path.join(prev,'release.json')).commit==='3e588a3ce1fd86ec48222b1b3e80d2b189356775'&&
    get(priorSite,'index.mjs')===index&&get(priorInfra,'capacity.mjs')===built['capacity.mjs'],'BASELINE_PIN')
   priorWeb=new Miniflare({...opts,durableObjectsPersist:path.join(dir,'previous'),workers:[
    {name:'site',compatibilityDate:date,modules:[js('index.mjs',index),js('candidate.mjs',get(priorSite,'candidate.mjs'))],
     serviceBindings:{PUBLIC_READ:'publicread'},outboundService:()=>deny('SITE_EGRESS')},
    {name:'publicread',compatibilityDate:date,modules:[js('reader.mjs',get(priorInfra,'history-reader.mjs'))],
     durableObjects:{PUBLIC_WINDOWS:{className:'PublicWindows',useSQLite:true}},
     serviceBindings:{RPC_CAPACITY:gate},outboundService:wire}]})
   priorClient=await priorWeb.getWorker('site')
  }
  for(let pass=0;pass<planned;pass++){
   if(pass){
    if(violations||active.size||stop.signal.aborted)break
    await wait(Math.max(0,nextStart-Date.now()))
    for(const [key,row] of Object.entries(rows))rows[key]=await spec(row.p)
   }
   nextStart=Date.now()+31000
   const from=Date.now(),prev=sent,firstIssue=fail.length,publicRead={}
   if(seriesFile&&!prolonged){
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
  if(!seriesFile||prolonged){
   const inputs=require('../../v5/runtime234.cjs').reader()
   // Keep both networks separate from the rolling market observation
   // series. Each provider keeps its own public-class credits.
   const order=compare?(pass%2?['control','mainnet']:['mainnet','control']):['mainnet']
   let online
   for(const target of ['testnet',...order]){
    const control=target==='control',network=control?'mainnet':target
    if(compare&&network==='mainnet'&&target===order[1])await wait(1150)
    if(compare&&target==='mainnet'){
     online=Date.now()<previewUntil?Promise.resolve({from:Date.now(),status:0,error:'BACKOFF',ms:null}):
      require('../published-depth.cjs').poolMainnet()
    }
    const r=poolSpec(network,inputs,control),at=performance.now(),started=Date.now()
    pool=r
    try{
     check(!violations&&!active.size&&!stop.signal.aborted,'POOL_CLOSED')
     const remaining=from+73000-Date.now()
     check(remaining>500,'POOL_DEADLINE')
     const res=await (control?priorClient:client).fetch(app+'/api/v5/pool?network='+network,{
      method:'GET',redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(Math.min(15800,remaining))})
     r.status=res.status
     const data=await res.json()
     r.ms=elapsed(at)
     check(res.status===200&&!res.headers.has('Retry-After'),'POOL_HTTP_'+res.status)
     r.result=poolVerdict(r,data)
    }catch(e){r.error=reason(e);fail.push(r.error)}
    finally{
     r.ms??=elapsed(at)
     for(let i=0;i<80&&active.size&&Date.now()<from+77000;i++)await wait(50)
     const {status,ms,error,result,rpc,source,weight,starts,acks,counts}=r
     if(active.size||!starts||starts!==acks||acks!==rpc.length||weight!==r.ids.size||
        rpc.some(x=>x.failed||x.status!==200))fail.push('POOL_TRACE')
     else if(result)poolPassed++
     const point={type:control?'control':'pool',pass,from:started,network,path:'pool',source,status,ms,error,result,starts,weight,acks,counts,rpc,unclosed:active.size}
     if(prolonged)record(point)
     else log(point)
     pool=null
    }
   }
   if(online){
    const v=await online
    previewUntil=v.blocked?Number.MAX_SAFE_INTEGER:Math.min(Number.MAX_SAFE_INTEGER,Date.now()+(v.wait||0))
    record({type:'preview',pass,network:'mainnet',...v})
   }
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
   if(prolonged){
    if(compare&&network==='mainnet'){
     const metrics=list=>{
      const good=list.filter(x=>!x.error&&x.status===200&&x.result?.verified)
      return {n:list.length,ok:good.length,p95All:p95(list.map(x=>x.ms)),p95OK:p95(good.map(x=>x.ms)),
       above10s:list.filter(x=>x.ms>10000).length}
     }
     const candidate=pools.filter(x=>x.network==='mainnet')
     const paired=candidate.filter(x=>!x.error&&x.result?.verified&&controls.some(c=>c.pass===x.pass&&!c.error&&c.result?.verified))
     const before=controls.filter(x=>paired.some(y=>y.pass===x.pass))
     record({type:'comparison',network,planned,original:metrics(controls),candidate:metrics(candidate),
      paired:{n:paired.length,original:p95(before.map(x=>x.ms)),candidate:p95(paired.map(x=>x.ms))},
      previewIndicative:published.filter(x=>x.indicative==='OK').length,
      previewJoined:p95(published.map(x=>x.joinedMs)),previewOver10s:published.filter(x=>x.joinedMs>10000).length,
      preview:metrics(published),previewUpstream:metrics(published.filter(x=>x.source==='upstream'))})
     if(paired.length!==planned||p95(paired.map(x=>x.ms)).ms>p95(before.map(x=>x.ms)).ms||
      published.length!==planned||published.some(x=>x.error||!x.result?.verified||x.indicative!=='OK'))process.exitCode=1
    }
    const pp=pools.filter(x=>x.network===network)
    const passed=pp.filter(x=>x.result?.verified&&x.status===200&&!x.error&&!x.unclosed&&x.starts===x.acks&&x.acks>0)
    record({type:'assembly',network,planned,bookReads:rr.length,bilateral:both,
      poolReads:pp.length,verifiedPool:passed.length,paused:passed.filter(x=>x.result.paused).length,
      above10s:pp.filter(x=>x.ms>10000).length,p95:{pool:p95(pp.map(x=>x.ms)),book:p95(rr.map(x=>x.ms)),
       hit:p95(rr.map(x=>x.result?.reusedBookMs))},offers:null,complete:null})
    if(both!==planned||passed.length!==planned)process.exitCode=1
    continue
   }
   const displayed=rr.filter(x=>x.preview.indicative==='OK').length
   record({type:'summary',network,planned,actual:rr.length,first:rr[0]?.from,last:rr.at(-1)?.from,
     packageBooks:both,previewBooks:rr.filter(x=>x.preview.sell==='OK'&&x.preview.buy==='OK').length,
     indicativeBoth:displayed,executableOffers:null,completeQuotes:null,
     p95:{book:p95(rr.map(x=>x.ms)),hit:p95(rr.map(x=>x.result?.reusedBookMs)),
      preview:p95(rr.map(x=>x.preview.ms)),pool:p95(rr.map(x=>x.preview.poolMs)),joined:p95(rr.map(x=>x.preview.totalMs))},
     above10s:rr.filter(x=>x.ms>10000||x.preview.totalMs>10000).length,observedErrors:rr.filter(x=>x.error||x.preview.indicative!=='OK').length})
   if(both!==planned||displayed!==planned)process.exitCode=1
  }
  const totals={sent,granted,acked,poolPassed,unclosed:active.size,violations,visualSuppressed,failures:[...new Set(fail)],financialWrites:0}
  log(totals)
  record({type:'finish',...totals})
  check(!fail.length&&!violations&&!active.size&&granted===acked&&acked===sent&&sent===16*planned+poolSent&&(seriesFile&&!prolonged||poolPassed===planned*(compare?3:2))&&
   Object.values(rows).every(x=>x.result),'PUBLIC_READ_INCOMPLETE')
 }finally{
  closing=true;stop.abort()
  try{await Promise.all([web?.dispose(),priorWeb?.dispose()])}finally{if(ledger)await ledger.dispose()}
 }
}
module.exports={run,verdict,authorize,poolSpec,poolReply,poolVerdict}
if(require.main===module)run(...process.argv.slice(2)).catch(e=>{
 log({stop:reason(e),line:e.stack?.match(/capacity-live\.cjs:(\d+)/)?.[1]})
 process.exitCode=1
})
