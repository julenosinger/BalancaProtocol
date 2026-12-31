// Node 22+ adapter for an independently administered, private egress.
// No public listener, tunable host, ambient credentials or signing API.
// The host injects an approved local address and non-exportable provider key.
import https from 'node:https'
import {isIP} from 'node:net'
import {Readable} from 'node:stream'
import {attested,bounded as bytesOf} from './history-archive.mjs'
const alg={name:'ECDSA',hash:'SHA-256'}
const record=v=>Buffer.from(JSON.stringify(v))
const sign=async(k,x)=>Buffer.from(await crypto.subtle.sign(alg,k,record(x))).toString('base64')
const digest=async b=>Buffer.from(await crypto.subtle.digest('SHA-256',b)).toString('base64')
async function signed(spki,x,sig){
 check(typeof sig==='string'&&sig.length===88&&Buffer.from(sig,'base64').toString('base64')===sig)
 const key=await crypto.subtle.importKey('spki',Buffer.from(spki,'base64'),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
 check(await crypto.subtle.verify(alg,key,Buffer.from(sig,'base64'),record(x)),'PROVIDER_SIGNATURE')
}
const blocked=(status,retry)=>new Response(null,{status,headers:retry?{'Retry-After':retry}:{}})
const networkOf=url=>url==='https://api.hyperliquid.xyz/info'?'mainnet':
 url==='https://api.hyperliquid-testnet.xyz/info'?'testnet':null
const header='X-Archive-Challenge',expires='X-Archive-Deadline'
const challenge=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
function post(url,body,localAddress,signal){
 return new Promise((resolve,reject)=>{
  // One TLS request from the certified interface. Never follow a redirect,
  // read proxy variables, share a pooled socket or put a receipt in transit.
  const req=https.request(url,{method:'POST',localAddress,agent:false,signal,
   family:isIP(localAddress),rejectUnauthorized:true,minVersion:'TLSv1.2',
   headers:{'Content-Type':'application/json','Content-Length':body.length,'Accept-Encoding':'identity'}},resolve)
  req.once('error',reject)
  req.end(body)
 })
}
async function envelope(req,t){
 const network=networkOf(req.url)
 const nonce=req.headers.get(header),deadline=Number(req.headers.get(expires))
 check(network&&req.method==='POST'&&req.headers.get('Content-Type')==='application/json'&&
  challenge.test(nonce)&&await attested(t,network,deadline))
 const signal=AbortSignal.any([req.signal,AbortSignal.timeout(Math.max(1,deadline-Date.now()))])
 const cancel=()=>req.body?.cancel().catch(()=>{})
 // The bounded input reader owns its lock. Abort expired input even when no
 // subsequent chunk arrives. No quota has been consumed at this stage.
 const input=req.body?.getReader()
 check(input)
 const abort=()=>input.cancel().catch(()=>{})
 let raw
 try{
  signal.throwIfAborted()
  signal.addEventListener('abort',abort,{once:true})
  const parts=[];let size=0
  for(;;){
   const {value,done}=await input.read()
   signal.throwIfAborted()
   if(done)break
   size+=value.length
   check(size<=1024)
   parts.push(value)
  }
  raw=Buffer.concat(parts,size)
 }finally{
  signal.removeEventListener('abort',abort)
  input.releaseLock()
  if(!raw)cancel()
 }
 const q=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(raw))
 const {type,user,startTime,endTime}=q
 check(feeds.includes(type)&&user===APPROVED_ACCOUNTS[network]&&uint(startTime)&&uint(endTime)&&
  endTime-startTime===86400000&&endTime<=Date.now()&&endTime>=Date.now()-125000&&
  raw.equals(record({type,user,startTime,endTime})))
 return {q,network,nonce,deadline,signal,raw}
}
export async function createProvider({trust,signingKey,localAddress,certificate}){
 const t=structuredClone(trust)
 check(isIP(localAddress)&&!['0.0.0.0','::','::1'].includes(localAddress)&&!localAddress.startsWith('127.'))
 check(signingKey instanceof CryptoKey&&signingKey.type==='private'&&!signingKey.extractable&&
  signingKey.algorithm.name==='ECDSA'&&signingKey.algorithm.namedCurve==='P-256'&&
  signingKey.usages.length===1&&signingKey.usages[0]==='sign')
 check(await attested(t,'mainnet',Date.now()+10000))
 const {provider,archiveQuota,from,until}=t.lease
 const binding=['PROMMX2312A_BIND_V1',t.liveQuota,archiveQuota,provider,localAddress,from,until,
  APPROVED_ACCOUNTS.mainnet,APPROVED_ACCOUNTS.testnet]
 await signed(t.authority,binding,certificate)
 const pair=['PROMMX2312A_KEY_CHECK_V1',crypto.randomUUID()]
 await signed(provider,pair,await sign(signingKey,pair))
 // The shared cross-chain archive DO remains mandatory. The local cap is
 // additional protection on the provider process, never a quota multiplier.
 let busy=false,last=Date.now(),reopen=0,debits=[]
 const recent=new Map()
 return Object.freeze({async fetch(input,init){
  let req,e
  try{
   req=new Request(input,init)
   e=await envelope(req,t)
  }catch{return blocked(403)}
  const {q,raw,signal,network,nonce,deadline}=e
  const now=Date.now(),units=q.type==='userFillsByTime'?120:520
  if(now<last||now>=deadline||signal.aborted||now<from||deadline>until)return blocked(503)
  last=now
  for(const [key,bound] of recent)if(bound<=now)recent.delete(key)
  if(recent.has(nonce))return blocked(409)
  debits=debits.filter(d=>d.time>now-60000)
  if(reopen>now)return blocked(429,String(Math.ceil((reopen-now)/1000)))
  if(busy||debits.filter(d=>d.time>now-1000).length>=2)return blocked(429,'1')
  if(debits.reduce((sum,d)=>sum+d.units,units)>1200)
   return blocked(429,String(Math.max(1,Math.ceil((debits[0].time+60000-now)/1000))))
  busy=true
  recent.set(nonce,deadline)
  debits.push({time:now,units})
  let response
  try{
   response=await post(req.url,raw,localAddress,signal)
   const {headers,statusCode,socket}=response
   check(socket?.authorized===true&&socket.localAddress===localAddress&&socket.servername===new URL(req.url).hostname)
   const retry=headers['retry-after']
   if(statusCode!==200||retry!==undefined){
    if(statusCode===429||retry!==undefined){
     const ms=retry===undefined?2000:/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()
     const duration=Number.isSafeInteger(ms)?Math.max(1000,ms):Number.MAX_SAFE_INTEGER-Date.now()-86400000
     reopen=Math.max(reopen,Date.now()+duration)
    }
    return blocked([409,429,503].includes(statusCode)?statusCode:503,
     reopen>Date.now()?String(Math.ceil((reopen-Date.now())/1000)):null)
   }
   check(/^application\/json(?:\s*;|$)/i.test(headers['content-type'])&&
    [undefined,'identity'].includes(headers['content-encoding']))
   const data=await bytesOf(new Response(Readable.toWeb(response)),2097152,signal)
   check(response.complete===true)
   // Reuse the exact history parser pinned by capacity-provider.cjs. Sign the
   // untouched bytes, including boundary pages. No synthetic empty results.
   const validated=await bounded(new Response(data),q,signal)
   check(validated.headers.has('x-history-page'))
   await validated.body.cancel()
   signal.throwIfAborted()
   const receipt=await sign(signingKey,['PROMMX2312A_PAGE_V1',archiveQuota,network,nonce,
    deadline,await digest(raw),await digest(data)])
   signal.throwIfAborted()
   check(Date.now()>=now&&Date.now()<deadline&&Date.now()<=until)
   return new Response(data,{headers:{'X-Archive-Receipt':receipt,'Content-Type':'application/json','Cache-Control':'no-store'}})
  }catch{return blocked(503)}
  finally{response?.destroy();busy=false}
 }})
}
