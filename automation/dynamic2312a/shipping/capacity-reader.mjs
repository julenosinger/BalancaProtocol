// Compiled with the immutable projection functions in capacity-build.cjs.
// This is the PUBLIC_READ service, never the price, wallet or proof interface.
import {pipeline} from '../../infra2312a/pipeline.mjs'
import {historyReader} from '../history.mjs'
import {archiveRoute,attested,bounded} from './history-archive.mjs'
import {benchmark} from '../../../worker/stress233.mjs'
import {sourceIssue} from '../../v5/source239.cjs'
import {snapshot} from '../../v5/hyper235.cjs'
import {check,reason} from '../../config.cjs'
import {profiles} from '../../networks.cjs'
import {parseUnits} from '../../readonly-ethers.mjs'
import {parseBook,parseContext} from '../../../market/sources.js'
import {accountState} from '../../../vault/positions.cjs'
const base='https://prommx-237-preview.julenosinger.workers.dev'
const own=new Set(['/api/v5/pool','/api/v5/live','/api/v5/funding','/api/v5/margin'])
const legacy=new Set(['/api/v5/history','/api/v5/release','/api/v5/quorum',
 '/api/v5/mandate-log','/api/v5/native','/api/v5/guardian-receipt','/api/v5/fee-receipt',
 '/api/live','/api/market','/api/protocol','/api/protocol/health','/api/wallet','/api/activation'])
const respondJSON=(v,status=200,extra={})=>new Response(stringify(v),{status,headers:{
 'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff',...extra}})
