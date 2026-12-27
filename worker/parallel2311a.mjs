// No custody in the public application. Relay only explicitly scoped intent calls.
import app from './candidate.mjs'
const base='https://prommx-237-preview.julenosinger.workers.dev'
const reads=new Set(['/api/v5/live','/api/v5/pool','/api/v5/history','/api/v5/release','/api/v5/quorum',
 '/api/v5/margin','/api/v5/mandate-log','/api/v5/funding','/api/v5/native','/api/v5/guardian-receipt',
 '/api/v5/fee-receipt','/api/live','/api/market','/api/protocol','/api/protocol/health','/api/wallet'])
const headers={'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}
function sanitize(value){
    const {chain,router,at,until,executorFees,frame}=value
    if(!frame||!frame.state||!frame.feed)throw Error('NO_MARKET')
    const pick=(v,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,v[k]]))
    const publicFrame={...pick(frame,'market chain plan at until height hash'),
     state:pick(frame.state,'economicExposure target maxSize whype usdc'),
     feed:pick(frame.feed,'mark oracle depth time spread volatility slippage funding')}
    // Return only the user-facing projected gas cost, never the internal tariff data.
    const {units,price}=value
    const positive=(n,max)=>/^[1-9][0-9]{0,14}$/.test(String(n))&&BigInt(n)<=max
    const gasEstimateWei=Array.isArray(units)&&units.length===2&&units.every(n=>positive(n,1234782n))&&positive(price,507000000n)
     ?units.map(n=>String(BigInt(n)*BigInt(price))):undefined
    return {chain,router,at,until,executorFees,gasEstimateWei,frame:publicFrame}
   }
function eligible(v,now){
 const raw=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,38})$/.test(s)&&BigInt(s)<2n**128n
 const f=v?.frame,book=f?.feed,s=f?.state
 if(!s||!book||!Number.isSafeInteger(f.height)||f.height<1||
  typeof f.hash!=='string'||!/^0x[a-f0-9]{64}$/.test(f.hash)||BigInt(f.hash)===0n||!Number.isSafeInteger(f.at)||!Number.isSafeInteger(f.until)||
  f.until>f.at+12000||f.at>now+1500||s.maxSize!=='5000000000000000'||
  !['economicExposure','target','whype','usdc'].every(k=>raw(s[k]))||
  !['mark','oracle','depth','time','spread','volatility','slippage'].every(k=>raw(book[k]))||
  typeof book.funding!=='string'||!/^-?(0|[1-9][0-9]{0,37})$/.test(book.funding)||!raw(book.time)||BigInt(book.time)*1000n>BigInt(now+1500)||
  BigInt(book.time)*1000n+15000n<=BigInt(now+500))return false
 const mark=BigInt(book.mark),oracle=BigInt(book.oracle)
 if(!mark||!oracle||(mark>oracle?mark-oracle:oracle-mark)*100n>oracle)return false
 return !!(v?.chain===99901&&v.router==='0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633'&&
     v.frame?.market==='0xC80648b76312C2F0D8867811e0a4488F6CA001F6'&&v.frame.chain===99901&&v.frame.plan==='0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68'&&
     Number.isSafeInteger(v.at)&&Number.isSafeInteger(v.until)&&v.at<=now+1500&&v.until>now+500&&
     v.until<=v.at+12000&&v.frame.until>=v.until&&v.frame.at<=v.at&&
     Array.isArray(v.executorFees)&&v.executorFees.length===2&&v.executorFees.every((s,k)=>
      typeof s==='string'&&/^[1-9][0-9]{0,20}$/.test(s)&&BigInt(s)<=[800000000000000n,80000n][k]))
}
// Deliberately no module-scoped IO promises, wallet data or Response instances.
// An isolate owns at most a single upstream read. Other requests await its
// data-only result on their own clocks. Cancellation cannot orphan the slot.
let slot=null,lease=0,pendingUntil=0,cooled=null,failures=0,writeUntil=0,writers=0
const now=()=>Date.now()
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const jitter=()=>Math.floor(Math.random()*150)
const transient=new Set(['STATE_CHANGED','STALE_READING','MARKET_CONTEXT_UNAVAILABLE',
 'MARKET_TIMEOUT','RPC_TIMEOUT','SOURCE_TIMEOUT','CANDLE_UNAVAILABLE','CANDLES_UNAVAILABLE'])
