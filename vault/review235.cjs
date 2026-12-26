'use strict'
// Review the economic envelope, never extend an observation, signature or quote.
const {within}=require('./fees234.cjs')
const duration=kind=>kind==='swap'?60000:180000
const stringify=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v)
function terms(p){
 const t=p.tx,a=p.atomic
 const scope={action:p.kind,chain:p.chain,market:p.amm,from:t.from,to:t.to,value:t.value,
  revision:p.revision,nonce:p.nonce,wrapper:p.implementation}
 if(!p.proof)return {...scope,calldata:t.data,simulation:p.simulation}
 const {pair,order,grant,publicGrant,planHash,method}=p.proof
 return {...scope,planHash,method,grant,publicGrant,marketNonce:order.nonce,sequence:order.sequence,
  account:pair.info.user,position:pair.info.size,infoMargin:pair.info.freeMargin,readMargin:pair.read.freeMargin,
  buy:order.buy,size:order.size,maxInput:order.maxIn,minReceived:order.minOut,fee:a.fee,
  input:a.input,output:a.output,mandate:a.mandate,tokens:a.tokens}
}
// This exception is limited to a reviewed V5 swap whose explicit min/max
// and fee bounds are visible. All non-price fields and fee caps still bind.
function compare(prior,next,limits=false){
 const a=terms(prior),b=terms(next)
 if(limits&&prior.kind==='swap'&&next.kind==='swap'&&prior.proof&&next.proof&&
    a.method==='swapAtomic'&&b.method==='swapAtomic'&&
    BigInt(b.maxInput)<=BigInt(a.maxInput)&&BigInt(b.input)<=BigInt(a.input)&&
    BigInt(b.minReceived)>=BigInt(a.minReceived)&&BigInt(b.output)>=BigInt(a.output)&&BigInt(b.fee)<=BigInt(a.fee)){
  for(const k of ['input','output','maxInput','minReceived','fee'])b[k]=a[k]
 }
 const fields=Object.keys({...a,...b}).filter(k=>stringify(a[k])!==stringify(b[k]))
 if(prior.fees&&next.fees){
  try{within(prior.fees,next.fees)}catch{fields.push('gas limit or price cap')}
 }else if(prior.fees||next.fees||BigInt(next.gas)*BigInt(next.price)>BigInt(prior.gas)*BigInt(prior.price))fields.push('network fee')
 return fields.map(k=>k==='calldata'?'contract parameters':k.includes('gas')||k==='network fee'?k:
  k+' '+String(a[k]??'—')+' → '+String(b[k]??'—')).join(' · ')
}
function current(p,now=Date.now()){
 return now-p.block.time<15000&&p.block.time<=now+2000&&
  (p.until==null||now+1000<p.until)&&(!p.proof||now+1000<p.proof.expires&&now+1000<Number(p.proof.order.deadline)*1000)
}
// An RPC sample can expire before the contract deadline. The previous
// signed nonce is still reserved then. Wait for rotation instead of asking
// the coordinator for the same expired round. This never extends a proof.
async function nextRound(proof,until,signal,progress,valid,now=Date.now,wait=delay){
 if(!proof)return
 const cutoff=Math.min(proof.expires,until??Infinity),end=Number(proof.order.deadline)*1000
 if(!Number.isSafeInteger(cutoff)||!Number.isSafeInteger(end)||end>now()+30000)throw Error('Invalid proof deadline.')
 if(cutoff>now()+5000||end<now()-1000)return
 progress('Waiting for the previous proof to expire before renewing the evidence')
 await wait(Math.max(1,end+1000-now()),signal)
 if(signal.aborted||!valid())throw Error('Selection changed. No transaction sent.')
}
function delay(ms,signal){
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted()
  function stop(){clearTimeout(timer);reject(Error('Selection changed. No transaction sent.'))}
  const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve()},ms)
  signal.addEventListener('abort',stop,{once:true})
 })
}
// A signer reconstructs the six closed UTC minutes again at seal time.
// Wait BEFORE sampling, never by moving the timestamps of an existing proof.
function candleWait(now=Date.now()){
 const phase=now%60000
 return phase>=51000?60000-phase+500:Math.max(0,500-phase)
}
// Retry the identical request for evidence only. Never wrap wallet calls,
// failed policy checks, the simulator or a transaction transport in this loop.
async function requestProof(position,body,signal,request=fetch,wait=delay,onAttempt,interactive=false){
 // The swap coordinator reserves a nonce. A timed-out request may still
 // be running. Never start another one after an ambiguous timeout.
 const swapDeadline=position?Infinity:Date.now()+20000
 for(let i=0;;i++){
  signal.throwIfAborted()
  if(Date.now()>=swapDeadline)throw Error('Quote timed out. No wallet request. Review again.')
  onAttempt?.(i)
  let r
  try{r=await request(position?'/api/v5/reconcile':'/api/v5/quote',{method:'POST',headers:{'Content-Type':'application/json'},
   credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(position?40000:Math.max(1,Math.min(14500,swapDeadline-Date.now())))]),body})}
  catch(e){
   if(!position&&e.name==='TimeoutError')throw Error('V5 quote timed out. No wallet request. Check again after the current round.')
   if(i||signal.aborted||!['TypeError','TimeoutError'].includes(e.name))throw e
   await wait(position?2500:650,signal)
   continue
  }
  const x=await r.json()
  if(r.ok)return x
  const retryable=['STALE_READING','STALE_OBSERVATION','ROUND_EXPIRED','BUSY','EXPIRED','UNORDERED',
   'L1_PRICE_CHANGED','CANDLE_ROLLOVER','STALE_CANDLES','RPC_UNAVAILABLE','RPC_THROTTLED','HYPER_RPC_UNAVAILABLE','STALE_BLOCK','STALE_SOURCE'].includes(x.error)||
   /^RPC_(KINETIQ|PUBLICNODE)_(FINALITY|CHAIN|CODE|BLOCK|CALL)_(UNAVAILABLE|THROTTLED|TIMEOUT)$/.test(x.error)
  if(i>=(interactive?1:2)||!(r.status===409&&retryable||r.status===429&&x.error==='BUSY'))
   throw Error(position&&x.error==='OWNER_AUTHORIZATION_REQUIRED'?'V5 · A position permit for this wallet is required. Check its expiry.':explain(x))
  const source=x.error==='STALE_CANDLES'||x.error==='CANDLE_ROLLOVER'
  const bounded=Number.isInteger(x.retryAfterMs)&&x.retryAfterMs>0&&x.retryAfterMs<=10000?x.retryAfterMs:0
  const pause=!interactive?(i===0?2500:5000):x.error==='BUSY'?2500:source?Math.max(850,candleWait(),bounded):800
  if(interactive&&Date.now()+pause+4000>=swapDeadline)throw Error(explain(x))
  await wait(pause,signal)
 }
}
function explain(x){
 const why={
  OWNER_AUTHORIZATION_REQUIRED:'No public proof service is active for this market.',
  EMERGENCY_STOP:'Emergency stop active. No new proofs can be issued.',
  SCOPE:'Check the market limit, amount and order details.',
  STOPPED:'Public proofs stopped. No order was submitted.',
  SIZE_LIMIT:'The amount exceeds the on-chain maximum swap size.',
  SIGNER_UNAVAILABLE:'An independent signer is unavailable. Check the quorum in Liquidity.',
  SCOPE_CHANGED:'The market authorization changed. Check the current policy.',
  SEQUENCE_LIMIT:'The public sequence range is exhausted. A new market policy is required.',
  INSUFFICIENT_MARGIN:'Dedicated margin is below the minimum. Only trades that reduce exposure can pass.',
  NO_AUTHORIZED_QUORUM:'The private proof service is not connected on this network.',
  EXPIRED:'The proof expired. Fresh readings are required.',
  REORG:'A block changed. Wait for a canonical checkpoint.',
  UNORDERED:'The second HyperEVM block must follow the first observation.',
  STALE_READING:'A source exceeded the 15-second evidence window.',
  BUSY:'Another proof holds this nonce. Wait for its on-chain deadline.',
  PRICE_DIVERGENCE:'The mark and oracle exceed the permitted spread.',
  ARBSYS_FORK:'ArbSys and the verified Elysium block disagree.',
  OPEN_ORDERS:'The dedicated account has open orders.',
  ORDER_PENDING:'Reconcile the pending mandate order first.',
  LIQUIDITY:'Insufficient available output reserves.',
  L1_PRICE_CHANGED:'Price changed between independent reads. Refresh the evidence before trading.',
  QUOTE_EXPIRED:'The quote expired. Wait for a fresh proof.',
  SEQUENCE_CHANGED:'A different transaction changed the sequence. Review the new quote.',
  INSUFFICIENT_BALANCE:'Check the input token balance of the connected wallet.',
  INSUFFICIENT_ALLOWANCE:'Review an exact token approval for this market.',
  INSUFFICIENT_LIQUIDITY:'Available output reserves are below this order. Reduce the amount.',
  INSUFFICIENT_GAS:'There is not enough native HYPE in the transaction wallet for gas.',
  RISK_LIMIT_EXCEEDED:'The projected exposure violates a contract limit. Reduce the amount.',
  CANDLE_ROLLOVER:'Waiting for the next closed UTC minute before signing.',
  STALE_CANDLES:'The last six closed market candles are unavailable.',
  RPC_UNAVAILABLE:'RPC unavailable. The read will retry without submitting a transaction.',
  STATE_CHANGED:'Sequence or revision changed. Request a fresh quote.',
  STALE_BLOCK:'The RPC returned an old block. Refreshing evidence.',
  MARKET_PAUSED:'Market paused. No executable swap is possible until it reopens.',
  INVENTORY:'The projected inventory breaches a contract limit. Reduce the amount.',
  INSUFFICIENT_DEPTH:'Insufficient market depth. Reduce your trade size.',
  GROSS_LIMIT:'Gross exposure would exceed the limit. Reduce your trade size.',
  RESIDUAL_LIMIT:'Residual exposure would exceed the limit.',
  REDUCTION_ONLY:'Only a reduction of existing exposure is allowed.',
  DAILY_VOLUME:'Daily trading volume limit reached.'
 }
 const safe=k=>typeof k==='string'&&/^[a-zA-Z0-9_]{1,64}$/.test(k)?k.replaceAll('_',' '):''
 return ['V5',safe(x.role),safe(x.stage),why[x.error]||safe(x.error)||'Verification unavailable'].filter(Boolean).join(' · ')
}
// Keep actual contract time separate from the shorter evidence freshness gate.
function inclusionHeadroom(p,now=Date.now()){
 if(!p.proof)return Infinity
 const {order:o,prices:m,pair}=p.proof
 const deadlines=[Number(o.deadline),Number(pair.info.observedAt)+300,Number(pair.read.observedAt)+300]
 if(m)deadlines.push(Number(m.time)+30,Number(m.feed.time)+30)
 return Math.min(...deadlines)*1000-now
}
module.exports={candleWait,delay,inclusionHeadroom,duration,terms,compare,current,explain,nextRound,requestProof}