const fresh=(t,now,age=15000)=>Number.isSafeInteger(t)&&t<=now&&now-t<age
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const retry=ms=>String(Math.max(1,Math.ceil(ms/1000)))
function keyOf(req){
 const u=new URL(req.url)
 if(req.method!=='GET'||u.origin!==base||u.hash||u.username||u.password||u.search.length>768)return null
 const network=/^\?network=(mainnet|testnet)$/.exec(u.search)?.[1]
 if((own.has(u.pathname)||u.pathname==='/api/activation')&&!network)return null
 return {path:u.pathname,network,u}
}
export default {
 async fetch(req,env){
  const x=keyOf(req)
  if(!x)return respondJSON({error:'INVALID_READ'},400)
  try{
   const clean=new Request(x.u.href,{method:'GET',credentials:'omit',redirect:'manual',signal:req.signal})
   if(legacy.has(x.path))return await env.LEGACY_READ.fetch(clean)
   if(!own.has(x.path))return respondJSON({error:'SCOPE'},404)
   const ns=env.PUBLIC_WINDOWS,p=PLANS[x.network]
   return await ns.get(ns.idFromName('public/'+x.network+'/'+p.planHash)).fetch(clean)
  }catch{return respondJSON({error:'SOURCE_UNAVAILABLE'},503,{'Retry-After':'2'})}
 }
}
// A finalized deployment receipt is historical public context. Despite
// its RPC method it must never consume the queue for in-flight settlements.
function publicPoolMeter(binding,p){
 return {async fetch(url,opt){
  const x=JSON.parse(opt.body)
  check(url==='https://capacity.invalid/read'&&(p.network==='testnet'?x.source==='KINETIQ_TEST':['PUBLICNODE','DRPC','KINETIQ'].includes(x.source)),'POOL_ORIGIN')
  if(x.op==='start'){
   check(x.weight>=1&&x.weight<=3&&[0,2].includes(x.rank),'POOL_COST')
   x.rank=2
  }
  return binding.fetch(url,{...opt,body:JSON.stringify(x)})
 }}
}
function channel(env,p,stop,pool){
 const stats={wait:0,limited:false}
 const emit=e=>{
  // A local 520-unit refusal is not an upstream rate-limit signal.
  // Preserve an actual retry hint received on the independent fills path.
  if(e.event!=='read'||(e.channel&&e.reason==='BUSY'))return
  if(e.http===429||['OPEN','LIMIT','BUSY','QUEUE_FULL'].includes(e.reason))stats.limited=true
  if(Number.isSafeInteger(e.wait))stats.wait=Math.max(stats.wait,e.wait)
 }
 const send=async(url,opt)=>{
  const signal=AbortSignal.any([stop,opt.signal])
  const r=await globalThis.fetch(url,{method:'POST',credentials:'omit',redirect:'manual',signal,
    headers:{'content-type':'application/json'},body:opt.body})
  if(r.status!==200||r.redirected||r.headers.has('Retry-After')){
   await r.body?.cancel()
   return new Response(null,{status:r.status>=400?r.status:503,headers:r.headers.has('Retry-After')?
    {'Retry-After':r.headers.get('Retry-After')}:{}})
  }
  return new Response(await bounded(r,2097152,signal),{headers:{'content-type':'application/json'}})
 }
 const shared={capacity:pool?publicPoolMeter(env.RPC_CAPACITY,p):env.RPC_CAPACITY,send}
 const pipe=pipeline({...shared,network:p.network,role:'public',emit})
 let id=0
 const call=async(method,params)=>{
  const q={method,params,id:++id,jsonrpc:'2.0'}
  const r=await pipe.read(profiles[p.network].hyper.rpcURL,{method:'POST',body:JSON.stringify(q),signal:stop})
  check(r.status===200,'HYPER_RPC_UNAVAILABLE')
  const v=await r.json()
  check(v?.id===q.id&&v.jsonrpc==='2.0'&&!v.error&&v.result!=null,'HYPER_RPC_UNAVAILABLE')
  return v.result
 }
 const info=(type,signal)=>pipe.read(profiles[p.network].network.infoURL,
  {method:'POST',body:JSON.stringify({type,user:p.roles.account}),signal})
 const history=async(type,endTime,deadline,signal,isolatedOnly=false)=>{
  const args={type,startTime:endTime-86400000,endTime,deadline,signal:AbortSignal.any([signal,stop])}
  const network=p.network,user=p.roles.account,archive=archiveRoute(env,network,deadline)
  // Fills can live in the dedicated quota when proven independent. Otherwise
  // they remain on the shared R3 profile. No second dispatch on either path.
  if(type==='userFillsByTime'&&archive.archive&&archive.archive.capacity!==shared.capacity&&
    await archive.authorizeIsolation({network,deadline,signal:args.signal})){
   return historyReader({network,user,shared:archive.archive,emit})(args)
  }
  if(isolatedOnly)throw Error('HISTORY_NO_HEADROOM')
  return historyReader({network,user,shared,...archive,emit})(args)
 }
 return {pipe,info,call,history,stats}
}
const gap=(a,b)=>(a>b?a-b:b-a)*100n>b
export function condition(t,now){
 const {context:c,external:h,book}=t
 if(!book||t.errors?.book||![t.started,t.completed,book.time,c?.received,h?.time].every(x=>fresh(x,now)))
  throw Error('STALE_READING')
 const [m,o,x,y]=[c.mark,c.oracle,h.mark,h.oracle].map(BigInt)
 check([m,o,x,y].every(n=>n>0n),'INVALID_PRICE')
 const sourceGap=gap(m,x)||gap(o,y),basis=gap(m,o)||gap(x,y)
 const depth=!book.asks.length?!book.bids.length?'EMPTY_BOOK':'EMPTY_ASK':!book.bids.length?'EMPTY_BID':'BILATERAL'
 return {depth,sourceGap,basis,executable:false}
}
function scope(p){return {plan:p.planHash,chain:p.chain,hyper:p.source.chain,account:p.roles.account}}
const report=x=>x?.message==='HISTORY_NO_HEADROOM'?'NO_HEADROOM':
 x?.message==='HISTORY_ISOLATION'?'ISOLATION_UNVERIFIED':
 x?.message==='LEASE_UNCONFIRMED'?'LEASE_UNCONFIRMED':
 x?.message==='HISTORY_UPSTREAM'?'HISTORY_UPSTREAM':'HISTORY_UNAVAILABLE'