function expireSlot(){
 slot=null
 lease++
 pendingUntil=0
}
function publicError(status,reason){
 if(status===429||/BUSY/.test(reason))return 'BUSY'
 if(/THROTTLE|RATE_LIMIT/.test(reason))return 'THROTTLED'
 if(/DEFICIT|INSOLVENT|NO_GAS|LOW_BALANCE|FUNDING|UNFUNDED|GAS_CAP|GAS_PRICE/.test(reason))return 'COVERAGE'
 if(/TIMEOUT/.test(reason))return 'TIMEOUT'
 if(/STALE|EXPIRED|STATE_CHANGED/.test(reason))return 'STALE'
 if(/IDENTITY|DIVERG|MISMATCH|WRONG_CHAIN|REORG|RELEASE/.test(reason))return 'INCONSISTENT'
 if(/CONTEXT|CANDLE|MARKET|DEPTH/.test(reason))return 'NO_MARKET'
 return 'UNAVAILABLE'
}
function retryHint(r){
 const value=r.headers.get('Retry-After')
 if(!value)return 0
 const ms=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-now()
 return Number.isFinite(ms)&&ms>0?ms:0
}
function denied(error,status,until,source,attempts){
 return Response.json({error},{status,headers:{...headers,
  'Retry-After':String(Math.max(1,Math.ceil((until-now())/1000))),
  'X-Quote-Source':source,'X-Quote-Attempts':String(attempts)}})
}
function accepted(value,source,attempts){
 return Response.json(value,{headers:{...headers,'X-Quote-Until':String(value.until),
  'X-Quote-Source':source,'X-Quote-Attempts':String(attempts)}})
}
function lost(){
 return denied('STALE',409,now()+500,'invalidated',0)
}
function rejectQuote(status,error,hint,attempts){
 const rate=error==='THROTTLED'||status===429||error==='BUSY'
 const pause=rate?2200:error==='STALE'?450:1000
 const until=now()+Math.max(hint,Math.min(12000,pause*2**Math.min(failures++,4))+jitter())
 // Never reuse an older offer after a newer validation failed.
 slot=null
 cooled={until,error}
 return denied(error,status,until,'upstream',attempts)
}
async function quote(env){
 const deadline=now()+6100,arrival=lease
 let joined=false
 for(;;){
  const clock=now()
  if(writers&&clock<writeUntil)return denied('BUSY',429,clock+500,'writing',0)
  if(joined&&arrival!==lease)return lost()
  if(cooled&&clock<cooled.until)return denied(cooled.error,429,cooled.until,'backoff',0)
  // The deployed lane starts a new frame when fewer than 1500 ms remain.
  // Returning its previous frame here would suppress a requested renewal.
  if(slot&&eligible(slot,clock)&&slot.until>=clock+(joined&&pendingUntil===0?650:1500))
   return accepted(slot,joined?'joined':'memory',0)
  if(clock>=deadline)return denied('BUSY',429,clock+500,'waiting',0)
  if(pendingUntil<=clock)break
  joined=true
  await wait(Math.min(30,deadline-clock))
 }
 const id=++lease
 pendingUntil=deadline+100
 let attempts=0
 try{
  for(;;){
   if(id!==lease)return lost()
   const remaining=deadline-now()
   if(remaining<250)return rejectQuote(503,'TIMEOUT',0,attempts)
   attempts++
   const r=await env.EXECUTOR.fetch('https://private.invalid/intent/fees',{
    method:'GET',redirect:'error',signal:AbortSignal.timeout(Math.min(4200,remaining))})
   const body=await r.json().catch(()=>null)
   if(id!==lease)return lost()
   if(!r.ok){
    const reason=String(body?.error||''),hint=retryHint(r)
    // Retry a single anonymous GET only on explicit, recoverable causes.
    // No automatic retry of a rate limit, uncertain fault or economic veto.
    const retry=(r.status===409&&transient.has(reason))||
     (r.status===503&&(reason==='SOURCE_UNAVAILABLE'||transient.has(reason)))
    const delay=(r.status===409?175:500)+jitter()
    if(attempts===1&&retry&&!hint&&deadline-now()>delay+900){
     await wait(delay)
     continue
    }
    return rejectQuote([409,429,503].includes(r.status)?r.status:503,publicError(r.status,reason),hint,attempts)
   }
   const value=sanitize(body)
   const clock=now()
   if(clock>=deadline)return rejectQuote(503,'TIMEOUT',0,attempts)
   if(!eligible(value,clock))return rejectQuote(409,'STALE',0,attempts)
   // The external observation can expire before the signed fee window.
   // Shorten its display lifetime only. No expiry is ever extended.
   value.until=Math.min(value.until,Number(value.frame.feed.time)*1000+15000)
   if(slot&&(value.at<slot.at||value.frame.height<slot.frame.height||
     value.frame.height===slot.frame.height&&value.frame.hash!==slot.frame.hash))
    return rejectQuote(409,'INCONSISTENT',0,attempts)
   if(value.until<=clock+650)return rejectQuote(409,'STALE',0,attempts)
   slot=value
   cooled=null
   failures=0
   return accepted(value,attempts===1?'upstream':'recovered',attempts)
  }
 }catch(e){
  if(id!==lease)return lost()
  return rejectQuote(503,e?.name==='TimeoutError'?'TIMEOUT':'NO_MARKET',0,attempts)
 }finally{if(id===lease)pendingUntil=0}
}
export default {
 async fetch(req,env,ctx){
  const u=new URL(req.url)
  if(u.origin!=='https://prommx-2311a-preview.julenosinger.workers.dev')return new Response(null,{status:404})
  if(u.pathname==='/api/public-pool/proofs'){
   if(u.search||req.method!=='POST'||req.headers.get('origin')!==u.origin||
      req.headers.get('content-type')!=='application/json'||!(Number(req.headers.get('content-length'))>0&&
      Number(req.headers.get('content-length'))<=1024))return new Response(null,{status:403})
   if(typeof app.publicPoolProofs!=='function')return Response.json({error:'POOL_NOT_DEPLOYED'},{status:409,headers})
   return app.publicPoolProofs(req,env)
  }
  // The browser starts the fee read. An extra page-load request would
  // occupy a second slot on the shared executor during cold starts.
  if(u.pathname==='/'&&!u.search&&(req.method==='GET'||req.method==='HEAD')){
   return new Response(null,{status:302,headers:{'Location':'/?v5=99901#mainnet/overview','Cache-Control':'no-store'}})
  }
  if(u.pathname==='/intent'||u.pathname.startsWith('/intent/')){
   const write=req.method==='POST'&&u.pathname==='/intent'
   const read=req.method==='GET'&&/^\/intent\/(?:fees|0x[a-f0-9]{64}|activity\/0x[a-fA-F0-9]{40})$/.test(u.pathname)
   if(!(read||write)||u.search)return new Response(null,{status:404})
   if(write&&(req.headers.get('origin')!==u.origin||req.headers.get('content-type')!=='application/json'||
     !(Number(req.headers.get('content-length'))>0&&Number(req.headers.get('content-length'))<=12288)))return new Response(null,{status:403})
   const fees=read&&u.pathname==='/intent/fees'
   if(fees)return quote(env)
   let result
   const packet=write?await req.arrayBuffer():null
   if(write&&packet.byteLength!==Number(req.headers.get('content-length')))return new Response(null,{status:403})
   if(write){writers++;writeUntil=now()+30000;expireSlot()}
   try{
    result=await env.EXECUTOR.fetch('https://private.invalid'+u.pathname,write?{
      method:'POST',headers:{'Content-Type':'application/json'},body:packet,redirect:'error'}:undefined)
   }finally{if(write){writers--;expireSlot()}}
   // Return only fields consumed by the client. The private ledger,
   // exceptions, forecasts and server timings never cross this boundary.
   if(!result.ok)return Response.json({error:result.status===429?'BUSY':'UNAVAILABLE'},{status:result.status,headers})
   const value=await result.json()
   if(u.pathname.startsWith('/intent/activity/')){
    if(!Array.isArray(value))return Response.json([],{headers,status:502})
    return Response.json(value.slice(-50).map(({id,hash})=>({id,hash})),{headers})
   }
   const {id,chain,router,stage,hash}=value
   return Response.json({id,chain,router,stage,hash},{status:result.status,headers})
  }
  if(!['GET','HEAD'].includes(req.method))return Response.json({error:'REVIEW_ONLY'},{status:405,headers})
  if(u.pathname==='/api/intent/status')
   {
    const f=await quote(env)
    const ready=f.ok&&eligible(await f.json().catch(()=>null),Date.now())
    return Response.json({phase:'2.3.11A',chains:[99901],execution:ready,approval:ready,relayer:ready,deployments:['0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633']},{headers})
   }
  if(u.pathname.startsWith('/api/')){
   if(!reads.has(u.pathname)||u.search.length>768)return new Response(null,{status:404})
   const target=new URL(u.pathname,base)
   target.search=u.search
   try{
    // Same-zone workers.dev subrequests can be rejected. The binding
    // sees only a new GET with a fixed origin and a public path. Do not
    // forward any inbound identity, cookie, authorization or custom header.
    const result=await env.PUBLIC_READ.fetch(new Request(target.href,{
     method:'GET',redirect:'manual',signal:AbortSignal.timeout(19000)}))
    if(result.headers.get('content-type')?.includes('application/json'))
     return new Response(req.method==='HEAD'?null:result.body,{headers,status:result.status})
   }catch{}
   if(['/api/v5/pool','/api/v5/live','/api/v5/margin','/api/v5/native'].includes(u.pathname))
    return app.fetch(req,{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},ctx)
   return Response.json({error:'SOURCE_UNAVAILABLE'},{status:503,headers})
  }
  return app.fetch(req,{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},ctx)
 }
}
