// Node 22+ adapter for an independently administered, private egress.
// No public listener, tunable host, ambient credentials or signing API.
// The host injects an approved local address and non-exportable provider key.
import https from 'node:https'
import {isIP} from 'node:net'
import {createHash} from 'node:crypto'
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
function address(x){
 check(typeof x==='string'&&!x.includes('%')&&isIP(x),'ADDRESS')
 if(isIP(x)===4){
  check(!/^(?:0|127)\./.test(x),'ADDRESS')
  return x
 }
 const value=new URL('https://['+x+']/').hostname.slice(1,-1)
 check(!['::','::1'].includes(value)&&!value.startsWith('::ffff:'),'ADDRESS')
 return value
}
function connected(socket,localAddress,url){
 return socket?.authorized===true&&address(socket.localAddress)===address(localAddress)&&
  socket.servername===new URL(url).hostname
}
// Pin the reviewer's public key outside the enrollment packet. The reviewer
// signs both distinct contract digests and both observed egress IPs. Only
// the public Reader/Gateway fields can be copied across the binding boundary.
// No account value or certificate can select a provider or destination.
export async function enrollArchive(packet,reviewerSha256){
 const {trust,localAddress,certificate,review}=structuredClone(packet)
 const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)&&!/^0+$/.test(x)
 const now=Date.now()
 check(hex(reviewerSha256),'REVIEWER')
 check(await attested(trust,'mainnet',now+10000),'LEASE')
 const {authority,liveQuota,signature}=trust
 const {provider,archiveQuota,from,until}=trust.lease
 check(createHash('sha256').update(Buffer.from(authority,'base64')).digest('hex')===reviewerSha256,'REVIEWER')
 const {sharedContract,archiveContract,sharedEgress,archiveEgress,observed}=review
 check(hex(sharedContract)&&hex(archiveContract)&&sharedContract!==archiveContract&&
  address(sharedEgress)!==address(archiveEgress)&&address(sharedEgress)!==address(localAddress)&&
  Number.isSafeInteger(observed)&&observed>=from&&observed<=now,'SEPARATION')
 const accounts=[APPROVED_ACCOUNTS.mainnet,APPROVED_ACCOUNTS.testnet]
 await signed(authority,['PROMMX2312A_BIND_V1',liveQuota,archiveQuota,provider,localAddress,
  from,until,...accounts],certificate)
 await signed(authority,['PROMMX2312A_EGRESS_V1',reviewerSha256,signature,certificate,
  sharedContract,archiveContract,sharedEgress,archiveEgress,observed],review.signature)
 check(Date.now()>=now&&Date.now()+10000<until,'EXPIRED')
 return Object.freeze({authority,liveQuota,lease:Object.freeze({provider,archiveQuota,from,until}),signature})
}
function post(url,body,localAddress,signal){
 return new Promise((resolve,reject)=>{
  // One TLS request from the certified interface. Never follow a redirect,
  // read proxy variables, share a pooled socket or put a receipt in transit.
  const req=https.request(url,{method:'POST',localAddress,agent:false,signal,
   family:isIP(localAddress),servername:new URL(url).hostname,rejectUnauthorized:true,minVersion:'TLSv1.2',
   headers:{'Content-Type':'application/json','Content-Length':body.length,'Accept-Encoding':'identity'}},resolve)
  req.once('error',reject)
  // Verify the actual TLS socket before sending any application bytes.
  req.once('socket',socket=>socket.once('secureConnect',()=>{
   try{
    signal.throwIfAborted()
    check(connected(socket,localAddress,url),'INTERFACE')
    req.end(body)
   }catch(e){req.destroy(e);reject(e)}
  }))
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
export async function createProvider({trust,signingKey,localAddress,certificate,review},reviewerSha256){
 const t=await enrollArchive({trust,localAddress,certificate,review},reviewerSha256)
 check(signingKey instanceof CryptoKey&&signingKey.type==='private'&&!signingKey.extractable&&
  signingKey.algorithm.name==='ECDSA'&&signingKey.algorithm.namedCurve==='P-256'&&
  signingKey.usages.length===1&&signingKey.usages[0]==='sign')
 check(await attested(t,'mainnet',Date.now()+10000))
 const {provider,archiveQuota,from,until}=t.lease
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
   check(connected(socket,localAddress,req.url),'INTERFACE')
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
