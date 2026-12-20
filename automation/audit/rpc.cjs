'use strict'
// Local diagnostics only. No Worker import, wallet, signer or configurable URL.
const {isDeepStrictEqual}=require('node:util')
const C=require('../chain.cjs'),{check,reason}=require('../config.cjs')
const {fresh}=require('../../vault/positions.cjs')
const {grouped}=require('../group.cjs')
const {create}=require('../../multi/reads.js')
const origin='https://elysium-testnet.g.alchemy.com'
const methods=new Set(['eth_chainId','eth_getBlockByNumber','eth_call','eth_getCode','eth_getBalance'])
function alchemy(key,signal,request=fetch){
 check(typeof key==='string'&&!/^(?:0x)?[a-f0-9]{64}$/i.test(key)&&/^[A-Za-z0-9_-]+$/.test(key),'ALCHEMY_KEY_REQUIRED')
 async function send(url,body,abort,ms){
  check(url===origin&&[].concat(body).every(x=>methods.has(x.method)),'RPC_DENIED')
  const timer=AbortSignal.timeout(ms)
  let response
  try{
   response=await request(origin+'/v2/'+key,{method:'POST',redirect:'manual',credentials:'omit',
    signal:AbortSignal.any([timer,abort,signal]),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  }catch{
   if(timer.aborted)throw Object.assign(Error('Timeout'),{status:408})
   throw Error('Transport failed')
  }
  if(!response.ok){
   await response.body?.cancel()
   throw Object.assign(Error('HTTP'),{status:response.status,retryAfter:response.headers.get('Retry-After')})
  }
  const parts=[]
  let bytes=0
  for await(const chunk of response.body){
   bytes+=chunk.length
   check(bytes<=524288,'RESPONSE_TOO_LARGE')
   parts.push(chunk)
  }
  return JSON.parse(Buffer.concat(parts).toString())
 }
 const pool=create(send,{capacity:1,spacing:550,timeout:8500})
 return grouped(C.bounded(pool({...C.network,rpcURL:origin},signal,'position'),signal),C.a,C.h)
}
function current(b){
 check(fresh(Number(C.quantity(b.timestamp))*1000),'STALE_BLOCK')
}
async function snapshot(call,b){
 const state=await C.readAt(call,b)
 current(b)
 return state
}
async function audit(primary,backup){
 // Both endpoints must agree before the fallback can be exercised.
 const heads=await Promise.all([C.head(primary),C.head(backup)])
 const b=heads.reduce((a,c)=>C.quantity(a.number)<=C.quantity(c.number)?a:c)
 const states=await Promise.all([snapshot(primary,b),snapshot(backup,b)])
 check(isDeepStrictEqual(...states),'STATE_MISMATCH')
 const finals=await Promise.all([primary,backup].map(async call=>{
  const f=await call('eth_getBlockByNumber',['finalized',false])
  check(C.hash(f?.hash)&&C.quantity(f.number)>0n&&C.quantity(f.number)<=C.quantity(b.number)&&
    C.quantity(f.timestamp)>0n&&C.quantity(f.timestamp)<=C.quantity(b.timestamp),'BAD_FINALITY')
  return f
 }))
 const f=finals.reduce((a,c)=>C.quantity(a.number)<=C.quantity(c.number)?a:c)
 await Promise.all([primary,backup].map(async (call,i)=>{
  await C.canonical(call,finals[i])
  if(finals[i]!==f)await C.canonical(call,f)
 }))
 await Promise.all([primary,backup].map(call=>C.canonical(call,b)))
 current(b)
 return {result:'MATCH',block:b,commonFinalized:f.number,paused:states[0].paused,writes:0}
}
// No mixed snapshots. Only a transient error after the two-source check
// permits one independent, fully revalidated public snapshot.
async function probe(primary,backup,compare=audit,read=single){
 const evidence=await compare(primary,backup)
 try{return {evidence,source:'Alchemy',snapshot:await read(primary)}}
 catch(error){
  if(![408,502,503,504].includes(error.status))throw error
  return {evidence,source:'Elysium public',cause:error.status,snapshot:await read(backup)}
 }
}
async function single(call){
 const block=await C.head(call)
 const g=await snapshot(call,block)
 return {block,market:g.marketId,paused:g.paused,writes:0}
}
async function main(){
 const mode=process.argv[2]
 check(process.argv.length===3&&['--public-only','--compare'].includes(mode),'MODE_REQUIRED')
 const signal=AbortSignal.timeout(60000)
 const backup=C.clients(signal).call
 if(mode==='--public-only')return {result:'PUBLIC_ONLY',snapshot:await single(backup)}
 check(!process.stdin.isTTY,'PIPE_REQUIRED')
 check(!process.env.NODE_DEBUG&&!process.env.NODE_DEBUG_NATIVE&&!process.env.NODE_TLS_REJECT_UNAUTHORIZED,'UNSAFE_ENVIRONMENT')
 const key=require('node:fs').readFileSync(0,'utf8').trim()
 return probe(alchemy(key,signal),backup)
}
if(require.main===module)main().then(r=>console.log(JSON.stringify(r))).catch(e=>{
 console.error(JSON.stringify({result:'BLOCKED',reason:reason(e),writes:0}))
 process.exitCode=1
})
module.exports={alchemy,audit,probe,single}
