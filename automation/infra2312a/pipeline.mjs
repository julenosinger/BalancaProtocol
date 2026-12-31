// One instance per invocation, network and proof role. No shared price cache.
// Transport and capacity are service dependencies. No unmetered continuation.
import {guarded,recovery} from './guarded.mjs'
const minute=60000
const fields=['o','h','l','c','v','n']
const fixed=s=>{
 if(typeof s!=='string'||!/^\d{1,20}(?:\.\d{1,18})?$/.test(s))throw Error('BAD_CANDLES')
 const [whole,part='']=s.split('.')
 return BigInt(whole+part.padEnd(18,'0'))
}
export function validatePage(rows,end){
 if(!Array.isArray(rows)||rows.length>64||!Number.isSafeInteger(end)||end%minute)throw Error('BAD_CANDLES')
 const current=new Map()
 for(const r of rows){
  if(!Number.isSafeInteger(r?.t))throw Error('BAD_CANDLES')
  if(r.t<end-6*minute||r.t>=end)continue
  const [o,h,l,c,v]=fields.slice(0,5).map(k=>fixed(r[k]))
  if(r.s!=='HYPE'||r.i!=='1m'||r.t%minute||r.T!==r.t+minute-1||
    !Number.isSafeInteger(r.n)||r.n<=0||v<=0n||l<=0n||o<l||c<l||o>h||c>h)throw Error('BAD_CANDLES')
  const old=current.get(r.t)
  if(old&&fields.some(k=>old[k]!==r[k]))throw Error('CONFLICTING_CANDLES')
  current.set(r.t,r)
 }
 return [...current.values()]
}
export function pipeline({network,role,capacity,send,emit=()=>{},historyDeadline}){
 const proof=['witness','reconciler','reporter','verifier'].includes(role)
 if(!['testnet','mainnet'].includes(network)||!proof&&!['executor','coordinator','public','review'].includes(role)||
    typeof capacity?.fetch!=='function'||typeof send!=='function')throw Error('SCOPE')
 const span=crypto.randomUUID()
 const write=data=>{try{emit({span,network,role,...data})}catch{}}
 let gap=null,poison=null,orphan=null,candleActive=false
 let restore=recovery()
 // The ordinary two-attempt candle reader owns retries. Widen only its
 // second request following an incomplete, otherwise valid Testnet page.
 // Both requests are charged before dispatch. No cross-market fallback.
 const wire=async(url,init)=>{
  const body=typeof init.body==='string'?JSON.parse(init.body):null
  if(body?.type==='userFillsByTime'){
   const r=await send(url,init)
   if(r.ok){
    const data=await r.clone().json()
    if(!Array.isArray(data)||data.length>2000)throw Error('HISTORY_BOUNDS')
   }
   return r
  }
  if(body?.type!=='candleSnapshot')return send(url,init)
  const end=body.req.endTime+1
  const verify=()=>{
   if(end!==Math.floor(Date.now()/minute)*minute)throw Error('CANDLE_ROLLOVER')
   if(poison===end)throw Error('CONFLICTING_CANDLES')
  }
  verify()
  const wide=network==='testnet'&&gap===end
  if(wide){
   body.req.startTime=end-15*minute
   const headers=new Headers(init.headers)
   headers.delete('content-length')
   init={...init,headers,body:JSON.stringify(body)}
  }
  const r=await send(url,init)
  if(!r.ok||r.redirected)return r
  if(r.headers.has('retry-after')){
   await r.body?.cancel()
   return new Response(null,{status:503,headers:{'Retry-After':r.headers.get('retry-after')}})
  }
  verify()
  try{
   const data=await r.arrayBuffer()
   if(!data.byteLength||data.byteLength>131072)throw Error('BAD_CANDLES')
   const rows=validatePage(JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(data)),end)
   verify()
   gap=rows.length<6&&!wide?end:null
   write({event:'page',width:wide?15:6,observed:rows.length})
   const req={coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}
   try{
    const {out,recovered}=restore(network,req,rows)
    if(recovered)write({event:'recovered',observed:out.length})
    return Response.json(out)
   }catch(e){
    if(e.message==='INCOMPLETE_CANDLES')return Response.json(rows)
    throw e
   }
  }catch(e){
   poison=end
   const reason=['CANDLE_ROLLOVER','CONFLICTING_CANDLES'].includes(e.message)?e.message:'BAD_CANDLES'
   write({event:'invalid',reason})
   throw Error(reason)
  }
 }
 let historySignal
 const gate=type=>({async fetch(url,opt){
  const x=JSON.parse(opt.body)
  if(proof&&/^HYPER_(INFO|EVM)(_TEST)?$/.test(x.source))x.lane=role
  if(x.op==='start'){
   if(x.units===520){
    x.rank=3
    // userFillsByTime alone documents a hard maximum of 2000 results.
    // Keep the conservative charge on the other two history methods.
    if(type==='userFillsByTime')x.units=120
   }
   else if(x.source.startsWith('HYPER_EVM'))x.units=x.weight
   if(role==='review'&&x.rank===0)x.rank=1
  }
  const invoke=y=>capacity.fetch(url,{...opt,signal:AbortSignal.timeout(2400),body:JSON.stringify(y)})
  const response=x.op==='start'&&[120,520].includes(x.units)&&historyDeadline!==undefined?
   Response.json(await deferred(x,async y=>{
    const r=await invoke(y)
    if(!r.ok)throw Error('CAPACITY_DOWN')
    return r.json()
   },historyDeadline,historySignal)):await invoke(x)
  if(response.ok){
   const result=await response.clone().json()
   const cause=['OPEN','PROBING','BUSY','QUEUE_FULL','CANDLE_PAUSE','WEIGHT','CONFIG','RESERVED',
     'NO_HEADROOM','CLOCK','SCOPE','EXPIRED','DUPLICATE'].includes(result.why)?result.why:
     result.admit===true?'GRANTED':result.closed===true?'CLOSED':'UNCONFIRMED'
   write({event:'lease',id:x.id,op:x.op,source:x.source,rank:x.rank,units:x.units??x.weight,cause})
   if(x.op==='release'&&result.closed!==true)throw Error('LEASE_UNCONFIRMED')
  }
  if(!response.ok&&x.op==='release')throw Error('LEASE_UNCONFIRMED')
  return response
 }})
 function scoped(type){
  let lost=false
  const read=guarded(()=>gate(type),proof?'proof':role,wire,e=>{
  const {request,source,methods,weight,ms,reason,http,wait,attempt}=e
  if(reason==='LEASE_EXPIRY')lost=true
  write({event:'read',id:request,source,methods,weight,ms,reason,http,wait,attempt})
 },true,network)
  return async(url,init)=>{
   let response
   try{
    response=await read(url,init)
   }catch(e){
    if(!lost)throw e
   }
   // An incomplete page can throw before the response reaches this scope.
   // Never let another read consume its partial data until release is ACKed.
   if(lost){
    if(type==='candleSnapshot'){
     restore=recovery()
     gap=null
     orphan=JSON.parse(init.body).req.endTime+1
    }
    try{await response?.body?.cancel()}catch{}
    throw Error('LEASE_UNCONFIRMED')
   }
   return response
  }
 }
 return {
  async read(url,init){
   if(typeof init?.body!=='string')throw Error('READ_SCOPE')
   const type=JSON.parse(init.body)?.type
   const read=scoped(type)
   if(historyDeadline===undefined){
    if(type!=='candleSnapshot')return read(url,init)
    if(candleActive)throw Error('CANDLE_IN_PROGRESS')
    if(orphan===JSON.parse(init.body).req?.endTime+1)throw Error('LEASE_UNCONFIRMED')
    candleActive=true
    try{return await read(url,init)}finally{candleActive=false}
   }
   if(role!=='public'||!init.signal||historySignal||!['userFillsByTime','userFunding','userNonFundingLedgerUpdates'].includes(JSON.parse(init.body)?.type))throw Error('READ_SCOPE')
   historySignal=init.signal
   try{return await read(url,init)}finally{historySignal=null}
  },
  // Call on the service boundary, including locally returned 409s.
  finish(status,reason){
   const code=['RPC_THROTTLED','BUSY','NO_MARKET','REDUCTION_ONLY','MARKET_LIMIT','STALE_BLOCK','STATE_CHANGED',
    'INCOMPLETE_CANDLES','CANDLE_ROLLOVER','LEASE_UNCONFIRMED','CANDLE_IN_PROGRESS','INVALID_PROOF','GAS_REVIEW','UNVERIFIED','OK'].includes(reason)?reason:'OTHER'
   write({event:'result',status:Number.isInteger(status)&&status>=100&&status<=599?status:0,code})
  }
 }
}
// Resumable, low-priority history. A ticket is never a lease. Retry only
// explicit pre-I/O deferrals until the original read deadline. No replay
// after a grant, ambiguous response, timeout, cancellation or transport error.
export async function deferred(start,call,deadline,signal,clock=Date.now,pause=ms=>new Promise(r=>setTimeout(r,ms))){
 const began=clock()
 if(start.op!=='start'||![120,520].includes(start.units)||start.weight!==1||start.candle||
    !['HYPER_INFO','HYPER_INFO_TEST'].includes(start.source)||!Number.isSafeInteger(deadline)||
    deadline-began>125000||!signal)throw Error('SCOPE')
 const x={...start,rank:3,deadline}
 let pending=false
 try{
  for(let i=0;i<130&&!signal.aborted&&clock()<deadline&&clock()>=began;i++){
   pending=false
   const result=await call(x)
   if(result?.admit===true){
    if(!signal.aborted&&clock()<deadline&&clock()>=began)return result
    const closed=await call({op:'release',id:x.id,source:x.source,inconclusive:true})
    if(!closed?.closed)throw Error('LEASE_UNCONFIRMED')
    return {why:'ABANDONED'}
   }
   pending=true
   if(!['RESERVED','OPEN','BUSY'].includes(result?.why)||!Number.isSafeInteger(result.wait)||result.wait<1)return result
   const delay=Math.max(1000,result.wait)
   if(clock()+delay>=deadline)return {why:'EXPIRED',wait:result.wait}
   for(let left=delay;left>0&&!signal.aborted&&clock()<deadline;left-=1000)await pause(Math.min(1000,left))
  }
  return {why:signal.aborted?'CANCELLED':'EXPIRED'}
 }finally{
  if(pending)await call({op:'cancel',id:x.id,source:x.source})
 }
}
