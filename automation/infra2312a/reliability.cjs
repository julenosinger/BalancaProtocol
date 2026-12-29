'use strict'
const {code,failure}=require('../v5/failure235.cjs')
function retry(value,now=Date.now()){
 if(!value)return 0
 const n=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-now
 return Number.isFinite(n)&&n>0?n:0
}
const sources=new Set(['DRPC','PUBLICNODE','KINETIQ'])
const types={eth_getTransactionReceipt:'receipt',eth_getTransactionByHash:'receipt',eth_getTransactionCount:'nonce',
 eth_estimateGas:'estimate',eth_gasPrice:'gas',eth_maxPriorityFeePerGas:'gas',eth_feeHistory:'gas',eth_getBalance:'balance',
 eth_getBlockByNumber:'header',eth_getBlockByHash:'header',eth_chainId:'identity',eth_getCode:'identity',eth_blockNumber:'header',
 eth_getStorageAt:'state',eth_call:'simulation'}
function label(q){
 if(q.method==='eth_call'&&typeof q.params?.[0]?.data==='string'&&q.params[0].data.startsWith('0x7ecebe00'))return 'nonce'
 if(q.method==='eth_call'&&typeof q.params?.[0]?.data==='string'&&q.params[0].data.startsWith('0xdd62ed3e'))return 'allowance'
 return types[q.method]
}
// Transport-level governor. One instance belongs to one vetted provider.
// Only identical, simultaneous, height-pinned batches may share a read.
// No values survive the request, including errors, nonces or allowances.
const pinned=new Set(['eth_getCode','eth_getStorageAt','eth_getBalance','eth_call'])
const tags=new Set(['OK','TIMEOUT','RPC_THROTTLED','RPC_UNAVAILABLE','READ_ERROR','NO_BATCH','BAD_RPC','BUSY'])
function signature(batch){
 if(!batch.every(q=>pinned.has(q.method)&&Number.isSafeInteger(q.id)&&
  Array.isArray(q.params)&&q.params.length===(q.method==='eth_getStorageAt'?3:2)&&
  /^0x[0-9a-f]+$/i.test(q.params.at(-1))))return null
 if(new Set(batch.map(q=>q.id)).size!==batch.length)return null
 // Preserve ordering. A different request scope or different call parameters
 // (including from, value and gas) produce a separate upstream read.
 return JSON.stringify(batch.map(q=>[q.method,q.params]))
}
function copyRows(original,batch,rows){
 if(!Array.isArray(rows)||rows.length!==batch.length)throw Error('BAD_RPC')
 const byId=new Map(rows.map(x=>[x?.id,x]))
 if(byId.size!==rows.length)throw Error('BAD_RPC')
 return batch.map((q,j)=>{
  const x=byId.get(original[j].id)
  if(!x||((x.error!=null)===Object.hasOwn(x,'result')))throw Error('BAD_RPC')
  return {...x,id:q.id}
 })
}
function control(source,emit=x=>console.log(JSON.stringify(x)),clock=Date.now){
 if(!sources.has(source))throw Error('RPC_SOURCE')
 const pending=new Map(),meta=new WeakMap()
 let seq=0,until=0,errors=0,starts=[],probe=null,kind='RPC_THROTTLED',generation=0
 let joined=0,waiting=0,running=0
 const active=()=>Math.max(0,until-clock())
 const health=()=>({state:active()?'OPEN':probe?'PROBING':until?'HALF_OPEN':errors?'DEGRADED':'HEALTHY',
  wait:active(),running,waiting,joined,failures:errors})
 function trace(batch){
  if(!meta.has(batch))meta.set(batch,{request:++seq,at:clock(),attempt:0,cycle:generation})
  return meta.get(batch)
 }
 function report(batch,state,reason,http=null,rpc=null,ms=0,inflight=0){
  const t=trace(batch),safe=x=>Number.isSafeInteger(x)&&x>=0?x:0
  // Never log IDs from JSON-RPC, RPC parameters, URLs or exception strings.
  try{emit({event:'p2312a.read',source,request:t.request,attempt:t.attempt,at:safe(t.at),
   methods:[...new Set(batch.map(q=>q.method).filter(m=>Object.hasOwn(types,m)))],
   kinds:[...new Set(batch.map(label).filter(Boolean))],n:batch.length,ms:safe(ms),
   elapsedMs:safe(clock()-t.at),inflight:safe(inflight),queued:waiting,state,
   reason:tags.has(reason)?reason:'OTHER',http:Number.isInteger(http)?http:null,
   code:Number.isInteger(rpc)?rpc:null,wait:active(),circuit:health().state})}catch{}
 }
 function guard(){
  const wait=active()
  if(wait)throw Object.assign(Error(kind),{wait2312:wait})
  if(probe)throw Error('BUSY')
 }
 function signal(batch,reason,http,rpc,header,ms,inflight){
  const now=clock(),hint=retry(header,now),t=trace(batch)
  if(!t.attempt)t.attempt=1
  const probing=probe===t
  if(probing)probe=null
  const local=t.blocked||reason==='BUSY'||(http==null&&rpc==null&&reason==='RPC_THROTTLED'&&active()>0)
  const state=local?'LOCAL_LIMIT':reason==='OK'?(probing||t.attempt>1?'RECOVERED':'OK'):
   http===429?'HTTP_LIMIT':reason==='RPC_THROTTLED'?'RPC_LIMIT':
   rpc===-32601?'UNSUPPORTED_METHOD':rpc===-32602?'INVALID_PARAMS':
   reason==='TIMEOUT'?'TIMEOUT':reason==='NO_BATCH'?'UNSUPPORTED_BATCH':
   reason==='BAD_RPC'?'MALFORMED':rpc!=null?'RPC_ERROR':http>=400?'HTTP_FAILURE':'TRANSPORT'
  // A queued request rejected by guard() did not contact the provider.
  // Feeding it back into the breaker would amplify a single 429 into many.
  if(!local){
   const throttle=reason==='RPC_THROTTLED'||http===429
   const failed=reason==='TIMEOUT'||reason==='RPC_UNAVAILABLE'||reason==='BAD_RPC'
   if(throttle||hint||failed&&(++errors>=3||probing)){
    if(throttle||hint)errors++
    const step=throttle||hint?1600:2500
    const base=step*2**Math.min(3,Math.max(0,errors-(throttle||hint?1:3)))
    const delay=Math.min(12000,Math.ceil(base*(1+Math.random()/5)))
    until=Math.max(until,now+Math.max(hint,delay))
    kind=throttle?'RPC_THROTTLED':'RPC_UNAVAILABLE'
    generation++
   }else if(t.cycle===generation&&(reason==='OK'||probing)){
    // A superseded in-flight success cannot reopen a cooled provider.
    errors=0
    until=0
   }
  }
  report(batch,state,reason,http,rpc,ms,inflight)
  t.blocked=false
 }
 async function run(batch,send){
  if(!Array.isArray(batch)||!batch.length||batch.length>5||batch.some(q=>!q||!Object.hasOwn(types,q.method)))throw Error('READ_ONLY')
  trace(batch)
  try{guard()}catch(e){report(batch,'COOLDOWN',e.message);throw e}
  const key=signature(batch),prior=key&&pending.get(key)
  if(prior){
   if(joined>=24){report(batch,'QUEUE_LIMIT','BUSY');throw Error('BUSY')}
   joined++
   try{
    const rows=copyRows(prior.batch,batch,await prior.task)
    report(batch,'JOINED',rows.some(x=>x.error)?'READ_ERROR':'OK')
    return rows
   }catch(e){report(batch,'JOIN_FAILED',e.message);throw e}
   finally{joined--}
  }
  if(running>=26){report(batch,'QUEUE_LIMIT','BUSY');throw Error('BUSY')}
  running++
  try{
   const task=send(batch)
   if(key)pending.set(key,{batch,task})
   return await task
  }finally{
   running--
   if(key)pending.delete(key)
  }
 }
 // The existing two transport slots are retained. Reserve a start only
 // immediately before I/O. An optional shared coordinator can only reduce
 // local capacity. No read retry or financial send is initiated here.
 async function start(sleep,batch=null){
  const t=batch?trace(batch):null,end=clock()+1000
  if(t){t.attempt++;t.blocked=false;t.cycle=generation}
  waiting++
  try{
   for(let i=0;i<=2;i++){
    guard()
    const now=clock()
    starts=starts.filter(at=>at>now-1000)
    if(starts.length<12){
     if(t){
      t.cycle=generation
      if(until)probe=t
     }
     starts.push(now)
     return
    }
    const slot=starts[0]+1000
    if(i===2||slot>end)break
    await sleep(Math.max(1,slot-now))
   }
   throw Error('BUSY')
  }catch(e){
   if(t)t.blocked=true
   throw e
  }finally{waiting--}
 }
 return {signal,run,guard,start,active,health}
}
function proofFailure(b,response,emit=x=>console.log(JSON.stringify(x))){
 const safe=failure(b),detail=code(b?.error)
 const precise=detail&&/^RPC_(PUBLICNODE|KINETIQ)_(FINALITY|BLOCK|CHAIN|CODE|CALL)_THROTTLED$/.test(detail)
 const reason=b?.error==='BUSY'?'BUSY':precise?'RPC_THROTTLED':
  response.status===429&&(!detail||detail==='SERVICE_UNAVAILABLE')?'SOURCE_UNAVAILABLE':safe.error
 const retryAfterMs=Math.max(retry(response.headers.get('Retry-After')),Number.isSafeInteger(b?.retryAfterMs)?b.retryAfterMs:0)
 emit({event:'p2312a.proof',http:response.status,role:b?.role===safe.role?safe.role:null,
  stage:b?.stage===safe.stage?safe.stage:null,reason:detail||reason,retryAfterMs})
 return {role:safe.role,stage:safe.stage,error:reason,retryAfterMs}
}
// Isolated source backoff. Never combine candles with RPC capacity.
const pauses=new Map()
function sourceReady(name,at=Date.now()){
 const wait=(pauses.get(name)||0)-at
 if(wait>0)throw Object.assign(Error(name==='candles'?'CANDLES_UNAVAILABLE':'SOURCE_UNAVAILABLE'),{retryMs:wait,wait2312:wait})
}
function marketCheck(name,r,at=Date.now(),emit=x=>console.log(JSON.stringify(x))){
 if(!['live','quorum','candles'].includes(name))throw Error('MARKET_SCOPE')
 if(r.ok)return
 const delay=Math.max(retry(r.headers.get('Retry-After'),at),r.status===429?2500:500)
 pauses.set(name,Math.max(pauses.get(name)||0,at+delay))
 emit({event:'p2312a.market',name,http:r.status,retryAfterMs:delay})
 sourceReady(name,at)
}
module.exports={control,proofFailure,retry,sourceReady,marketCheck}
