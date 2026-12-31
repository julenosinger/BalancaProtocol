// Private service binding only, no public routes. ARCHIVE_VPC is an HTTP
// VPC Service with HTTPS, verify_full, private CA and client certificate.
// This is the sole caller of that binding. Never use the global fetch.
const accounts=ARCHIVE_ACCOUNTS
const host='https://archive-2312a.internal'
const challenge='x-archive-challenge',ttl='x-archive-deadline',receipt='x-archive-receipt'
const trace=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const refused=(status,hint)=>new Response(null,{status,headers:hint?{'retry-after':hint}:{}})
function check(v){if(!v)throw Error('ARCHIVE_LINK')}
async function bytes(body,limit,signal){
 const reader=body.getReader(),out=new Uint8Array(limit)
 let used=0,complete=false
 const abort=()=>reader.cancel().catch(()=>{})
 try{
  signal.throwIfAborted()
  signal.addEventListener('abort',abort,{once:true})
  for(;;){
   const {done,value}=await reader.read()
   signal.throwIfAborted()
   if(done)break
   check(used+value.length<=limit)
   out.set(value,used)
   used+=value.length
  }
  check(used)
  complete=true
  return out.slice(0,used)
 }finally{
  signal.removeEventListener('abort',abort)
  if(!complete)abort()
  reader.releaseLock()
 }
}
export default {
 async fetch(req,env){
  const net=req.url==='https://api.hyperliquid.xyz/info'?'mainnet':
   req.url==='https://api.hyperliquid-testnet.xyz/info'?'testnet':null
  if(!net||req.method!=='POST')return refused(404)
  let signal,raw,headers,deadline
  try{
   const h=req.headers,id=h.get(challenge),end=h.get(ttl),now=Date.now()
   const names=['accept','accept-encoding','content-type','content-length','host','user-agent',challenge,ttl]
   check([...h.keys()].every(k=>names.includes(k))&&(!h.has('host')||h.get('host')===new URL(req.url).host))
   check(h.get('content-type')==='application/json'&&trace.test(id)&&/^\d{13}$/.test(end))
   deadline=Number(end)
   check(deadline>now&&deadline-now<=125000)
   signal=AbortSignal.any([req.signal,AbortSignal.timeout(deadline-now)])
   raw=await bytes(req.body,1024,signal)
   check(!h.has('content-length')||h.get('content-length')===String(raw.length))
   const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw)
   const {type,user,startTime,endTime}=JSON.parse(text)
   check(['userFunding','userNonFundingLedgerUpdates','userFillsByTime'].includes(type)&&user===accounts[net]&&
    Number.isSafeInteger(startTime)&&Number.isSafeInteger(endTime)&&endTime-startTime===86400000&&
    endTime<=Date.now()&&endTime>=Date.now()-125000&&text===JSON.stringify({type,user,startTime,endTime}))
   headers={'content-type':'application/json','accept-encoding':'identity',[challenge]:id,[ttl]:end}
  }catch{return refused(signal?.aborted?503:403)}
  try{
   if(!env.ARCHIVE_VPC||typeof env.ARCHIVE_VPC.fetch!=='function'||Date.now()>=deadline)return refused(503)
   signal.throwIfAborted()
   const r=await env.ARCHIVE_VPC.fetch(host+'/v1/'+net,{
    method:'POST',body:raw,headers,signal,redirect:'manual',credentials:'omit',cache:'no-store'})
   const hint=r.headers.get('retry-after'),proof=r.headers.get(receipt)
   if(r.status!==200||r.redirected||hint!==null||!proof||!/^[a-zA-Z0-9+/]{86}==$/.test(proof)||
      r.headers.get('content-type')!=='application/json'||!['identity',null].includes(r.headers.get('content-encoding'))){
    await r.body?.cancel().catch(()=>{})
    return refused([409,429,503].includes(r.status)?r.status:503,hint)
   }
   const page=await bytes(r.body,2097152,signal)
   check(Date.now()<deadline)
   // The original archiveRoute still validates the signature and both hashes.
   return new Response(page,{headers:{'content-type':'application/json','cache-control':'no-store',[receipt]:proof}})
  }catch{return refused(503)}
 }
}
