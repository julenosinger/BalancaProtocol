// No custody in the public application. Relay only explicitly scoped intent calls.
import app from './candidate.mjs'
const base='https://prommx-237-preview.julenosinger.workers.dev'
const reads=new Set(['/api/v5/live','/api/v5/pool','/api/v5/history','/api/v5/release','/api/v5/quorum',
 '/api/v5/margin','/api/v5/mandate-log','/api/v5/funding','/api/v5/native','/api/v5/guardian-receipt',
 '/api/v5/fee-receipt','/api/live','/api/market','/api/protocol','/api/protocol/health','/api/wallet'])
const headers={'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}
export default {
 async fetch(req,env,ctx){
  const u=new URL(req.url)
  if(u.origin!=='https://prommx-2310-preview.julenosinger.workers.dev')return new Response(null,{status:404})
  // Start the public fee snapshot while the browser is loading the app.
  // The executor coalesces concurrent requests and enforces quote expiry.
  // Only a new, anonymous, read-only request crosses the binding.
  if(req.method==='GET'&&u.pathname==='/'&&u.searchParams.get('v5')==='99901'&&env?.EXECUTOR&&ctx?.waitUntil){
   ctx.waitUntil(env.EXECUTOR.fetch('https://private.invalid/intent/fees')
    .then(r=>r.arrayBuffer()).then(()=>undefined).catch(()=>{}))
  }
  if(u.pathname==='/'&&!u.search&&(req.method==='GET'||req.method==='HEAD')){
   return new Response(null,{status:302,headers:{'Location':'/?v5=99901#mainnet/overview','Cache-Control':'no-store'}})
  }
  if(u.pathname==='/intent'||u.pathname.startsWith('/intent/')){
   const write=req.method==='POST'&&u.pathname==='/intent'
   const read=req.method==='GET'&&/^\/intent\/(?:fees|0x[a-f0-9]{64}|activity\/0x[a-fA-F0-9]{40})$/.test(u.pathname)
   if(!(read||write)||u.search)return new Response(null,{status:404})
   if(write&&(req.headers.get('origin')!==u.origin||req.headers.get('content-type')!=='application/json'||
     !(Number(req.headers.get('content-length'))>0&&Number(req.headers.get('content-length'))<=12288)))return new Response(null,{status:403})
   const result=await env.EXECUTOR.fetch('https://private.invalid'+u.pathname,write?{
      method:'POST',headers:{'Content-Type':'application/json'},body:await req.arrayBuffer()}:undefined)
   // Return only fields consumed by the client. The private ledger,
   // exceptions, forecasts and server timings never cross this boundary.
   if(!result.ok)return Response.json({error:result.status===429?'BUSY':'UNAVAILABLE'},{status:result.status,headers})
   const value=await result.json()
   if(u.pathname==='/intent/fees'){
    const {chain,router,at,until,executorFees,frame}=value
    if(!frame)return Response.json({error:'NO_MARKET'},{status:503,headers})
    const pick=(v,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,v[k]]))
    const publicFrame={...pick(frame,'market chain plan at until height hash'),
     state:pick(frame.state,'economicExposure target maxSize whype usdc'),
     feed:pick(frame.feed,'mark oracle depth time spread volatility slippage funding')}
    // Return only the user-facing projected gas cost, never the internal tariff data.
    const {units,price}=value
    const positive=(n,max)=>/^[1-9][0-9]{0,14}$/.test(String(n))&&BigInt(n)<=max
    const gasEstimateWei=Array.isArray(units)&&units.length===2&&units.every(n=>positive(n,1234782n))&&positive(price,507000000n)
     ?units.map(n=>String(BigInt(n)*BigInt(price))):undefined
    return Response.json({chain,router,at,until,executorFees,gasEstimateWei,frame:publicFrame},{headers})
   }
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
    const f=await env.EXECUTOR.fetch('https://private.invalid/intent/fees')
    return Response.json({phase:'2.3.10',chains:[99901],execution:f.ok,approval:f.ok,relayer:f.ok,deployments:['0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633']},{headers})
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
