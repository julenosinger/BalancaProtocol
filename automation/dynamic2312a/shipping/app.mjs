// No custody in the public application. Relay only explicitly scoped intent calls.
import app from './candidate.mjs'
const base='https://prommx-237-preview.julenosinger.workers.dev'
const reads=new Set(['/api/v5/live','/api/v5/pool','/api/v5/history','/api/v5/release','/api/v5/quorum',
 '/api/v5/margin','/api/v5/mandate-log','/api/v5/funding','/api/v5/native','/api/v5/guardian-receipt',
 '/api/activation','/api/v5/fee-receipt','/api/live','/api/market','/api/protocol','/api/protocol/health','/api/wallet'])
const headers={'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}
// A refusal is not a receipt. Never reflect provider messages, signatures,
// private journal details, account values or timing information.
const refusalCodes=new Set('GAS_REVIEW ECONOMIC_AUTHORIZATION_REQUIRED V5_BOOK_LIMIT REDUCTION_ONLY SHORT_WINDOW OUTSIDE_LIMITS GAS_PRICE GAS_CAP SIMULATION STATE_CHANGED RPC_THROTTLED RPC_UNAVAILABLE RPC_TIMEOUT NETWORK_ERROR TIMEOUT SERVER_ERROR SOURCE_UNAVAILABLE STALE_BLOCK STALE_READING BUSY UNORDERED CANDLE_ROLLOVER STALE_CANDLES CANDLES_UNAVAILABLE CONTEXT_UNAVAILABLE HYPER_RPC_UNAVAILABLE PROOF_REFUSED EXPIRED_PROOF EVIDENCE SIGNER_UNAVAILABLE SOURCE_IDENTITY CALL_EXCEPTION GAS_ACCOUNT_PENDING INSUFFICIENT_FUNDS UNFUNDED UNDERFUNDED_FEE GAS_RESERVED SIGNATURE_RESERVED NONCE NONCE_CHANGED MARKET_NONCE BALANCE ALLOWANCE MARKET_CHANGED PREPARATION REORG WRONG_CHAIN BLOCK_MISMATCH FEES GAS_LIMIT GAS_UNITS PRICE_CHANGED FEE_EXPIRED SLIPPAGE EXPIRED AMM_PAUSED VALIDATION PAUSED SIGNATURE INVALID_SIGNATURE SIGNER STALE_PRICE INVALID_FEED'.split(' '))
function sanitize(value){
    const {chain,router,at,until,executorFees,frame}=value
    if(!frame||!frame.state||!frame.feed)throw Error('NO_MARKET')
    const pick=(v,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,v[k]]))
    const publicFrame={...pick(frame,'market chain plan at until height hash'),
     state:pick(frame.state,'economicExposure target maxSize whype usdc'),
     feed:pick(frame.feed,'mark oracle depth time spread volatility slippage funding')}
    // Return only the user-facing projected gas cost, never the internal tariff data.
    const {units,price}=value
    const positive=(n,max)=>/^[1-9][0-9]{0,14}$/.test(String(n))&&BigInt(n)<=max
    const gasEstimateWei=Array.isArray(units)&&units.length===2&&units.every(n=>positive(n,1234782n))&&positive(price,507000000n)
     ?units.map(n=>String(BigInt(n)*BigInt(price))):undefined
    return {chain,router,at,until,executorFees,gasEstimateWei,frame:publicFrame}
   }
