// No custody in the public application. Relay only explicitly scoped intent calls.
import app from './candidate.mjs'
const base='https://prommx-237-preview.julenosinger.workers.dev'
const reads=new Set(['/api/v5/live','/api/v5/pool','/api/v5/history','/api/v5/release','/api/v5/quorum',
 '/api/v5/margin','/api/v5/mandate-log','/api/v5/funding','/api/v5/native','/api/v5/guardian-receipt',
 '/api/v5/fee-receipt','/api/live','/api/market','/api/protocol','/api/protocol/health','/api/wallet'])
const headers={'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}
// Only unsigned fee discovery is safe to repeat. Conflicts can occur on a
// revision boundary. A second conflict stays an error and never enables trading.
async function readFees(env){
 const read=()=>env.EXECUTOR.fetch('https://private.invalid/intent/fees',{signal:AbortSignal.timeout(4200)})
 const first=await read()
 if(first.status!==409)return first
 const issue=await first.json().catch(()=>null)
 const retry=['STATE_CHANGED','STALE_READING','MARKET_CONTEXT_UNAVAILABLE','MARKET_TIMEOUT','RPC_TIMEOUT','SOURCE_TIMEOUT','CANDLE_UNAVAILABLE']
 if(!retry.includes(issue?.error))return Response.json({error:issue?.error||'UNAVAILABLE'},{status:409})
 await new Promise(resolve=>setTimeout(resolve,175))
 return read()
}
async function failure(result,quote){
 let error=result.status===429?'BUSY':'UNAVAILABLE'
 if(quote){
  const value=await result.json().catch(()=>null)
  const reason=String(value?.error||'')
  if(/THROTTLE|RATE_LIMIT/.test(reason))error='THROTTLED'
  else if(/BUSY/.test(reason))error='BUSY'
  else if(/DEFICIT|INSOLVENT|NO_GAS|LOW_BALANCE|FUNDING|GAS_CAP/.test(reason))error='COVERAGE'
  else if(/TIMEOUT/.test(reason))error='TIMEOUT'
  else if(/STALE|EXPIRED|STATE_CHANGED/.test(reason))error='STALE'
  else if(/IDENTITY|DIVERG|MISMATCH/.test(reason))error='INCONSISTENT'
  else if(/CONTEXT|CANDLE|MARKET|DEPTH/.test(reason))error='NO_MARKET'
 }
 return Response.json({error},{status:result.status,headers})
}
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
  !/^0x[a-f0-9]{64}$/.test(f.hash)||BigInt(f.hash)===0n||!Number.isSafeInteger(f.at)||!Number.isSafeInteger(f.until)||
  f.until>f.at+12000||f.at>now+1500||s.maxSize!=='5000000000000000'||
  !['economicExposure','target','whype','usdc'].every(k=>raw(s[k]))||
  !['mark','oracle','depth','time','spread','volatility','slippage'].every(k=>raw(book[k]))||
  !/^-?(0|[1-9][0-9]{0,37})$/.test(book.funding)||!raw(book.time)||BigInt(book.time)*1000n>BigInt(now+1500)||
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
// One data-only slot per isolate. No user object, IO promise, request,
// response stream or financial state is carried across request contexts.
// The executor is authoritative for admission and checks its own revision.
let slot=null,lease=0,pendingUntil=0,retryAfter=0
function expireSlot(){slot=null;lease++;pendingUntil=0}
async function quote(env){
 const deadline=Date.now()+6000
 for(;;){
  const now=Date.now()
  if(slot&&eligible(slot,now+500))return Response.json(slot,{headers:{...headers,'X-Quote-Until':String(slot.until)}})
  slot=null
  if(now<retryAfter||now>=deadline)return Response.json({error:'BUSY'},{status:429,headers})
  if(pendingUntil<=now)break
  await new Promise(r=>setTimeout(r,45))
 }
 const id=++lease
 pendingUntil=Date.now()+6200
 try{
  const r=await readFees(env)
  if(!r.ok){
   const error=await failure(r,true)
   if(id===lease)retryAfter=Date.now()+([409,429].includes(r.status)?2200:450)
   return error
  }
  const value=sanitize(await r.json())
  if(id!==lease||!eligible(value,Date.now()))return Response.json({error:'STALE'},{status:409,headers})
  slot=value
  return Response.json(value,{headers:{...headers,'X-Quote-Until':String(value.until)}})
 }catch(e){
  if(id===lease)retryAfter=Date.now()+500
  return Response.json({error:e?.name==='TimeoutError'?'TIMEOUT':'NO_MARKET'},{status:503,headers})
 }finally{if(id===lease)pendingUntil=0}
}
export default {
 async fetch(req,env,ctx){
  const u=new URL(req.url)
  if(u.origin!=='https://prommx-2311-preview.julenosinger.workers.dev')return new Response(null,{status:404})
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
   if(write)expireSlot()
   const result=await env.EXECUTOR.fetch('https://private.invalid'+u.pathname,write?{
      method:'POST',headers:{'Content-Type':'application/json'},body:await req.arrayBuffer()}:undefined)
   // Return only fields consumed by the client. The private ledger,
   // exceptions, forecasts and server timings never cross this boundary.
   if(write)expireSlot()
   if(!result.ok)return failure(result,fees)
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
    return Response.json({phase:'2.3.11',chains:[99901],execution:ready,approval:ready,relayer:ready,deployments:['0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633']},{headers})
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