const tooMany=(e,s)=>s.limited||e?.status===429||e?.message==='RPC_THROTTLED'
// Only the Testnet summary interface is available here. No capture method
// is exposed, and a public GET cannot create or renew an observation.
async function stress(binding){
 if(!binding?.current)return null
 try{
  const r=await Promise.race([binding.current(),wait(100).then(()=>null)])
  if(r?.scope!=='UNSIGNED'||r.network!=='testnet'||r.chain!==99801||r.writes!==0||
    r.maySign!==false||r.executable!==false||r.deploymentAllowed!==false||r.certified!==0||
    r.end!==Math.floor(Date.now()/60000)*60000||
    ![r.actual,r.missing,r.basisVeto,r.incompleteBook].every(n=>Number.isInteger(n)&&n>=0&&n<=6)||
    r.actual+r.missing!==6||typeof r.stressBps!=='string'||!/^\d{1,40}$/.test(r.stressBps))return null
  return {end:r.end,actual:r.actual,missing:r.missing,basisVeto:r.basisVeto,incompleteBook:r.incompleteBook,
    stressBps:r.stressBps,executable:false}
 }catch{return null}
}
export class PublicWindows{
 constructor(ctx,env){
  this.ctx=ctx;this.env=env
  this.pending=new Map()
  this.cache=new Map()
 }
 // Only bounded, completed data moves between invocations. Never transfer
 // a fetch Promise, service binding, stream, wallet or request signal.
 async one(key,deadline,run){
  const pending=this.pending,prior=pending.get(key)
  if(prior&&prior.end>Date.now()){
   for(let ms=12;!prior.done&&Date.now()<Math.min(prior.end,deadline);ms=Math.min(80,ms*2))await wait(ms)
   if(prior.done&&Date.now()<Math.min(prior.end,deadline)&&prior.value)return prior.value
   throw Error('BUSY')
  }
  const item={end:deadline,done:false}
  pending.set(key,item)
  try{
   const value=await run()
   if(pending.get(key)!==item||Date.now()>=deadline)throw Error('STALE_READING')
   item.value=value
   return value
  }finally{item.done=true;if(pending.get(key)===item)pending.delete(key)}
 }
 async fetch(req){
  const x=keyOf(req)
  if(!x||!own.has(x.path))return respondJSON({error:'SCOPE'},404)
  const p=PLANS[x.network],env=this.env
  if(!env.RPC_CAPACITY?.fetch)return respondJSON({error:'CAPACITY_DOWN'},503,{'Retry-After':'2'})
  const pool=x.path==='/api/v5/pool'
  const start=Date.now(),end=start+(pool?9800:11500),k=x.network+x.path
  const prior=this.cache.get(k)
  if(prior&&prior.start<=start&&prior.until>start)return this.respond(prior,start)
  let c
  try{
   const value=await this.one(k,end,async()=>{
    const stop=AbortSignal.timeout(Math.max(1,end-Date.now()))
    c=channel(env,p,stop,pool)
    const result=pool?await readPool(p,c.pipe,stop):x.path==='/api/v5/live'?await this.live(c,p,start):
     x.path==='/api/v5/funding'?await this.funding(c,p,start,stop):await this.margin(c,p,start,stop)
    c.pipe.finish(200,'OK')
    return {start,text:stringify(result.data),until:result.until,headers:result.headers||{}}
   })
   const now=Date.now()
   if(value.until>now&&value.text.length<=524288)this.cache.set(k,value)
   return this.respond(value,now)
  }catch(e){
   const s=c?.stats??{wait:0},status=tooMany(e,s)||e.message==='BUSY'?429:503
   const code=status===429?'RPC_THROTTLED':e.message==='STALE_READING'?'STALE_READING':'SOURCE_UNAVAILABLE'
   c?.pipe.finish(status,code)
   return respondJSON({error:code,chain:p.chain,maySign:false,writes:0},status,{'Retry-After':retry(s.wait||1200)})
  }
 }
 respond(v,now){
  const age=Math.floor((v.until-now)/1000)
  return new Response(v.text,{headers:{'Content-Type':'application/json','X-Content-Type-Options':'nosniff',
   'Cache-Control':age>0?'public, max-age='+Math.min(4,age):'no-store',...v.headers}})
 }
 async live(c,p,stamp){
  const key=p.network,env=this.env
  const [t,reference,monitor,risk]=await Promise.all([
    observe(key,c.pipe.read,()=>snapshot(c.call,p),p,{atomic:true}),
    key==='mainnet'?this.reference():null,controls(key==='mainnet'?env.MAINNET_STATUS:env.TESTNET_STATUS,p),
    key==='testnet'?stress(env.RISK_SUMMARY):null])
  const fault=sourceIssue(t,profiles[key],p.roles.account)
  if(fault)throw Error(fault)
  const now=Date.now(),status=condition(t,now)
  if(!fresh(t.account.time,now)||!fresh(t.orders.at,now))throw Error('STALE_READING')
  const f=this.cache.get(key+'/fills')
  if(f&&fresh(f.page.end,now,13000))t.fills=f.page
  else if(env.ARCHIVE_EGRESS&&env.ARCHIVE_CAPACITY&&env.ARCHIVE_TRUST&&!this.pending.has(key+'/fills')){
   // Do not wait for an archive lookup before presenting an anonymous book.
   // Funding and the following market read can use only a completed real page.
   this.ctx.waitUntil(this.fillPage(c,p,stamp,AbortSignal.timeout(8500),true).catch(()=>{}))
  }
  const expires=Math.min(stamp+4000,Math.min(t.started,t.book.time,t.context.received,t.external.time,
    t.account.time,t.orders.at,t.fills?.end??stamp)+13000)
  return {data:{network:key,chain:p.chain,planHash:p.planHash,maySign:false,writes:0,tape:t,reference,
    controls:monitor,marketCondition:status,...(risk?{riskWindow:risk}:{})},until:expires}
 }
 async reference(){
  // Preserve the optional benchmark, never block a quote on this visual read.
  const task=benchmark((...args)=>globalThis.fetch(...args)).catch(()=>null)
  this.ctx.waitUntil(task.then(()=>{}))
  return Promise.race([task,wait(100).then(()=>null)])
 }
 async fillPage(c,p,end,signal,isolatedOnly=false){
  const key=p.network+'/fills'
  const cached=this.cache.get(key)
  if(cached&&fresh(cached.page.end,end,13000))return cached
  const value=await this.one(key,end+8500,async()=>{
   const r=await c.history('userFillsByTime',end,end+8500,signal,isolatedOnly)
   const raw=await r.json()
   const page={user:p.roles.account,...fills(raw,end-86400000,end)}
   return {tradeEvents:events(null,raw,p.roles.account,page.start,page.end),page}
  })
  if(value.page.complete&&stringify(value).length<=262144)this.cache.set(key,value)
  return value
 }
 async funding(c,p,stamp,signal){
  // Reuse the exact bounds of any simultaneous live fills request.
  const fill=await this.fillPage(c,p,stamp,signal).catch(reason=>({reason}))
  const endTime=fill.page?.end??stamp,startTime=endTime-86400000
  const ledger=await c.history('userNonFundingLedgerUpdates',endTime,stamp+10500,signal).then(async r=>({
    raw:await r.json(),complete:r.headers.get('x-history-page')==='page'
  })).catch(reason=>({reason}))
  const ledgerAvailable=ledger.complete===true,fillsAvailable=fill.page?.complete===true
  if(!ledger.raw&&!fill.page)throw ledger.reason??fill.reason
  const status=ledgerAvailable&&fillsAvailable?'COMPLETE':ledger.reason?report(ledger.reason):
   fill.reason?report(fill.reason):'BOUNDARY'
  return {data:{...scope(p),startTime,endTime,ledgerAvailable,fillsAvailable,
   events:events(ledger.raw,null,p.roles.account,startTime,endTime).concat(fill.tradeEvents??[]).sort((a,b)=>b.time-a.time),historyStatus:status},
   until:status==='COMPLETE'?stamp+30000:stamp,headers:{'X-History-Status':status,'Cache-Control':'no-store'}}
 }
 async margin(c,p,stamp,signal){
  let historyStatus='COMPLETE'
  const get=async(url,init)=>{
   if(JSON.parse(init.body).type!=='userFunding')return c.pipe.read(url,init)
   try{
    const r=await c.history('userFunding',stamp,stamp+8500,init.signal)
    if(r.headers.get('x-history-page')!=='page')historyStatus='BOUNDARY'
    return r
   }catch(e){historyStatus=report(e);throw e}
  }
  const [d,l,agents,exists]=await Promise.all([read(p,get,stamp),snapshot(c.call,p).catch(()=>null),
   c.info('extraAgents',signal).then(r=>r.status===200?r.json():null).catch(()=>null),
   c.call('eth_call',[p.userCall,'latest']).catch(()=>null)])
  const r={user:p.roles.account,operator:p.roles.operator}
  const registered=/^0x0{63}[01]$/.test(exists)?BigInt(exists)===1n:null
  const verified=!!l&&fresh(l.time,Date.now())&&fresh(d.at,Date.now())&&l.account===r.user&&
   BigInt(d.perp)===l.position&&l.free===(BigInt(d.free)>0n?BigInt(d.free):0n)
  const role=registered===d.registered?registered:null
  const operatorAgent=Array.isArray(agents)?agents.some(a=>Route.eq(a.address,r.operator)&&Number(a.validUntil)>Date.now()):null
  if(d.funding24h18==null&&historyStatus==='COMPLETE')historyStatus='HISTORY_UNAVAILABLE'
  return {data:{...scope(p),...d,registered:role,infoRole:d.registered,userExists:registered,operatorAgent,
   source:'Hyperliquid Info + HyperEVM L1Read',verified,l1At:l?.time,anchor:l?.hash,mark:l?.mark,oracle:l?.oracle,
   historyStatus,issue:!l?'L1_UNAVAILABLE':!verified?'ACCOUNT_DISAGREEMENT':role===null?'REGISTRATION_UNVERIFIED':!role?'ACCOUNT_NOT_REGISTERED':null},
   until:stamp,headers:{'X-History-Status':historyStatus}}
 }
}