function eligible(v,now){
 const raw=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,38})$/.test(s)&&BigInt(s)<2n**128n
 const f=v?.frame,book=f?.feed,s=f?.state
 if(!s||!book||!Number.isSafeInteger(f.height)||f.height<1||
  typeof f.hash!=='string'||!/^0x[a-f0-9]{64}$/.test(f.hash)||BigInt(f.hash)===0n||!Number.isSafeInteger(f.at)||!Number.isSafeInteger(f.until)||
  f.until>f.at+12000||f.at>now+1500||s.maxSize!=='5000000000000000'||
  !['economicExposure','target','whype','usdc'].every(k=>raw(s[k]))||
  !['mark','oracle','depth','time','spread','volatility','slippage'].every(k=>raw(book[k]))||
  typeof book.funding!=='string'||!/^-?(0|[1-9][0-9]{0,37})$/.test(book.funding)||!raw(book.time)||BigInt(book.time)*1000n>BigInt(now+1500)||
  BigInt(book.time)*1000n+15000n<=BigInt(now+500))return false
 const mark=BigInt(book.mark),oracle=BigInt(book.oracle)
 if(!mark||!oracle||(mark>oracle?mark-oracle:oracle-mark)*100n>oracle)return false
 return !!(v?.chain===99901&&v.router==='0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633'&&
     v.frame?.market==='0xC80648b76312C2F0D8867811e0a4488F6CA001F6'&&v.frame.chain===99901&&v.frame.plan==='0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68'&&
     Number.isSafeInteger(v.at)&&Number.isSafeInteger(v.until)&&v.at<=now+1500&&v.until>now+500&&
     v.until<=v.at+12000&&v.frame.until>=v.until&&v.frame.at<=v.at&&
     Array.isArray(v.executorFees)&&v.executorFees.length===2&&v.executorFees.every((s,k)=>
      typeof s==='string'&&/^[1-9][0-9]{0,20}$/.test(s)&&BigInt(s)<=[800000000000000n,80000n][k]))
}
// Deliberately no module-scoped IO promises, wallet data or Response instances.
// An isolate owns at most a single upstream read. Other requests await its
// data-only result on their own clocks. Cancellation cannot orphan the slot.
// A standard opt-out cannot replace or grant the discounted schedule.
const slots=[null,null]
let lease=0,pendingUntil=0,cooled=null,failures=0,writeUntil=0,writers=0
const now=()=>Date.now()
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const jitter=()=>Math.floor(Math.random()*150)
const transient=new Set(['STATE_CHANGED','STALE_READING','MARKET_CONTEXT_UNAVAILABLE',
 'MARKET_TIMEOUT','RPC_TIMEOUT','SOURCE_TIMEOUT','CANDLE_UNAVAILABLE','CANDLES_UNAVAILABLE'])
// The lane normalizes several *read-only* source failures to 409.
// Limit recovery to known sources. An unknown exception is never a reason to retry.
const sourceFault=new Set(['RPC_UNAVAILABLE','CONTEXT_UNAVAILABLE','CANDLE_ROLLOVER',
 'STALE_CANDLES','STALE_BLOCK','HYPER_RPC_UNAVAILABLE','SOURCE_UNAVAILABLE'])
