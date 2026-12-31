'use strict'
// Public unsigned challenge of the compiled observation entries. The only
// outbound transport is the host allowlist below. No customer request,
// account input, private Worker, signing binding, wallet or external log.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const {compile}=require('./read-lanes.cjs')
const {make,decimal}=require('../lab/role-oracle.cjs')
const {bounded}=require('../lab/r0-public.cjs')
const {roles}=require('../v5/quorum23.cjs')
const {plans}=require('../v5/runtime234.cjs')
const cost=new Map(Object.entries({metaAndAssetCtxs:20,l2Book:2,candleSnapshot:21,openOrders:20,clearinghouseState:2}))
const reads=new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'])
const log=(...xs)=>process.stdout.write(xs.join(' ')+'\n')
async function run(){
 const indexOnly=process.argv[4]==='index'
 const band=indexOnly||process.argv[4]==='points'
 const network=process.argv[2],test=network==='testnet'
 a.ok(test||network==='mainnet');if(band)a.ok(test)
 const plan=plans()[network],account=plan.roles.account
 a.equal(plan.chain,test?99801:99901)
 const root=fs.realpathSync(process.argv[3])
 const {capacity,close}=await require('../lab/integrated-native.cjs').start(root,fs.mkdtempSync(path.join(root,'lanes-')))
 const {Miniflare,Response,Log,LogLevel}=require('miniflare')
 const rows=[],workers=[],suffix=test?'_TEST':'',domain=test?'hyperliquid-testnet.xyz':'hyperliquid.xyz'
 const info='HYPER_INFO'+suffix,hyper='HYPER_EVM'+suffix
 const routes=new Map([['https://api.'+domain+'/info',info],['https://rpc.'+domain+'/evm',hyper]])
 const spent={[info]:0,[hyper]:0},stopped=new Set()
 let mf,cutoff
 try{
  for(const role of roles){
   const index=rows.length,name='r'+index
   const ref=make(network,account),pending=new Map(),seen=new Set()
   const row={role,ref,pending,open:0,ack:0,denied:0,sent:0,bad:0,http:0,minutes:new Set(),types:new Set(),methods:new Set()}
   rows.push(row)
   const reject=()=>{row.bad++;return new Response(null,{status:403})}
   const meter=async req=>{
    try{
     const x=await req.json()
     a.ok([info,hyper].includes(x.source)&&req.method==='POST')
     a.equal(x.lane,role)
     if(x.op==='start'){
      a.ok(x.rank===0&&!seen.has(x.id))
      seen.add(x.id)
     }else a.ok(x.op==='release'&&pending.get(x.id)?.source===x.source)
     const r=await capacity.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(x)})
     a.equal(r.status,200)
     const y=await r.json()
     if(x.op==='start'){
      if(y.admit===true){pending.set(x.id,x);row.open++}
      else row.denied++
     }else{
      a.equal(y.closed,true)
      pending.delete(x.id);row.ack++
     }
     return Response.json(y)
    }catch{return reject()}
   }
   const outboundService=async req=>{
    try{
     const source=routes.get(req.url)
     a.ok(source&&!stopped.has(source)&&req.method==='POST'&&!req.headers.has('authorization')&&!req.headers.has('cookie'))
     const body=await req.text()
     a.ok(body.length<=524288)
     const b=JSON.parse(body),batch=[].concat(b),units=source===info?cost.get(b.type):batch.length
     if(source===info){
      a.ok(units)
      if(['clearinghouseState','openOrders'].includes(b.type))a.equal(b.user,account)
      if(b.type==='l2Book')a.equal(b.coin,'HYPE')
      if(b.type==='candleSnapshot'){
       const q=b.req
       a.ok(q.coin==='HYPE'&&q.interval==='1m'&&q.endTime+1===Math.floor(Date.now()/60000)*60000)
       a.ok(q.endTime+1-q.startTime===360000||test&&q.endTime+1-q.startTime===900000)
      }
      row.types.add(b.type)
     }else{
      a.ok(units>0&&units<=8&&batch.every(x=>x.jsonrpc==='2.0'&&reads.has(x.method)))
      for(const m of batch)row.methods.add(m.method)
     }
     const permit=[...pending.values()].find(x=>!x.sent&&x.source===source&&x.units===units&&x.weight===batch.length&&!!x.candle===(b.type==='candleSnapshot'))
     a.ok(permit)
     permit.sent=true
     spent[source]+=units
     a.ok(spent[source]<=(source===info?344:32))
     row.sent++
     const signal=AbortSignal.any([cutoff,req.signal,AbortSignal.timeout(7500)])
     const r=await fetch(req.url,{method:'POST',body,headers:{'content-type':'application/json'},signal,credentials:'omit',redirect:'error'})
     const headers={'content-type':'application/json'}
     if(r.headers.has('retry-after'))headers['retry-after']=r.headers.get('retry-after')
     if(!r.ok||r.headers.has('retry-after')){
      stopped.add(source);row.http=r.status
      await r.body?.cancel()
      return new Response(null,{status:r.ok?503:r.status,headers})
     }
     const {data,response}=await bounded(r,source===info?2097152:524288,signal)
     if(b.type==='candleSnapshot'){
      // Project the wider response onto the original window exclusively
      // for the reference checker. Preserve raw bytes for production code.
      b.req.startTime=b.req.endTime+1-360000
      for(const z of data)if(z.t>=b.req.startTime&&z.t<=b.req.endTime){
       a.ok(Number.isSafeInteger(z.n)&&z.n>0&&decimal(z.v)>0n)
       row.minutes.add(z.t)
      }
     }
     if(band){row.raw.push([b,data,Date.now()]);row.ref.capture(source===info?'INFO':'HYPER',b,data)}
     else ref.capture(source===info?'INFO':'HYPER',b,data)
     return new Response(await response.arrayBuffer(),{status:r.status,headers})
    }catch(e){
     if(/^REFERENCE_[A-Z_]+$/.test(e.message))row.reference=e.message
     return reject()
    }
   }
   if(indexOnly)row.closePage=async end=>{
    const {pipeline}=await import('../infra2312a/pipeline.mjs')
    const host='https://api.hyperliquid-testnet.xyz/info'
    const scope={fetch:(u,o)=>meter(new Request(u,o))}
    const reader=pipeline({network,role,capacity:scope,send:(u,o)=>outboundService(new Request(u,o))})
    const body=JSON.stringify({type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}})
    let partial=false
    try{
     const r=await reader.read(host,{method:'POST',body,signal:cutoff})
     a.equal(r.status,200)
     await r.body?.cancel()
    }catch(e){
     if(e.message!=='INCOMPLETE_CANDLES')throw e
     partial=true
    }
    a.ok(!cutoff.aborted&&row.raw.length===9&&row.open===49&&row.ack===row.open&&row.sent===row.ack&&
     !row.pending.size&&!row.bad&&!row.denied&&!row.http)
    const [b,raw,received]=row.raw.at(-1)
    a.ok(b.type==='candleSnapshot'&&JSON.stringify(b)===body&&partial===(row.minutes.size<6))
    return {role,end,raw,received}
   }
   const opts={compatibilityDate:'2026-12-26',compatibilityFlags:['nodejs_als']}
   workers.push({...opts,name,modules:[{type:'ESModule',path:name+'.mjs',contents:await compile(network,role)}],
    serviceBindings:{RPC_CAPACITY:meter},outboundService})
   workers.push({...opts,name:'bridge'+index,modules:[{type:'ESModule',path:'b'+index+'.mjs',
    contents:"export default {async fetch(req,env){try{return Response.json(await env.READ."+(band?'point':'observe')+"())}catch(e){return new Response(['SOURCE_IDENTITY','WRONG_CHAIN','REORG','INVALID_CONTEXT','INVALID_PRICE','UNVERIFIED_ACCOUNT','STALE_ACCOUNT','STALE_SOURCE','BYTECODE_MISMATCH','HYPER_RPC_UNAVAILABLE','CONTEXT_UNAVAILABLE','ORDERS_UNAVAILABLE','ACCOUNT_UNAVAILABLE','TIMEOUT','RPC_THROTTLED','BOOK','SPREAD','MARK_DISAGREEMENT','BAD_UNITS','SOURCE','IDENTITY','STALE','ACCOUNT','BAND','UNVERIFIED'].includes(e.message)?e.message:'SOURCE',{status:409})}}}"}],
    serviceBindings:{READ:{name,entrypoint:'Observation2312A'}},outboundService:reject})
  }
  mf=new Miniflare({host:'127.0.0.1',port:0,unsafeLocalExplorer:false,logRequests:false,log:new Log(LogLevel.NONE),workers})
  const bridges=await Promise.all(rows.map((_,i)=>mf.getWorker('bridge'+i)))
  if(band){
   const {point,cohort,risk}=require('./point-risk.cjs'),E=require('../../vault/node_modules/ethers'),abi=E.AbiCoder.defaultAbiCoder()
   const series=[],m=60000,first=Math.ceil((Date.now()+10500)/m)*m
   for(let j=0;j<6;j++){
    const end=first+j*m
    await wait(Math.max(0,end-10000-Date.now()))
    if(Date.now()>=end)throw Error('LATE')
    cutoff=AbortSignal.timeout(end-Date.now())
    // These counters are local per-sample limits. The same SQLite meter
    // and its rolling per-origin charges remain active for all six samples.
    spent[info]=spent[hyper]=0
    const all=await Promise.allSettled(rows.map(async(row,i)=>{
     a.ok(!row.pending.size)
     row.ref=make(network,account);row.raw=[]
     const before=row.ack
     await wait({witness:0,reporter:500,verifier:1050,reconciler:2800}[row.role])
     const r=await bridges[i].fetch('https://isolated.invalid/')
     if(r.status!==200)throw Error(await r.text())
     const x=await r.json(),t=x.value.t
     a.ok(x.role===row.role&&row.open===row.ack&&row.sent===row.open&&!row.pending.size&&!row.denied&&!row.bad&&!row.http&&row.ack-before===row.raw.length)
     const pointValue=point(x,end,Date.now())
     let checked=0,entries=0
     for(const [body,reply] of row.raw)for(const b of [].concat(body)){
      entries++
      const data=Array.isArray(body)?reply.find(y=>y.id===b.id):reply
      if(b.type==='metaAndAssetCtxs'){
       const z=data[1][135],k=data[0].universe[135]
       a.ok(k.name==='HYPE'&&!k.isDelisted&&k.szDecimals===2&&decimal(z.markPx)===BigInt(t.context.mark)&&decimal(z.oraclePx)===BigInt(t.context.oracle));checked|=1
      }
      if(b.type==='l2Book'){
       a.ok(data.coin==='HYPE'&&data.time===t.book.time&&decimal(data.levels[0][0].px)===BigInt(t.book.bids[0].price)&&decimal(data.levels[1][0].px)===BigInt(t.book.asks[0].price));checked|=2
      }
      if(b.method==='eth_call'){
       const [n,raw]=abi.decode(['uint256','bytes[]'],data.result)
       a.ok(raw.length===8&&n===pointValue.height+1n&&BigInt(raw[1])===998n&&raw[2]===pointValue.hash&&BigInt(raw[6])*10n**14n===BigInt(t.external.mark)&&BigInt(raw[7])*10n**14n===BigInt(t.external.oracle));checked|=4
      }
      if(b.method==='eth_getBlockByNumber'){
       a.ok(data.result.hash===pointValue.hash&&BigInt(data.result.number)===pointValue.height);checked|=8
      }
      if(b.method==='eth_getCode'){
       a.equal(E.keccak256(data.result),'0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891');checked|=16
      }
      if(b.method==='eth_chainId'){a.equal(+data.result,998);checked|=32}
      if(b.type==='clearinghouseState'){
       a.ok(data.time===pointValue.accountAt&&b.user===pointValue.user)
       const pos=data.assetPositions.filter(y=>y.position.coin==='HYPE')
       a.ok(pos.length<=1&&decimal(pos[0]?.position.szi??'0')===pointValue.position);checked|=64
      }
      if(b.type==='openOrders'){a.ok(b.user===pointValue.user&&Array.isArray(data)&&!data.length);checked|=128}
     }
     a.equal(checked,255);a.equal(entries,8)
     return pointValue
    }))
    for(const [i,v] of all.entries()){
     const r=rows[i],reason=v.reason?.message
     const code=v.status==='fulfilled'?'MATCH':["SOURCE_IDENTITY","WRONG_CHAIN","REORG","INVALID_CONTEXT","INVALID_PRICE","UNVERIFIED_ACCOUNT","STALE_ACCOUNT","STALE_SOURCE","BYTECODE_MISMATCH","HYPER_RPC_UNAVAILABLE","CONTEXT_UNAVAILABLE","ORDERS_UNAVAILABLE","ACCOUNT_UNAVAILABLE","TIMEOUT","RPC_THROTTLED","BOOK","SPREAD","MARK_DISAGREEMENT","BAD_UNITS","SOURCE","IDENTITY","STALE","ACCOUNT","BAND","UNVERIFIED"].includes(reason)?reason:'INVALID'
     try{
      const get=k=>r.raw.find(([q])=>q.type===k)?.[1]
      const z=get('metaAndAssetCtxs')[1][135],book=get('l2Book')
      const mark=decimal(z.markPx),oracle=decimal(z.oraclePx)
      const gap=(a,b)=>String(((a>b?a-b:b-a)*10000n+b-1n)/b)
      const spread=book.levels.every(l=>l.length)?gap(decimal(book.levels[1][0].px),decimal(book.levels[0][0].px)):'EMPTY'
      log('BAND_CHECK',j+1,r.role,'MARK_ORACLE_BPS='+gap(mark,oracle),'BOOK_BPS='+spread,'AGE_MS='+(Date.now()-book.time))
     }catch{}
     log('POINT',j+1,r.role,code,'R0='+r.open,'ACK='+r.ack,'BAD='+r.bad,'DENY='+r.denied)
    }
    if(indexOnly){
     // Cross-check the original packets even when the trading guard
     // refuses. No fallback into observe(), verify() or a trading path.
     a.ok(!cutoff.aborted&&rows.every(r=>!r.pending.size&&r.open===r.ack&&r.open===r.sent&&
       r.open===8*(j+1)&&!r.bad&&!r.http&&!r.denied&&r.raw.length===8))
     const samples=rows.map(r=>require('./index-risk.cjs').observe(r.raw,r.role,account,end,Date.now()))
     for(const [i,v] of samples.entries()){
      if(v.basis||v.empty)a.equal(all[i].status,'rejected')
     }
     series.push(samples)
     continue
    }
    a.ok(all.every(v=>v.status==='fulfilled')&&!cutoff.aborted)
    series.push(cohort(all.map(v=>v.value),end))
   }
   await wait(Math.max(0,first+5*m+100-Date.now()))
   if(indexOnly){
    const end=first+5*m
    a.ok(Date.now()<end+10000)
    cutoff=AbortSignal.timeout(end+14500-Date.now())
    const pages=[]
    for(const r of rows){
     if(pages.length)await wait(375)
     pages.push(await r.closePage(end))
    }
    const v=require('./sparse-risk.cjs').measure(series,pages,Date.now())
    a.ok(!v.executable&&!v.certified&&!v.candleCredit&&spent[info]===260)
    log('SPARSE_RISK','ACTUAL='+v.actual,'MISSING='+v.missing,'MASK='+v.mask,'RMS_BPS='+v.rmsUpper,
     'PEAK_BPS='+v.peak,'WITHIN_BPS='+v.within,'TRADE_BPS='+(v.tradeJump??'NA'),'STRESS_BPS='+v.floor,
     'PATHS=64 ACK=196 CREDIT=0 EXECUTABLE=0')
    const s=require('./index-risk.cjs').summarize(series,Date.now())
    log('INDEX_RISK','N=6 ROLES=4 BPS='+s.upperBps,'BASIS_VETO='+s.basis,'MISSING_SIDE='+s.empty,'CANDLES=0 CERTIFIED=0 EXECUTABLE=0')
    return
   }
   const x=risk(series)
   log('BANDS',x.method,'N=6 ROLES=4 BPS='+x.upperObservedBps,'CANDLES=0 CERTIFIED=0 EXECUTABLE=0')
   return
  }
  if(Date.now()%60000>42000)await wait(61000-Date.now()%60000)
  cutoff=AbortSignal.timeout(24000)
  const results=await Promise.allSettled(rows.map(async(row,i)=>{
   await wait({witness:0,reporter:450,verifier:900,reconciler:1550}[row.role])
   const r=await bridges[i].fetch('https://isolated.invalid/')
   a.equal(r.status,200)
   const x=await r.json()
   a.ok(x.scope==='UNSIGNED'&&x.role===row.role&&x.chain===plan.chain&&x.writes===0&&x.maySign===false&&x.certified===0)
   a.ok(Object.values(row.ref.check(x.value,Date.now())).every(Boolean))
   return x.value
  }))
  let ok=0
  for(const [i,row] of rows.entries()){
   const r=results[i]
   const balanced=row.open===row.ack&&row.sent===row.open&&!row.pending.size&&!row.denied&&!row.bad&&!row.http
   let state='UNVERIFIED'
   if(r.status==='fulfilled'&&balanced&&row.types.size===5&&row.methods.size===4&&row.minutes.size===6&&!cutoff.aborted){
    try{
     if(Object.values(row.ref.check(r.value,Date.now())).every(Boolean)){ok++;state='MATCH'}
    }catch{state='REFERENCE_EXPIRED'}
   }else if(row.reference)state=row.reference
   else if(row.http)state='HTTP_'+row.http
   else if(row.denied)state='BUDGET_DENIAL'
   else if(balanced&&row.types.size===5&&row.methods.size===4&&row.minutes.size<6)state='MISSING_INTERVALS'
   log('NATIVE_OBSERVE',network,row.role,state,'R0='+row.open,'SENT='+row.sent,'ACK='+row.ack,'DENY='+row.denied,'INVALID='+row.bad,
       'INFO='+row.types.size,'HYPER='+row.methods.size,'MINUTES='+row.minutes.size)
  }
  log('OBSERVATIONS',network,'MATCH='+ok+'/4','INFO_UNITS='+spent[info],'HYPER_UNITS='+spent[hyper],'PRIVATE=0 CERTIFIED=0')
  if(ok!==4)process.exitCode=1
  else{
   const shot=Object.fromEntries(rows.map((row,i)=>[row.role,results[i].value]))
   const first=shot.witness.t,second=shot.reconciler.t.external
   const at=Date.now()
   const ordered=BigInt(second.height)>BigInt(first.external.height)&&Math.floor(second.time/1000)>Math.floor(first.account.time/1000)
   const agree=Object.values(shot).every(({t,c})=>!t.stale&&c.end===Math.floor(at/60000)*60000&&
    [t.account.position,t.external.position].every(p=>BigInt(p)===BigInt(second.position))&&
    [t.started,t.account.time,t.external.time,t.orders.at,t.book.time,t.context.received].every(ts=>Number.isSafeInteger(ts)&&ts<=at&&at-ts<15000)&&
    ['oracle','mark'].every(k=>{const x=BigInt(t.context[k]),y=BigInt(second[k]);return (x>y?x-y:y-x)*100n<=y}))
   log('COHORT',network,'ORDERED='+Number(ordered),'CONSISTENT='+Number(agree),'UNSIGNED_ONLY')
   if(!ordered||!agree)process.exitCode=1
  }
 }finally{try{if(mf)await mf.dispose()}finally{await close()}}
}
if(require.main===module)run().catch(e=>{if(/^(?:INDEX|SPARSE)_[A-Z_]+$/.test(e.message))log(e.message);log('RUNTIME_STOP');process.exitCode=1})
