'use strict'
// Positive and negative observations of the assembled *public* read code.
// Each private binding targets a separate Worker. The same candidate
// controller owns both networks, including reservations, queues and pauses.
// No transaction endpoint, credentials, writable adapter or issuer is used.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {setTimeout:sleep}=require('node:timers/promises')
const {sha}=require('../audit/seal.cjs')
const {configure}=require('./readers-runtime.cjs')
const {start}=require('./readers-meter.cjs')
const {layout}=require('./readers.cjs')
const {providers,scope}=require('../audit/meter.cjs')
const {bounded}=require('../../lab/r0-public.cjs')
const {rpc,reconstruct,compare}=require('../private-reference.cjs')
const {make,decimal,minutes}=require('../../lab/role-oracle.cjs')
const plans=require('../../v5/runtime234.cjs').plans()
const {pinned}=require('../../v5/releases234.cjs')
const evm=new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'])
const units={l2Book:2,clearinghouseState:2,openOrders:20,metaAndAssetCtxs:20,userFillsByTime:120,candleSnapshot:21}
const label=x=>typeof x==='string'&&/^[A-Z][A-Z_0-9]{0,36}$/.test(x)?x:'CHECK'
function describe(p,source,body){
 const info=source.startsWith('HYPER_INFO')
 const hyper=source.startsWith('HYPER_EVM')
 scope(p.id-1,source)
 a.equal(info||hyper,![3,6].includes(p.id))
 if(info){
  a.ok(Object.hasOwn(units,body.type))
  const {type}=body
  if(type==='l2Book')a.deepEqual(body,{type,coin:'HYPE'})
  else if(type==='metaAndAssetCtxs')a.deepEqual(body,{type})
  else if(type==='candleSnapshot'){
   const end=Math.floor(Date.now()/60000)*60000
   const d=end-body.req.startTime
   a.ok(d===360000||p.id>=7&&p.network==='testnet'&&d===900000)
   a.deepEqual(body,{type,req:{coin:'HYPE',interval:'1m',startTime:end-d,endTime:end-1}})
  }else if(type==='userFillsByTime'){
   const {startTime,endTime}=body
   a.ok([1,4,5].includes(p.id)&&Number.isSafeInteger(endTime)&&endTime<=Date.now()&&
      endTime>Date.now()-15000&&endTime-startTime===86400000)
   a.deepEqual(body,{type,user:p.account,startTime,endTime})
  }else a.deepEqual(body,{type,user:p.account})
  return [1,units[type],type==='candleSnapshot']
 }
 const qs=[].concat(body)
 a.ok(qs.length>0&&qs.length<=8&&new Set(qs.map(q=>q.id)).size===qs.length&&
  qs.every(q=>q.jsonrpc==='2.0'&&evm.has(q.method)&&(q.method!=='eth_getBlockByNumber'||q.params[1]===false)))
 return [qs.length,hyper?qs.length:undefined,false]
}
function evidence(p){
 const rows=new Map(),info=new Map(),hyperRows=[],oracle=make(p.network,p.account)
 let depth='NA',bars='NA'
 function record(source,q,r){
  if(source.startsWith('HYPER_INFO')){
   if(q.type==='candleSnapshot'){
    const end=q.req.endTime+1
    q={...q,req:{...q.req,startTime:end-360000}}
    a.ok(Array.isArray(r)&&r.length<=64)
    r=r.filter(row=>row.t>=q.req.startTime&&row.t<end)
    bars=new Set(r.map(row=>row.t)).size
   }
   if(q.type==='l2Book'){
    a.ok(r.coin==='HYPE'&&r.levels.length===2&&r.levels.every(Array.isArray))
    depth=r.levels.map(x=>x.length).join('/')
   }
   if(p.id>=7)oracle.capture('INFO',q,r)
   info.set(q.type,{q,r})
  }else if(source.startsWith('HYPER_EVM')){
   hyperRows.push(...rpc(q,r))
   if(p.id>=7)oracle.capture('HYPER',q,r)
  }else{
   if(!rows.has(source))rows.set(source,[])
   rows.get(source).push(...rpc(q,r))
  }
 }
 function check(v){
  const now=Date.now()
  if(p.id>=7){
   const flags=oracle.check(v,now)
   a.ok(Object.values(flags).every(x=>x===true))
   return 'ROLE_MATCH'
  }
  if(p.id===3||p.id===6){
   const plan=plans[p.network]
   const expected=reconstruct(plan,pinned(plan.chain,plan).finalized,rows,now)
   compare(expected,v)
   return 'STATE_MATCH'
  }
  const data=k=>info.get(k).r
  const [meta,prices]=data('metaAndAssetCtxs'),index=p.network==='testnet'?135:159
  const z=prices[index],book=data('l2Book'),account=data('clearinghouseState')
  const fills=data('userFillsByTime'),orders=data('openOrders')
  a.ok(meta.universe.length===prices.length&&meta.universe[index].name==='HYPE'&&!meta.universe[index].isDelisted)
  a.ok(fills.length<2000&&Array.isArray(orders)&&orders.length===0)
  const context=p.id===5?v.market.prices:v.tape.context
  a.ok(decimal(z.markPx)===BigInt(context.mark)&&decimal(z.oraclePx)===BigInt(context.oracle))
  const dedicated=p.id===5?v.market.dedicated:v.tape.account
  const h=require('./readers-vector.cjs').hyper(hyperRows,p.account,index,now)
  const src=p.id===5?v.market.prices:v.tape.external
  a.equal(src.hash,h.hash)
  a.equal(p.id===5?src.externalMark:src.mark,h.mark)
  a.equal(p.id===5?src.externalOracle:src.oracle,h.oracle)
  a.equal(String(dedicated.position),h.position)
  a.equal(String(dedicated.free),h.margin)
  const diff=decimal(account.marginSummary.accountValue)-decimal(account.marginSummary.totalMarginUsed)
  const positions=account.assetPositions.filter(x=>x.position.coin==='HYPE')
  a.ok(positions.length<=1&&BigInt(dedicated.position)===decimal(positions[0]?.position.szi??'0')&&
    BigInt(dedicated.free)===(diff>0n?diff/1000000000000n:0n))
  if(p.id===5){
   const c=info.get('candleSnapshot')
   minutes(c.r,c.q.req.endTime+1,now)
   a.equal(v.market.dedicated.fills24h,fills.filter(f=>f.coin==='HYPE').length)
  }else{
   a.equal(v.tape.book.time,book.time)
   for(const [i,side] of [v.tape.book.bids,v.tape.book.asks].entries()){
    a.equal(side.length,book.levels[i].length)
    for(const [j,level] of side.entries()){
     a.equal(BigInt(level.price),decimal(book.levels[i][j].px))
     a.equal(BigInt(level.size),decimal(book.levels[i][j].sz))
    }
   }
   a.deepEqual(v.tape.fills.rows.map(x=>x.tid),fills.filter(f=>f.coin==='HYPE').map(x=>x.tid))
  }
  return 'INFO_L1_MATCH'
 }
 return {record,check,counts:()=>'DEPTH='+depth+' BARS='+bars}
}
async function run(lab,out){
 const dir=fs.realpathSync(out),root=fs.realpathSync(lab)
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')))
 const get=file=>{
  const bytes=fs.readFileSync(path.join(dir,file),'utf8')
  a.equal(sha(bytes),manifest.sha256[file])
  return bytes
 }
 const {capacity,close}=await start(root,fs.mkdtempSync(path.join(root,'public-readers-')))
 const sdk=require('miniflare')
 const items=layout().filter(p=>p.id!==2),open=new Map(),seen=new Set(),stopped=new Set()
 let mf,active,accepted=0,tries=0,sent=0,ack=0,invalid=false
 // Do not return two indistinguishable grants simultaneously. Once the
 // first request arrives at the outbound boundary the next may proceed.
 const pending=new Set()
 const meter=async(p,req)=>{
  let handoff
  try{
   a.ok(req.url==='https://capacity.invalid/read'&&req.method==='POST')
   const x=await req.json()
   scope(p.id-1,x.source)
   if(x.op==='start'){
    a.ok(active?.p===p&&!seen.has(x.id)&&seen.size<320)
    seen.add(x.id)
    a.equal(x.rank,p.id>=7?0:x.units===120?3:[1,4].includes(p.id)?2:1)
    if(p.id>=7)a.equal(x.lane,p.role)
    if(stopped.has(x.source)){
     active.issue='COOLDOWN'
     return sdk.Response.json({why:'OPEN',wait:90000})
    }
    const key=JSON.stringify([p.id,x.source,x.weight,x.units,x.candle])
    while(pending.has(key))await sleep(8,undefined,{signal:active.signal})
    pending.add(key)
    handoff=key
   }else a.ok(x.op==='release'&&open.get(x.id)?.source===x.source&&open.get(x.id).reader===p.id)
   const res=await capacity.fetch(req.url,{method:'POST',body:JSON.stringify(x)})
   a.equal(res.status,200)
   const y=await res.json()
   if(x.op==='start'){
    if(!y.admit){
     pending.delete(handoff)
     active.queue=label(y.why)
     if(y.why!=='CANDLE_PAUSE')active.issue=active.queue
     active.wait=Math.max(active.wait,y.wait||0)
    }
    else open.set(x.id,{...x,reader:p.id,handoff})
   }else{
    a.ok(y.closed&&open.get(x.id).sent&&open.delete(x.id))
    ack++
   }
   return sdk.Response.json(y)
  }catch{if(handoff)pending.delete(handoff);invalid=true;return new sdk.Response(null,{status:403})}
 }
 const send=async(p,req)=>{
  const job=active
  const source=Object.keys(providers).find(k=>req.url===providers[k])
  const deny=()=>new sdk.Response(null,{status:503})
  let body,q
  try{
   a.ok(job?.p===p&&source&&req.method==='POST'&&!req.headers.has('authorization')&&!req.headers.has('cookie'))
   body=await req.text()
   q=JSON.parse(body)
   const [weight,cost,candle]=describe(p,source,q)
   const grants=[...open.values()].filter(x=>x.reader===p.id&&x.source===source&&!x.sent&&
     x.weight===weight&&x.units===cost&&x.candle===candle)
   a.ok(grants.length===1)
   grants[0].sent=true
   a.ok(pending.delete(grants[0].handoff))
  }catch{invalid=true;return deny()}
  if(stopped.has(source)||invalid){job.issue='COOLDOWN';return deny()}
  try{
   const signal=AbortSignal.any([job.signal,AbortSignal.timeout(7500)])
   signal.throwIfAborted()
   sent++
   job.logical+=Array.isArray(q)?q.length:1
   if(q.type==='candleSnapshot')job.candles++
   const r=await fetch(providers[source],{signal,credentials:'omit',method:'POST',redirect:'manual',
    headers:{'content-type':'application/json'},body})
   if(r.status!==200||r.headers.has('retry-after')){
    stopped.add(source)
    job.issue='HTTP_'+r.status
    const hint=r.headers.get('retry-after')
    job.wait=Math.max(job.wait,/^\d+$/.test(hint)?Number(hint)*1000:Math.max(0,Date.parse(hint)-Date.now())||0)
    await r.body?.cancel()
    return new sdk.Response(null,{status:r.status===429?429:503,headers:hint?{'Retry-After':hint}:{}})
   }
   const {data,response}=await bounded(r,2097152,signal)
   if([].concat(data).some(x=>x?.error)){job.issue='RPC';stopped.add(source)}
   else{
    try{job.evidence.record(source,q,data)}
    catch(e){job.issue=label(e.message)}
   }
   return new sdk.Response(await response.arrayBuffer(),{headers:{'content-type':'application/json'}})
  }catch{
   stopped.add(source)
   job.issue='TRANSPORT'
   return deny()
  }
 }
 try{
  mf=configure(sdk,items,get,meter,send,get('router.mjs'))
  const caller=await mf.getWorker('invoke')
  for(const network of ['mainnet','testnet']){
   // Leave the complete previous 60s charge window behind before history
   // on the other chain. Never shrink the critical reserve to hurry it up.
   if(tries)await sleep(61000)
   const order=network==='mainnet'?[3,1,5,9,7,13,11]:[6,4,10,8,14,12]
   for(const id of order){
    const p=items.find(r=>r.id===id)
    a.ok(p.network===network&&!invalid&&!open.size)
    const left=60000-Date.now()%60000
    if((id>=7||id===5)&&left<12500)await sleep(left+150)
    if(tries)await sleep(900)
    const start=Date.now(),base=sent
    active={p,logical:0,candles:0,signal:AbortSignal.timeout(17800),issue:null,wait:0,evidence:evidence(p)}
    tries++
    let status='CHECK',pass=false
    try{
     const r=await caller.fetch('https://checks.invalid/'+id)
     const x=await r.json()
     a.ok(r.status===200&&x.scope==='UNSIGNED'&&x.executable===false&&x.writes===0&&x.maySign===false&&x.certified===0)
     if(x.error)status=label(x.error)
     else{
      a.ok(x.id===id&&x.chain===p.chain&&x.role===p.role&&sent>base)
      status=active.evidence.check(x.value)
      pass=true
     }
    }catch(e){status=label(e.message)}
    for(let i=0;i<25&&open.size;i++)await sleep(80)
    if(!active.issue&&!active.queue&&pass&&!open.size&&!invalid)accepted++
    console.log('READERS_2312A ID='+id+' STATUS='+status+' TRANSPORT='+(active.issue||'OK')+' CONTROLLER='+(active.queue||'OK')+' '+active.evidence.counts()+
     ' MS='+(Date.now()-start)+' SENT='+(sent-base)+' WAIT_MS='+active.wait+' LOGICAL='+active.logical+' CANDLES='+active.candles+' CERTIFIED=0')
   }
  }
  a.ok(accepted===13&&!pending.size&&!open.size&&ack===sent&&seen.size===ack&&!invalid)
 }catch{process.exitCode=1}
 finally{
  console.log('READERS_2312A PUBLIC ATTEMPTED='+tries+' ACCEPTED='+accepted+' START='+seen.size+' SENT='+sent+
   ' ACK='+ack+' INVALID='+Number(invalid)+' PRIVATE=0 OFFERS=0 CERTIFIED=0')
  try{if(mf)await mf.dispose()}finally{await close()}
 }
}
if(require.main===module)run(...process.argv.slice(2)).catch(()=>{console.error('READERS_2312A STOP SETUP');process.exitCode=1})