function faultKind(reason){
 if(/^(REDUCTION_ONLY|V5_BOOK_LIMIT|MARKET_LIMIT|INSUFFICIENT_DEPTH)$/.test(reason))return 'risk'
 if(/^(NO_LIQUIDITY|INCOMPLETE_BOOK|EMPTY_ASK|EMPTY_BID)$/.test(reason))return 'liquidity'
 if(reason==='NO_MARKET')return 'market'
 if(/^(SOURCE_IDENTITY|WRONG_CHAIN|REORG|BYTECODE_MISMATCH)$/.test(reason))return 'integrity'
 if(/^(ECONOMIC_AUTHORIZATION_REQUIRED|GAS_REVIEW|NO_NATIVE_COVERAGE|GAS_RESERVED)$/.test(reason))return 'coverage'
 if(/^(BAD_CANDLES|CONFLICTING_CANDLES|SOURCE_IDENTITY_MISMATCH)$/.test(reason))return 'integrity'
 if(/^(MARKET_NOT_FOUND|UNKNOWN_MARKET)$/.test(reason))return 'market-absent'
 if(/^(MARKET_PAUSED|AMM_PAUSED)$/.test(reason))return 'paused'
 if(/^(CANDLES_TIMEOUT|CANDLES_THROTTLED|INCOMPLETE_CANDLES|CANDLE_UNAVAILABLE)$/.test(reason))return 'candles'
 if(/^(PRICE_DIVERGENCE|DIVERGENCE|RPC_DIVERGENCE)$/.test(reason))return 'divergence'
 if(/^(RPC_UNSUPPORTED|UNSUPPORTED_METHOD)$/.test(reason))return 'unsupported'
 if(/^(BUSY|QUOTE_BUSY)$/.test(reason))return 'capacity'
 if(reason==='RPC_THROTTLED')return 'rpc'
 if(/THROTTLE|RATE_LIMIT/.test(reason))return 'rate'
 if(/^(RPC_UNAVAILABLE|HYPER_RPC_UNAVAILABLE)$/.test(reason))return 'transport'
 if(/^(CANDLE_ROLLOVER|STALE_CANDLES|CANDLES_UNAVAILABLE)$/.test(reason))return 'candles'
 if(reason==='SOURCE_UNAVAILABLE')return 'source'
 if(reason==='CONTEXT_UNAVAILABLE')return 'context'
 if(/^(STALE_BLOCK|STALE_READING|STATE_CHANGED)$/.test(reason))return 'snapshot'
 return 'other'
}
function expireSlot(){
 marketEpoch++
 samples.clear()
 slots.fill(null)
 lease++
 pendingUntil=0
}
function publicError(status,reason){
 const kind=faultKind(reason)
 if(kind==='liquidity')return 'NO_LIQUIDITY'
 if(kind==='risk'||kind==='paused')return 'LIMIT'
 if(kind==='coverage')return 'COVERAGE'
 if(kind==='candles'&&!/THROTTLE|TIMEOUT|STALE/.test(reason))return 'CANDLES'
 if(/^(integrity|divergence)$/.test(faultKind(reason)))return 'INCONSISTENT'
 if(/THROTTLE|RATE_LIMIT/.test(reason))return 'THROTTLED'
 if(/BUSY/.test(reason))return 'BUSY'
 if(status===429)return 'THROTTLED'
 if(/NO_NATIVE_COVERAGE|GAS_RESERVED|DEFICIT|INSOLVENT|NO_GAS|LOW_BALANCE|FUNDING|UNFUNDED|GAS_CAP|GAS_PRICE/.test(reason))return 'COVERAGE'
 if(/TIMEOUT/.test(reason))return 'TIMEOUT'
 if(/STALE|EXPIRED|STATE_CHANGED/.test(reason))return 'STALE'
 if(/IDENTITY|DIVERG|MISMATCH|WRONG_CHAIN|REORG|RELEASE/.test(reason))return 'INCONSISTENT'
 if(/CONTEXT|CANDLE|MARKET|DEPTH/.test(reason))return 'NO_MARKET'
 return 'UNAVAILABLE'
}
function retryHint(r){
 const value=r.headers.get('Retry-After')
 if(!value)return 0
 const ms=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-now()
 return Number.isSafeInteger(ms)?Math.max(0,ms):30000
}
function denied(error,status,until,source,attempts,category='other'){
 return Response.json({error},{status,headers:{...headers,
  'Retry-After':String(Math.max(1,Math.ceil((until-now())/1000))),
  'X-Quote-Class':category,'X-Quote-Source':source,'X-Quote-Attempts':String(attempts)}})
}
function accepted(value,source,attempts){
 return Response.json(value,{headers:{...headers,'X-Quote-Until':String(value.until),
  'X-Quote-Source':source,'X-Quote-Attempts':String(attempts)}})
}
function lost(){
 return denied('STALE',409,now()+500,'invalidated',0)
}
function rejectQuote(status,error,hint,attempts,category='other'){
 const rate=error==='THROTTLED'||status===429||error==='BUSY'
 const pause=error==='BUSY'?750:rate?2200:error==='STALE'?450:1000
 const until=now()+Math.max(hint,Math.min(12000,pause*2**Math.min(failures++,4))+jitter())
 // Never reuse an older offer after a newer validation failed.
 slots.fill(null)
 cooled={until,error,category,status:rate?429:status}
 return denied(error,status,until,'upstream',attempts,category)
}
// Only share a provider's negative rate signal between isolates at this PoP.
// Never persist a price, an account, an authorization, or a signed payload.
// This key is internal and is never selected from request input.
// The extra named entrypoint can only be set by a separately approved
// service binding. No headers or parameters select the price policy.
function lane(env){return env.PRICE_2312A??env.EXECUTOR}
const key='https://prommx-2312a-preview.julenosinger.workers.dev/__fee_cooldown/1'
async function pauseUntil(){
 try{
  const r=await globalThis.caches?.default?.match(key)
  if(!r||r.headers.get('X-Fee-Scope')!=='2312A')return 0
  const stop=Number(r.headers.get('X-Fee-Retry'))
  return Number.isSafeInteger(stop)&&stop>now()&&stop<=now()+86400000?{stop,service:r.headers.get('X-Fee-Reason')==='service'}:null
 }catch{return 0}
}
async function publishPause(stop,kind){
 try{
  const prior=await pauseUntil()
  if(prior?.stop>=stop)return
  const end=stop
  const ttl=Math.min(86400,Math.ceil((end-now())/1000))
  if(ttl<=0)return
  await globalThis.caches?.default?.put(key,new Response('rate',{headers:{
   'Cache-Control':'public, max-age='+ttl,'X-Fee-Scope':'2312A','X-Fee-Retry':String(end),'X-Fee-Reason':kind}}))
 }catch{} // An optional cache failure cannot clear the local cooldown.
}
async function quote(env,ctx,track){
 const deadline=now()+6100,arrival=lease
 let joined=false
 for(;;){
  const clock=now()
  if(writers&&clock<writeUntil)return denied('BUSY',429,clock+500,'writing',0)
  if(joined&&arrival!==lease)return lost()
  if(cooled&&clock<cooled.until)return denied(cooled.error,cooled.status??429,cooled.until,'backoff',0,cooled.category)
  // The deployed lane starts a new frame when fewer than 1500 ms remain.
  // Returning its previous frame here would suppress a requested renewal.
  const slot=slots[+!!env.PRICE_2312A]
  if(slot&&(slot.policy==='2312A')===!!env.PRICE_2312A&&eligible(slot,clock)&&slot.until>=clock+(joined&&pendingUntil===0?650:1500))
   return accepted(slot,joined?'joined':'memory',0)
  if(clock>=deadline)return denied('BUSY',429,clock+500,'waiting',0)
  if(pendingUntil<=clock)break
  joined=true
  await wait(Math.min(30,deadline-clock))
 }
 const id=++lease
 pendingUntil=deadline+100
 let attempts=0,prior=slots[+!!env.PRICE_2312A]
 try{
  const pause=await pauseUntil()
  if(id!==lease)return lost()
  if(pause?.stop>now()){
   const {stop,service}=pause
   cooled={until:stop,error:service?'UNAVAILABLE':'THROTTLED',status:service?503:429,category:service?'source':'rate'}
   slots.fill(null)
   return denied(cooled.error,cooled.status,stop,'edge-backoff',0,cooled.category)
  }
  for(;;){
   if(id!==lease)return lost()
   const remaining=deadline-now()
   if(remaining<250)return rejectQuote(503,'TIMEOUT',0,attempts)
   attempts++
   const trace=track.span+'.'+attempts
   // One absolute budget, including response decoding. A slow first
   // attempt cannot reset the deadline or create a parallel replacement.
   const signal=AbortSignal.timeout(remaining)
   const r=await lane(env).fetch('https://private.invalid/intent/fees',{
    headers:{}, // No change to the private service contract.
    method:'GET',redirect:'error',signal})
   const body=await r.json().catch(()=>null)
   if(id!==lease)return lost()
   if(signal.aborted&&r.ok)return rejectQuote(503,'TIMEOUT',0,attempts,'transport')
   if(r.ok&&r.headers.has('Retry-After'))
    return rejectQuote(503,'UNAVAILABLE',retryHint(r),attempts,'transport')
   if(!r.ok){
    const reason=typeof body?.error==='string'?body.error:'',hint=retryHint(r)
    const kind=['REDUCTION_ONLY','V5_BOOK_LIMIT','MARKET_LIMIT','NO_MARKET','UNVERIFIED_ACCOUNT',
     'RPC_THROTTLED','STATE_CHANGED','BUSY','QUOTE_BUSY','STALE_CANDLES','INCOMPLETE_CANDLES',
     'CANDLES_UNAVAILABLE','CANDLE_ROLLOVER','SOURCE_UNAVAILABLE','STALE_BLOCK','RPC_UNAVAILABLE',
     'PRICE_DIVERGENCE','CONFLICTING_CANDLES','ECONOMIC_AUTHORIZATION_REQUIRED','GAS_REVIEW','NO_NATIVE_COVERAGE'].includes(reason)?reason:'OTHER'
    track.track('upstream',{status:r.status,attempt:attempts,wait:hint,kind})
    // Retry a single anonymous GET only on explicit, recoverable causes.
    // No automatic retry of a rate limit, uncertain fault or economic veto.
    const retry=(r.status===409||r.status===503)&&
     (transient.has(reason)||(sourceFault.has(reason)&&failures===0&&
       (reason!=='SOURCE_UNAVAILABLE'||r.status===503)))
    const delay=(sourceFault.has(reason)||reason==='STALE_READING'||reason==='STATE_CHANGED'?650:r.status===409?175:500)+jitter()
    if(attempts===1&&retry&&!r.headers.has('Retry-After')&&deadline-now()>delay+900){
     await wait(delay)
     continue
    }
    const error=publicError(r.status,reason)
    const reply=rejectQuote([409,429,503].includes(r.status)?r.status:503,error,hint,attempts,faultKind(reason))
    reply.headers.set('X-Quote-Class',faultKind(reason))
    if(error==='THROTTLED'||(hint>0&&(r.status===429||r.status===503||r.status===409)&&
      !['coverage','risk','integrity','liquidity','paused','divergence'].includes(faultKind(reason)))){
     ctx?.waitUntil?.(publishPause(cooled.until,error==='THROTTLED'?'rate':'service'))
    }
    return reply
   }
   if(env.PRICE_2312A&&body?.policy!=='2312A')return rejectQuote(409,'INCONSISTENT',0,attempts)
   if(!body?.frame?.state||!body.frame.feed)return rejectQuote(409,'INCONSISTENT',0,attempts,'integrity')
   const value=sanitize(body)
   if(env.PRICE_2312A){
    value.policy='2312A'
    if(body.renewal===1)value.renewal=1
   }
   const clock=now()
   if(clock>=deadline)return rejectQuote(503,'TIMEOUT',0,attempts)
   if(!eligible(value,clock))return rejectQuote(409,'STALE',0,attempts,'snapshot')
   // The external observation can expire before the signed fee window.
   // Shorten its display lifetime only. No expiry is ever extended.
   value.until=Math.min(value.until,Number(value.frame.feed.time)*1000+15000)
   if(prior&&(value.at<prior.at||value.frame.height<prior.frame.height||
     value.frame.height===prior.frame.height&&value.frame.hash!==prior.frame.hash))
    return rejectQuote(409,'INCONSISTENT',0,attempts)
   // A valid source reply may arrive inside the browser's 1.4s renewal
   // window. Avoid a second client round trip for that vanishing frame.
   // A malformed, expired, throttled or vetoed response never enters this path.
   if(value.until<=clock+1400&&attempts===1&&!retryHint(r)&&deadline-clock>=1800){
    prior=value
    await wait(100+jitter())
    continue
   }
   if(value.until<=clock+650)return rejectQuote(409,'STALE',0,attempts)
   const other=slots[+!env.PRICE_2312A]
   if(other&&other.frame.height>value.frame.height)
    return rejectQuote(409,'STALE',0,attempts,'snapshot')
   if(other&&other.frame.height===value.frame.height&&other.frame.hash!==value.frame.hash)
    return rejectQuote(409,'INCONSISTENT',0,attempts,'integrity')
   if(other&&other.frame.hash!==value.frame.hash)slots[+!env.PRICE_2312A]=null
   slots[+!!env.PRICE_2312A]=value
   cooled=null
   failures=0
   return accepted(value,attempts===1?'upstream':'recovered',attempts)
  }
 }catch(e){
  if(id!==lease)return lost()
  return rejectQuote(503,e?.name==='TimeoutError'?'TIMEOUT':'UNAVAILABLE',0,attempts,'transport')
 }finally{if(id===lease)pendingUntil=0}
}
// PUBLIC_READ returns only the fixed V5 deployment and public market.
// Share at most two serialized snapshots. The immutable origin timestamps,
// source Cache-Control and any upstream Age all bound their lifetime.
// No client request, wallet, stream, Promise or private binding is retained.
const samples=new Map()
let marketEpoch=0
const marketPlan='0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68'
// A failed fills/orders read need not turn a valid public book into a
// transport error for overlapping readers. Never strip errors, reconstruct
// missing fields, reuse a response on a later GET, or treat it as a proof.
function ancillaryOnly(t,valid,incomplete=false){
 const failures=Object.entries(t.errors)
 if((incomplete?failures.length!==0:!failures.length)||!failures.every(([name,reason])=>
    (name==='fills'||name==='orders')&&t[name]===undefined&&
    ['TIMEOUT','RPC_THROTTLED','RPC_UNAVAILABLE','INFO_FAILED'].includes(reason)))return false
 const owner='0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF'
 if(t.account?.user!==owner||!valid(t.account.time)||t.external?.account!==owner||
    t.external.chain!==999||t.external.index!==159||!valid(t.external.time)||
    !/^0x[a-fA-F0-9]{64}$/.test(t.external.hash)||!BigInt(t.external.hash)||
    t.orders&&t.orders.user!==owner||t.fills&&t.fills.user!==owner||
    t.context.index!==159||t.context.szDecimals!==2||!Array.isArray(t.context.issues)||t.context.issues.length)return false
 const positive=v=>typeof v==='string'&&/^[1-9][0-9]{0,77}$/.test(v)
 const side=(levels,d)=>Array.isArray(levels)&&levels.length<=20&&levels.every((r,i)=>
   positive(r?.price)&&positive(r?.size)&&(!i||(BigInt(r.price)-BigInt(levels[i-1].price))*d>0n))
 return positive(t.external.mark)&&positive(t.external.oracle)&&positive(t.context.mark)&&positive(t.context.oracle)&&
  side(t.book.bids,-1n)&&side(t.book.asks,1n)&&
  (incomplete||BigInt(t.book.bids[0].price)<BigInt(t.book.asks[0].price))
}
function sampleDeadline(path,data,response,clock,overlap=false){
 const cc=response.headers.get('Cache-Control')||''
 const seconds=Number(/(?:^|,)\s*max-age=(\d+)\s*(?:,|$)/i.exec(cc)?.[1])
 const age=Number(response.headers.get('Age')||0)
 if(!/(?:^|,)\s*public\s*(?:,|$)/i.test(cc)||/no-store|private|no-cache/i.test(cc)||
   !Number.isSafeInteger(seconds)||seconds<=0||!Number.isSafeInteger(age)||age<0||
   response.headers.has('Set-Cookie')||!/^(?:accept-encoding)?$/i.test(response.headers.get('Vary')||''))return 0
 const time=Date.parse(response.headers.get('Date')||'')
 const elapsed=Math.max(age*1000,Number.isFinite(time)?clock-time:0)
 const deadline=clock+Math.min(seconds*1000-elapsed,4000)
 const valid=n=>Number.isSafeInteger(n)&&n>0&&n<=clock+1500&&n+15000>clock+1500
 if(path==='/api/v5/pool'){
  const r=data.row,s=r?.state
  if(!r||!valid(r.stamp)||r.paused!==false||s?.paused!==false||r.chain!==99901||
    r.address!=='0xC80648b76312C2F0D8867811e0a4488F6CA001F6'||s.amm!==r.address||
    r.account!=='0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF'||s.account!==r.account||
    !Number.isSafeInteger(r.height)||r.height<30586273||!/^0x[a-fA-F0-9]{64}$/.test(r.hash)||!BigInt(r.hash)||
    s.hedgeMandate!=='0xaD83788CcAE7A419D91CF4D3b76073641f0E571E'||s.mandate!==s.hedgeMandate||
    s.maxSize!=='5000000000000000'||s.roleEpoch!==s.epoch||s.target!=='40000000000000000')return 0
  return Math.min(deadline,r.stamp+10000)
 }
 const t=data.tape
 if(!t||t.key!=='mainnet'||t.chain!==99901||t.coin!=='HYPE'||t.index!==159||
   !valid(t.started)||!valid(t.completed)||!valid(t.context?.received)||!valid(t.book?.time)||
   !Array.isArray(t.book.bids)||!Array.isArray(t.book.asks)||!t.errors||Array.isArray(t.errors)||typeof t.errors!=='object'||
   Object.keys(t.errors).length&&(!overlap||!t.book.asks.length||!t.book.bids.length||!ancillaryOnly(t,valid)))return 0
 if(!t.book.bids.length||!t.book.asks.length){
  // A measured empty side is evidence for waiting displays only. Never
  // issue or retain a quote or cache a negative book for the next poll.
  const kind=t.book.asks.length?'EMPTY_BID':t.book.bids.length?'EMPTY_ASK':'EMPTY_BOOK'
  if(!overlap||data.marketCondition?.depth!==kind||data.marketCondition.executable!==false||
     !valid(t.orders?.at)||!ancillaryOnly(t,valid,true))return 0
 }
 return Math.min(deadline,Math.min(t.started,t.context.received,t.book.time)+9000)
}
function noSample(status=503,ms=1000){
 return Response.json({error:'SOURCE_UNAVAILABLE'},{status,headers:{...headers,
  'Retry-After':String(Math.max(1,Math.ceil(ms/1000))),'X-Market-Source':'backoff'}})
}
function deliverSample(item,source){
 return new Response(item.text,{headers:{...headers,'X-Market-Source':source}})
}
async function loadSample(path,item,env){
 const fail=(status,hint)=>{
  if(samples.get(path)!==item)return noSample()
  const waitMs=Math.max(hint,Math.min(8000,(status===429?2200:800)*2**Math.min(4,item.failures++))+jitter())
  item.status=status
  item.retry=now()+waitMs
  return noSample(status,waitMs)
 }
 try{
  const response=await env.PUBLIC_READ.fetch(new Request(base+path+'?network=mainnet',{
   method:'GET',credentials:'omit',redirect:'manual',signal:AbortSignal.timeout(14500)}))
  if(samples.get(path)!==item||now()>=item.lease){
   try{await response.body?.cancel()}catch{}
   return noSample()
  }
  if(response.status!==200||response.headers.has('Retry-After')||!response.headers.get('content-type')?.includes('application/json')){
   const hint=retryHint(response)
   try{await response.body?.cancel()}catch{}
   return fail([409,429].includes(response.status)?response.status:503,hint)
  }
  const text=await response.text(),data=JSON.parse(text),clock=now()
  if(samples.get(path)!==item||clock>=item.lease)return noSample()
  if(data?.chain!==99901||data.planHash!==marketPlan||data.network!=='mainnet'||data.writes!==0||data.maySign!==false)
   return fail(503,0)
  const until=sampleDeadline(path,data,response,clock)
  if(until>clock&&text.length<=524288&&!writers){
   item.text=text
   item.until=until
   item.failures=0
  }else{
   if(path==='/api/v5/live'&&!writers&&text.length<=524288){
    const cutoff=Math.min(clock+150,item.lease,sampleDeadline(path,data,response,clock,true))
    if(cutoff>clock){item.text=text;item.joinUntil=cutoff}
   }
   // Remove the map entry immediately. Only readers already waiting on
   // this object can see it. A financial write also revokes detached reads.
   samples.delete(path)
  }
  return deliverSample({text},'upstream')
 }catch{return fail(503,0)}
 finally{item.pending=false}
}
async function market(path,env,ctx){
 const active=samples.get(path),clock=now()
 if(active?.pending&&active.lease>clock){
  let delay=16
  while(active.pending&&samples.get(path)===active&&now()<active.lease){
   await wait(delay)
   delay=Math.min(100,delay*2)
  }
  if(!active.pending&&active.joinUntil>now()&&!writers&&active.epoch===marketEpoch)
   return deliverSample(active,'overlap')
  if(active!==samples.get(path)||active.pending)return noSample()
  if(active.until>now()&&!writers)return deliverSample(active,'joined')
  return noSample(active.status,active.retry-now())
 }
 if(active?.retry>clock)return noSample(active.status,active.retry-clock)
 if(active?.until>clock&&!writers)return deliverSample(active,'memory')
 const item={pending:true,epoch:marketEpoch,lease:clock+15000,retry:0,until:0,failures:active?.failures||0}
 samples.set(path,item)
 const task=loadSample(path,item,env)
 ctx?.waitUntil?.(task.then(()=>{},()=>{}))
 return task
}
// Keep the original request alive if its browser closes during a shared
// fee read. Other invocations only poll data, never await its IO.
function preferred(env,ctx){
 const span=crypto.randomUUID(),began=now()
 const track=(event,data)=>{try{console.log(JSON.stringify({event:'p2312a.'+event,span,ms:now()-began,...data}))}catch{}}
 const task=quote(env,ctx,{span,track}).then(response=>{
  track('result',{status:response.status,attempts:Number(response.headers.get('X-Quote-Attempts')),
   origin:response.headers.get('X-Quote-Source'),category:response.headers.get('X-Quote-Class')})
  return response
 })
 ctx?.waitUntil?.(task.then(()=>{},()=>{}))
 return task
}
export default {
 async fetch(req,env,ctx){
  const u=new URL(req.url)
  if(u.origin!=='https://prommx-2312a-preview.julenosinger.workers.dev')return new Response(null,{status:404})
  if(u.pathname==='/api/public-pool/proofs'){
   if(u.search||req.method!=='POST'||req.headers.get('origin')!==u.origin||
      req.headers.get('content-type')!=='application/json'||!(Number(req.headers.get('content-length'))>0&&
      Number(req.headers.get('content-length'))<=1024))return new Response(null,{status:403})
   if(typeof app.publicPoolProofs!=='function')return Response.json({error:'POOL_NOT_DEPLOYED'},{status:409,headers})
   return app.publicPoolProofs(req,env)
  }
  if(u.pathname==='/intent'||u.pathname.startsWith('/intent/')){
   const write=req.method==='POST'&&u.pathname==='/intent'
   const read=req.method==='GET'&&/^\/intent\/(?:fees|0x[a-f0-9]{64}|activity\/0x[a-fA-F0-9]{40})$/.test(u.pathname)
   if(!(read||write)||u.search)return new Response(null,{status:404})
   if(write&&(req.headers.get('origin')!==u.origin||req.headers.get('content-type')!=='application/json'||
     !(Number(req.headers.get('content-length'))>0&&Number(req.headers.get('content-length'))<=12288)))return new Response(null,{status:403})
   const fees=read&&u.pathname==='/intent/fees'
   // Opt out only. A browser can never grant a discounted admission.
   const standard=req.headers.get('X-Standard-Price')==='1'
   if(fees)return preferred(standard?{EXECUTOR:env.EXECUTOR,PUBLIC_READ:env.PUBLIC_READ}:env,ctx)
   let result
   const packet=write?await req.arrayBuffer():null
   if(write&&packet.byteLength!==Number(req.headers.get('content-length')))return new Response(null,{status:403})
   if(write){writers++;writeUntil=now()+30000;expireSlot()}
   try{
    result=await (write&&!standard?lane(env):env.EXECUTOR).fetch('https://private.invalid'+u.pathname,write?{
      method:'POST',headers:{'Content-Type':'application/json'},body:packet,redirect:'error'}:undefined)
   }finally{if(write){writers--;expireSlot()}}
   // Return only fields consumed by the client. The private ledger,
   // exceptions, forecasts and server timings never cross this boundary.
   if(!result.ok)return Response.json({error:result.status===429?'BUSY':'UNAVAILABLE'},{status:result.status,headers})
   const value=await result.json()
   if(u.pathname.startsWith('/intent/activity/')){
    if(!Array.isArray(value))return Response.json([],{headers,status:502})
    return Response.json(value.slice(-50).map(({id,hash})=>({id,hash})),{headers})
   }
   const {id,chain,router,stage,hash}=value
   const safe={id,chain,router,stage,hash}
   if(read&&stage==='REFUSED'&&!hash&&u.pathname==='/intent/'+id&&
      chain===99901&&router==='0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633')
    safe.reason=refusalCodes.has(value.reason)?value.reason:'UNCLASSIFIED'
   return Response.json(safe,{status:result.status,headers})
  }
  if(!['GET','HEAD'].includes(req.method))return Response.json({error:'REVIEW_ONLY'},{status:405,headers})
  if(u.pathname==='/api/intent/status'&&req.method==='HEAD')return new Response(null,{headers})
  if(u.pathname==='/api/intent/status')
   {
    const f=await preferred(env,ctx)
    const ready=f.ok&&eligible(await f.json().catch(()=>null),Date.now())
    return Response.json({phase:'2.3.12A',chains:[99901],tariffAvailable:ready,scope:'TARIFF_ONLY',executionVerified:false,execution:ready,approval:ready,relayer:ready,deployments:['0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633']},{headers})
   }
  if(u.pathname.startsWith('/api/')){
   if(!reads.has(u.pathname)||u.search.length>768)return new Response(null,{status:404})
   if(req.method==='GET'&&u.search==='?network=mainnet'&&
    (u.pathname==='/api/v5/pool'||u.pathname==='/api/v5/live'))return market(u.pathname,env,ctx)
   if(u.pathname==='/api/activation'&&!/^\?network=(mainnet|testnet)$/.test(u.search))return new Response(null,{status:404})
   const target=new URL(u.pathname,base)
   target.search=u.search
   try{
    // Same-zone workers.dev subrequests can be rejected. The binding
    // sees only a new GET with a fixed origin and a public path. Do not
    // forward any inbound identity, cookie, authorization or custom header.
    const result=await env.PUBLIC_READ.fetch(new Request(target.href,{
     method:'GET',redirect:'manual',signal:AbortSignal.timeout(19000)}))
    if(result.headers.get('content-type')?.includes('application/json')&&
       [200,400,403,404,408,409,429,502,503,504].includes(result.status)){
     const safe={...headers}
     const delay=retryHint(result)
     if(delay)safe['Retry-After']=String(Math.ceil(delay/1000))
     const history=result.headers.get('X-History-Status')
     if(['/api/v5/margin','/api/v5/funding'].includes(u.pathname)&&/^[A-Z_]{2,48}$/.test(history||''))safe['X-History-Status']=history
     if(u.pathname==='/api/activation'){
      if(!result.ok)return Response.json({error:'CHECK_FINALITY'},{status:result.status,headers:safe})
      const {authenticatedCheckpoint}=await result.json()
      if(!authenticatedCheckpoint||authenticatedCheckpoint.scope!=='HISTORICAL_ONLY')throw Error('CHECK_FINALITY')
      return new Response(req.method==='HEAD'?null:JSON.stringify({authenticatedCheckpoint}),{headers:safe})
     }
     return new Response(req.method==='HEAD'?null:result.body,{headers:safe,status:result.status})
    }
   }catch{}
   // No secondary, unmetered RPC path when PUBLIC_READ is under pressure.
   return Response.json({error:'SOURCE_UNAVAILABLE'},{status:503,headers})
  }
  const asset=await app.fetch(req,{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},ctx)
  if(req.method!=='GET'||u.pathname!=='/vault/forge-reader.js')return asset
  const tagged=new Response(asset.body,asset)
  tagged.headers.set('X-Prommx-Release','2312A.1')
  return tagged
 }
}
