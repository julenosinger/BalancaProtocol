'use strict'
// Local diagnostics only. No Worker import, wallet, signer or configurable URL.
const {isDeepStrictEqual}=require('node:util')
const C=require('../chain.cjs'),{check,reason}=require('../config.cjs')
const {fresh}=require('../../vault/positions.cjs')
const {grouped}=require('../group.cjs')
const {create}=require('../../multi/reads.js')
const {profiles}=require('../networks.cjs')
const fleet=require('../fleet.cjs')
const registry=require('../../multi/registry.js')
const methods=new Set(['eth_chainId','eth_getBlockByNumber','eth_call','eth_getCode','eth_getBalance','eth_estimateGas','eth_getTransactionCount','eth_gasPrice'])
function alchemy(key,signal,request=fetch,env='testnet'){
 check(Object.hasOwn(profiles,env),'INVALID_ENVIRONMENT')
 const {alchemy:origin,network,deployment}=profiles[env]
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
 const direct=C.bounded(pool({...network,rpcURL:origin},signal,'position'),signal)
 // Multicall is pinned only on the verified deployment.
 return deployment?grouped(direct,C.a,C.h):direct
}
function current(b){
 check(fresh(Number(C.quantity(b.timestamp))*1000),'STALE_BLOCK')
}
async function snapshot(call,b){
 const state=await C.readAt(call,b)
 current(b)
 return state
}
async function audit(primary,backup,env='testnet'){
 check(Object.hasOwn(profiles,env),'INVALID_ENVIRONMENT')
 const c=registry.get(env),deployed=profiles[env].deployment
 const getHead=deployed?call=>C.head(call):call=>fleet.head(call,c)
 const state=deployed?snapshot:(call,b)=>fleet.contracts(call,c,b)
 // Both endpoints must agree before the fallback can be exercised.
 const heads=await Promise.all([getHead(primary),getHead(backup)])
 const b=heads.reduce((a,c)=>C.quantity(a.number)<=C.quantity(c.number)?a:c)
 const states=await Promise.all([state(primary,b),state(backup,b)])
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
 return {result:'MATCH',block:b,commonFinalized:f.number,chain:c.chain,scope:deployed?'V4':'TOKENS_ONLY',paused:states[0].paused??null,writes:0}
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
async function single(call,env='testnet'){
 check(Object.hasOwn(profiles,env),'INVALID_ENVIRONMENT')
 if(!profiles[env].deployment){
  const c=registry.get(env),block=await fleet.head(call,c)
  return {block,codeHashes:await fleet.contracts(call,c,block),market:null,writes:0}
 }
 const block=await C.head(call)
 const g=await snapshot(call,block)
 return {block,market:g.marketId,paused:g.paused,writes:0}
}
async function main(){
 const [mode,env='testnet']=process.argv.slice(2)
 check(process.argv.length<=4&&Object.hasOwn(profiles,env)&&['--public-only','--compare'].includes(mode),'MODE_REQUIRED')
 const signal=AbortSignal.timeout(90000)
 const io=C.clients(signal,undefined,env)
 const backup=io.call
 if(mode==='--public-only')return {result:'PUBLIC_ONLY',env,snapshot:await single(backup,env)}
 check(!process.stdin.isTTY,'PIPE_REQUIRED')
 check(!process.env.NODE_DEBUG&&!process.env.NODE_DEBUG_NATIVE&&!process.env.NODE_TLS_REJECT_UNAUTHORIZED,'UNSAFE_ENVIRONMENT')
 const key=require('node:fs').readFileSync(0,'utf8').trim()
 const started=Date.now()
 const primary=alchemy(key,signal,fetch,env)
 const checkBoth=(a,b)=>audit(a,b,env)
 const result=await probe(primary,backup,checkBoth,call=>single(call,env))
 const output={...result,env,elapsedMs:Date.now()-started,maySign:false}
 // A rehearsal never switches providers halfway through a proof.
 if(result.source==='Alchemy'&&profiles[env].deployment){
  try{
   const W=require('../policy.cjs'),read={...io,call:primary}
   const state=await C.snapshot(primary),role=C.plan(state).action
   const {info,native}=await W.sources(read)
   if(role==='observe')output.rehearsal={role}
   else{
    const s=await W.simulate(read,role,state,info,native)
    output.rehearsal={role,block:s.simulationBlock,method:s.method,gas:String(s.gas),blocked:s.blocked}
   }
  }catch(error){output.rehearsal={blocked:reason(error)}}
 }
 return output
}
if(require.main===module)main().then(r=>console.log(JSON.stringify(r))).catch(e=>{
 console.error(JSON.stringify({result:'BLOCKED',reason:reason(e),writes:0}))
 process.exitCode=1
})
module.exports={alchemy,audit,probe,single}
