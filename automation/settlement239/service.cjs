'use strict'
// One service per dedicated execution account and release. No key material,
// public signing endpoint, general-purpose RPC forwarding or client calldata.
const {createServer}=require('node:http')
const E=require('../../vault/node_modules/ethers')
const {check}=require('../../vault/intent239.cjs')
const {create}=require('./relay.cjs')
const preview='https://prommx-237-preview.julenosinger.workers.dev'
function handler(relay,origin,wake=()=>{}){
 let active=0,window=0,accepted=0
 return async(req,res)=>{
  const respond=(status,x)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',
   'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS',
   'Vary':'Origin','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(x))}
  if(req.headers.origin&&req.headers.origin!==origin)return respond(403,{error:'ORIGIN'})
  if(req.method==='OPTIONS')return respond(204,{})
  if(req.url==='/health'&&req.method==='GET')return respond(200,relay.health())
  if(req.method==='GET'&&/^\/intent\/0x[a-f0-9]{64}$/.test(req.url)){
   const row=relay.status(req.url.slice(8))
   return row?respond(200,row):respond(404,{error:'UNKNOWN'})
  }
  if(req.method!=='POST'||req.url!=='/intent'||req.headers['content-type']!=='application/json')return respond(405,{error:'REQUEST'})
  const n=Date.now()
  if(n-window>=60000){window=n;accepted=0}
  if(active>=4||++accepted>60)return respond(429,{error:'RATE_LIMIT'})
  active++
  try{
   if(!(Number(req.headers['content-length'])>0&&Number(req.headers['content-length'])<=12288))return respond(413,{error:'LENGTH'})
   let text=''
   for await(const chunk of req){
    text+=chunk.toString('utf8')
    check(text.length<=12288,'LENGTH')
   }
   // The extended budget is reserved for ERC-1271 byte strings only.
   if(Buffer.byteLength(text)>4096){
    let extra
    try{extra=JSON.parse(text).signature}catch{}
    if(typeof extra!=='string'||!E.isHexString(extra,true)||extra.length>8194||Buffer.byteLength(text)-extra.length>4096)
     return respond(413,{error:'LENGTH'})
   }
   const packet=JSON.parse(text)
   check(Object.keys(packet).sort().join(',')==='intent,signature','PACKET')
   const row=await relay.add(packet)
   if(row.stage==='QUEUED')wake()
   return respond(202,row)
  }catch(e){
   const error=['EXPIRED','NONCE_CONFLICT','CAPACITY','FEE_POLICY','SIGNATURE'].includes(e.message)?e.message:'INVALID_OR_UNVERIFIED'
   return respond(409,{error})
  }finally{active--}
 }
}
async function requestProof(input){
 const res=await fetch(preview+'/api/v5/quote',{method:'POST',redirect:'error',credentials:'omit',
  headers:{Origin:preview,'Content-Type':'application/json'},signal:AbortSignal.timeout(16000),body:JSON.stringify(input)})
 const body=await res.json()
 if(!res.ok)return {error:res.status===429?'RPC_THROTTLED':body.error||'NO_PROOF',retryAfterMs:body.retryAfterMs}
 return body
}
// Independent gas-coverage policy. The operator supplies a verified
// upper cost per HYPE, in atomic units of the signed input token. It can
// refuse a job, never increase the signed payout or change trade terms.
function costPolicy(quote,clock=Date.now){
 return async(i,ceiling,head)=>{
  const q=await quote(i.tokenIn,head)
  if(!q||q.verified!==true||q.token!==i.tokenIn||q.anchor!==head.hash||
     !Number.isSafeInteger(q.time)||q.time>clock()||clock()-q.time>=15000||
     typeof q.perHype!=='bigint'||q.perHype<=0n||ceiling<=0n)return false
  return BigInt(i.executorFee)>=(ceiling*q.perHype+10n**18n-1n)/10n**18n
 }
}
// Supervisor runs this only with an independently verified release and a
// non-Treasury transaction signer. The reverse proxy must enforce TLS/IP quotas.
function serve({file,signer,config:c,abi,gasQuote,port=8090,log}){
 const p=require('../v5/runtime234.cjs').plans()[c.network]
 check(p&&c.chain===p.chain&&c.planHash===p.planHash&&c.amm===p.amm&&String(c.tokens)===String(p.tokens)&&
  c.maxSize===p.limits.maxSize&&c.router!==p.amm&&c.implementation===E.getCreateAddress({from:c.router,nonce:1})&&
  E.isHexString(c.implementationHash,32)&&E.isHexString(c.codeHash,32),'PIN')
 check(![...Object.values(p.roles),p.amm,p.mandate,p.proofs,c.router,c.implementation,...p.tokens].includes(E.getAddress(signer.address)),'GAS_ACCOUNT')
 check(c.rpc.length===2&&new Set(c.rpc.map(x=>new URL(x).hostname)).size===2&&c.rpc.every(x=>new URL(x).protocol==='https:')&&
  new URL(c.origin).protocol==='https:'&&new URL(c.origin).origin===c.origin,'ENDPOINTS')
 check(file&&file!==':memory:'&&typeof log==='function'&&typeof gasQuote==='function'&&typeof signer.signTransaction==='function','POLICY')
 const [primary,audit]=c.rpc.map(url=>{
  const req=new E.FetchRequest(url)
  req.timeout=8500
  return new E.JsonRpcProvider(req,c.chain,{cacheTimeout:-1,batchMaxCount:new URL(url).hostname==='rpc.elysium.kinetiq.xyz'?1:16})
 })
 const relay=create({file,signer,config:{...c,mandate:p.mandate},primary,audit,proof:requestProof,abi,price:costPolicy(gasQuote),log})
 const server=createServer({requestTimeout:6000,headersTimeout:5000},handler(relay,c.origin,wake))
 let timer,stopping=false,running=false,requested=false
 function wake(){
  if(stopping)return
  if(running){requested=true;return}
  clearTimeout(timer)
  timer=setTimeout(supervise,0)
 }
 async function supervise(){
  if(running)return
  running=true;requested=false
  let next
  try{next=await relay.tick()}catch{log({stage:'RECONCILIATION_UNAVAILABLE'})}
  running=false
  const quick=next?.stage==='INCLUDED'||next?.stage==='FINALIZED'
  if(!stopping)timer=setTimeout(supervise,requested||quick?0:next?.stage==='PENDING'?550:1250)
  else{relay.close();primary.destroy();audit.destroy()}
 }
 server.listen(port,'127.0.0.1',supervise)
 return {close(){stopping=true;server.close();if(timer)timer.ref()}}
}
module.exports={serve,handler,requestProof,costPolicy}
