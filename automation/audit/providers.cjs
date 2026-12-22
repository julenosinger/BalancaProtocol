'use strict'
// Compare decoded records independent of asynchronous field insertion order.
function isDeepStrictEqual(a,b){
 if(Object.is(a,b))return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
 return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&isDeepStrictEqual(a[k],b[k]))
}
const C=require('../chain.cjs'),{check,reason}=require('../config.cjs')
const {fresh}=require('../../vault/positions.cjs')
const {grouped}=require('../group.cjs')
const {create}=require('../../multi/reads.js')
const {profiles}=require('../networks.cjs')
const fleet=require('../fleet.cjs')
const registry=require('../../multi/registry.js')
const methods=new Set(['eth_chainId','eth_getBlockByNumber','eth_call','eth_getCode','eth_getBalance','eth_estimateGas','eth_getTransactionCount','eth_gasPrice'])
const extra=Object.freeze({
 'hyperevm-mainnet':'https://hyperliquid-mainnet.g.alchemy.com',
 'hyperevm-testnet':'https://hyperliquid-testnet.g.alchemy.com',
 'arc-mainnet':'https://arc-mainnet.g.alchemy.com',
 'arc-testnet':'https://arc-testnet.g.alchemy.com'
})
function alchemy(key,signal,request=fetch,env='testnet',meter=null,selected=env){
 check(Object.hasOwn(profiles,env),'INVALID_ENVIRONMENT')
 const network=registry.get(selected)
 check(network.env===env&&(selected===env||Object.hasOwn(extra,selected)),'WRONG_TARGET')
 const origin=selected===env?profiles[env].alchemy:extra[selected]
 const deployment=selected===env&&profiles[env].deployment
 check(typeof key==='string'&&!/^(?:0x)?[a-f0-9]{64}$/i.test(key)&&/^[A-Za-z0-9_-]+$/.test(key),'ALCHEMY_KEY_REQUIRED')
 async function send(url,body,abort,ms){
  check(url===origin&&[].concat(body).every(x=>methods.has(x.method)),'RPC_DENIED')
  meter?.charge(body)
  const start=Date.now()
  const timer=AbortSignal.timeout(ms)
  let response
  try{
   response=await request(origin+'/v2/'+key,{method:'POST',redirect:'manual',credentials:'omit',
    signal:AbortSignal.any([timer,abort,signal]),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  }catch{
   meter?.record(start,0)
   if(timer.aborted)throw Object.assign(Error('Timeout'),{status:408})
   throw Error('Transport failed')
  }
  meter?.record(start,response.status,response.headers.get('Retry-After'))
  if(!response.ok){
   await response.body?.cancel()
   throw Object.assign(Error('HTTP '+response.status),{status:response.status,retryAfter:response.headers.get('Retry-After')})
  }
  const parts=[]
  let bytes=0
  for await(const chunk of response.body){
   bytes+=chunk.length
   check(bytes<=524288,'RESPONSE_TOO_LARGE')
   parts.push(chunk)
  }
  const decoder=new TextDecoder()
  return JSON.parse(parts.map(chunk=>decoder.decode(chunk,{stream:true})).join('')+decoder.decode())
 }
 const pool=create(send,{capacity:1,spacing:550,timeout:8500})
 const direct=C.bounded(pool({...network,rpcURL:origin},signal,'position'),signal)
 // Multicall is pinned only on the verified deployment.
 const call=deployment?grouped(direct,C.a,C.h,deployment):direct
 return async(...args)=>{
  try{return await call(...args)}
  catch(e){
   // The pool wraps an exhausted retry in a cooldown error without status.
   // Recover only our own precise transport markers, never JSON-RPC error text.
   const marker=e.temporary&&e.message.match(/ · (HTTP (408|502|503|504)|Timeout) · retry in [0-9]+s$/)
   if(marker&&!e.status)e.status=Number(marker[2]||408)
   throw e
  }
 }
}
function current(b){
 check(fresh(Number(C.quantity(b.timestamp))*1000),'STALE_BLOCK')
}
async function snapshot(call,b){
 const state=await C.monitorAt(call,b)
 current(b)
 return state
}
async function audit(primary,backup,env='testnet',metrics){
 check(Object.hasOwn(profiles,env),'INVALID_ENVIRONMENT')
 const c=registry.get(env),deployed=profiles[env].deployment
 const getHead=deployed?call=>C.head(call):call=>fleet.head(call,c)
 const state=deployed?snapshot:(call,b)=>fleet.contracts(call,c,b)
 // Both endpoints must agree before the fallback can be exercised.
 // Read the finalized anchor in the same initial envelope as the head.
 // Recheck each distinct height after the state read. Never renew b.timestamp.
 const [heads,finals]=await Promise.all([
  Promise.all([getHead(primary),getHead(backup)]),
  Promise.all([primary,backup].map(call=>call('eth_getBlockByNumber',['finalized',false])))
 ])
 const b=heads.reduce((a,c)=>C.quantity(a.number)<=C.quantity(c.number)?a:c)
 async function timed(fn,name){
  const t=Date.now()
  try{return await state(fn,b)}finally{if(metrics)metrics[name]=Date.now()-t}
 }
 if(metrics){
  metrics.headAgeMs=Date.now()-Number(C.quantity(b.timestamp))*1000
  metrics.headGap=String(BigInt(heads[0].number)-BigInt(heads[1].number))
 }
 current(b)
 const states=await Promise.all([timed(primary,'alchemyStateMs'),timed(backup,'publicStateMs')])
 check(isDeepStrictEqual(...states),'STATE_MISMATCH')
 for(const f of finals)check(C.hash(f?.hash)&&C.quantity(f.number)>0n&&C.quantity(f.number)<=C.quantity(b.number)&&
    C.quantity(f.timestamp)>0n&&C.quantity(f.timestamp)<=C.quantity(b.timestamp),'BAD_FINALITY')
 const f=finals.reduce((a,c)=>C.quantity(a.number)<=C.quantity(c.number)?a:c)
 await Promise.all([primary,backup].map(async (call,i)=>{
  const checks=new Map()
  for(const header of [b,finals[i],f]){
   const other=checks.get(header.number)
   check(!other||other.hash===header.hash&&other.timestamp===header.timestamp,'REORG')
   checks.set(header.number,header)
  }
  await Promise.all([...checks.values()].map(header=>C.canonical(call,header)))
 }))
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
module.exports={alchemy,audit,probe,single}
