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
 if(q.method==='eth_call'&&q.params?.[0]?.data?.startsWith('0x7ecebe00'))return 'nonce'
 return types[q.method]
}
// Per upstream, in the existing lane. Coalesce only simultaneous requests pinned to the same height.
// No call data or identity is emitted. Raw JSON-RPC read IDs are rebound for the joining request.
function control(source,emit=x=>console.log(JSON.stringify(x)),clock=Date.now){
 if(!sources.has(source))throw Error('RPC_SOURCE')
 const pending=new Map()
 let until=0,errors=0,last=0,starts=[]
 const active=()=>Math.max(0,until-clock())
 function guard(){
  if(active())throw Object.assign(Error('RPC_THROTTLED'),{wait2312:active()})
 }
 function signal(batch,reason,http,rpc,header,ms,inflight){
  const now=clock(),hint=retry(header,now)
  if(reason==='RPC_THROTTLED'||hint){
   until=Math.max(until,now+Math.max(hint,Math.min(12000,1600*2**Math.min(3,errors++))))
  }else if(reason==='TIMEOUT'||reason==='RPC_UNAVAILABLE'){
   if(++errors>=3)until=Math.max(until,now+2500)
  }else if(reason==='OK'&&now>=until)errors=0
  const tag=['OK','TIMEOUT','RPC_THROTTLED','RPC_UNAVAILABLE','READ_ERROR','NO_BATCH','BAD_RPC'].includes(reason)?reason:'OTHER'
  if(tag!=='OK'||now-last>60000){
   const methods=[...new Set(batch.map(q=>q.method).filter(m=>Object.hasOwn(types,m)))]
   emit({event:'p2312a.read',source,methods,kinds:[...new Set(batch.map(label).filter(Boolean))],
    n:batch.length,ms,inflight,reason:tag,http:Number.isInteger(http)?http:null,code:Number.isInteger(rpc)?rpc:null,wait:active()})
   if(tag==='OK')last=now
  }
 }
 async function run(batch,send){
  if(!batch.length||batch.length>5||batch.some(q=>!Object.hasOwn(types,q.method)))throw Error('READ_ONLY')
  guard()
  const q=batch[0],pinned=batch.length===1&&['eth_getCode','eth_getStorageAt','eth_getBalance','eth_call'].includes(q.method)&&
   /^0x[a-f0-9]+$/i.test(q.params.at(-1))
  if(!pinned)return send(batch)
  const k=JSON.stringify([q.method,q.params])
  if(pending.has(k))return [{...(await pending.get(k))[0],id:q.id}]
  const task=send(batch)
  pending.set(k,task)
  try{return await task}finally{pending.delete(k)}
 }
 // Rolling starts limit above the normal verification burst. Never exceed the two
 // current connections. Short queue pressure is local BUSY, not upstream throttling.
 async function start(sleep){
  const end=clock()+1000
  for(let i=0;i<=2;i++){
   guard()
   const now=clock()
   starts=starts.filter(t=>t>now-1000)
   if(starts.length<12){starts.push(now);return}
   const slot=starts[0]+1000
   if(i===2||slot>end)break
   await sleep(Math.max(1,slot-now))
  }
  throw Error('BUSY')
 }
 return {signal,run,guard,start,active}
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
