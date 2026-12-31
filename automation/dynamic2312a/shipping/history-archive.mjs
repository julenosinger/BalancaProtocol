// Authenticated, optional history gateway. This module does not mint leases,
// select hosts supplied by callers, or silently use the ordinary Info egress.
const bytes=s=>new TextEncoder().encode(s)
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)))
function decode(s,n=256){
 if(typeof s!=='string'||!s.length||s.length>n||!/^[a-zA-Z0-9+/]+={0,2}$/.test(s))throw Error('ARCHIVE_FORMAT')
 const v=Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 if(b64(v)!==s)throw Error('ARCHIVE_FORMAT')
 return v
}
async function verify(spki,signature,fields){
 const key=await crypto.subtle.importKey('spki',decode(spki),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
 const raw=decode(signature,96)
 return raw.byteLength===64&&crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,raw,bytes(JSON.stringify(fields)))
}
const digest=async data=>b64(await crypto.subtle.digest('SHA-256',data))
const tag=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)&&!/^0+$/.test(x)
export async function attested(trust,network,deadline,now=Date.now()){
 try{
  const {authority,liveQuota,lease,signature}=trust
  const {provider,archiveQuota,from,until}=lease
  if(!Number.isSafeInteger(now)||!Number.isSafeInteger(deadline)||deadline<=now||deadline-now>125000||
    !Number.isSafeInteger(from)||!Number.isSafeInteger(until)||from>now||until<deadline||
    !tag(liveQuota)||!tag(archiveQuota)||liveQuota===archiveQuota||authority===provider||
    !['mainnet','testnet'].includes(network))return false
  // A separately pinned reviewer guarantees that both audited quota IDs,
  // the independent provider key and its joint ceiling apply through expiry.
  return await verify(authority,signature,['PROMMX2312A_HISTORY_V1',liveQuota,archiveQuota,provider,
   'HYPER_INFO','HYPER_INFO_TEST',1200,from,until])
 }catch{return false}
}
export const base='https://archive.invalid/'
const receipt='X-Archive-Receipt'
const challenge='X-Archive-Challenge'
const ttl='X-Archive-Deadline'
const trace=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const api=network=>network==='mainnet'?'https://api.hyperliquid.xyz/info':'https://api.hyperliquid-testnet.xyz/info'
export async function bounded(r,limit,signal){
 let total=0
 const chunks=[]
 for await(const part of r.body){
  signal.throwIfAborted()
  total+=part.length
  if(total>limit)throw Error('RESPONSE_SIZE')
  chunks.push(part)
 }
 const result=new Uint8Array(total)
 let offset=0
 for(const part of chunks){result.set(part,offset);offset+=part.length}
 return result
}
function fail(status,retry){
 return new Response(null,{status,headers:retry?{'Retry-After':retry}:{}})
}
export function archiveRoute(env,network,deadline){
 const {ARCHIVE_TRUST:trust,ARCHIVE_CAPACITY:capacity,ARCHIVE_EGRESS:gateway}=env
 if(!trust||typeof capacity?.fetch!=='function'||typeof gateway?.fetch!=='function'||
    capacity===env.RPC_CAPACITY||gateway===env.LEGACY_READ)return {}
 let ready=false,used=false
 return {
  authorizeIsolation:async x=>{
   ready=x.network===network&&x.deadline===deadline&&!x.signal.aborted&&await attested(trust,network,deadline)
   return ready
  },
  archive:{capacity,async send(url,init){
   if(!ready||used||url!==api(network)||init.method!=='POST'||Date.now()>=deadline)throw Error('ARCHIVE_REJECTED')
   used=true
   const nonce=crypto.randomUUID()
   const r=await gateway.fetch(base+network,{method:'POST',redirect:'manual',signal:init.signal,body:init.body,
    headers:{'Content-Type':'application/json',[challenge]:nonce,[ttl]:String(deadline)}})
   if(r.status!==200||r.redirected||r.headers.has('Retry-After')){
    await r.body?.cancel()
    return fail([409,429,503].includes(r.status)?r.status:503,r.headers.get('Retry-After'))
   }
   const body=await bounded(r,2097152,init.signal)
   // The packet signer is independent from the issuer of the quota lease.
   // No bearer material or signature is forwarded to a browser.
   const {archiveQuota,provider}=trust.lease
   const valid=await verify(provider,r.headers.get(receipt),['PROMMX2312A_PAGE_V1',archiveQuota,
     network,nonce,deadline,await digest(bytes(init.body)),await digest(body)])
   if(!valid||Date.now()>=deadline)throw Error('ARCHIVE_RECEIPT')
   return new Response(body,{headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
  }}
 }
}
// The upstream is a separately deployed provider adapter. It must supply
// signed raw response bytes. No host, account or query comes from the browser.
export default {
 async fetch(req,env){
  const network=req.url.slice(base.length)
  if(req.method!=='POST'||!['mainnet','testnet'].includes(network)||req.url!==base+network)return fail(404)
  try{
   const deadline=Number(req.headers.get(ttl)),nonce=req.headers.get(challenge)
   if(!nonce||!trace.test(nonce)||!await attested(env.ARCHIVE_TRUST,network,deadline))return fail(403)
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(await bounded(req,1024,req.signal))
   const {type,user,startTime,endTime}=JSON.parse(raw)
   if(!['userFunding','userNonFundingLedgerUpdates','userFillsByTime'].includes(type)||user!==ARCHIVE_ACCOUNTS[network]||
     !Number.isSafeInteger(startTime)||!Number.isSafeInteger(endTime)||endTime-startTime!==86400000||
     endTime>Date.now()||endTime<Date.now()-125000||raw!==JSON.stringify({type,user,startTime,endTime}))return fail(403)
   if(deadline<=Date.now())return fail(503)
   const r=await env.ARCHIVE_UPSTREAM.fetch(api(network),{method:'POST',redirect:'manual',
    body:raw,signal:AbortSignal.any([req.signal,AbortSignal.timeout(deadline-Date.now())]),
    headers:{'Content-Type':'application/json',[challenge]:nonce,[ttl]:String(deadline)}})
   if(r.status!==200||r.redirected||r.headers.has('Retry-After')||!r.headers.has(receipt)){
    await r.body?.cancel()
    return fail([409,429,503].includes(r.status)?r.status:503,r.headers.get('Retry-After'))
   }
   return new Response(r.body,{headers:{[receipt]:r.headers.get(receipt),'Content-Type':'application/json'}})
  }catch{return fail(503)}
 }
}
