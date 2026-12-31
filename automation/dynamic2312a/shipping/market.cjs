'use strict'
// Worker results are for public display only. No transaction builder accepts
// a decoded view in place of the independent wallet-time RPC session.
const {check,hash}=require('../automation/v5/finality.cjs')
const {record}=require('../automation/v5/releases234.cjs')
function scope(c,body){
 const r=record(c.chain)
 check(body?.planHash===r.planHash&&body.chain===c.chain&&body.network===c.key&&body.writes===0&&body.maySign===false,
  'Unexpected V5 data source.')
 return r
}
function projection(c,body,now=Date.now()){
 const {history,input,finalized}=scope(c,body),row=body.row,s=row?.state
 const num=x=>{
  check(typeof x==='string'&&/^-?\d{1,78}$/.test(x),'Invalid quantity.')
  return BigInt(x)
 }
 const amm=history[0].to,mandate=history[1].to
 check(row?.address===amm&&row.account===input.account&&row.chain===c.chain&&s?.amm===amm&&
  s.hedgeMandate===mandate&&s.mandate===mandate&&s.account===input.account&&s.treasury===input.treasury&&
  s.base===c.wrapped&&s.usd===c.usdc&&s.paused===row.paused&&typeof s.paused==='boolean'&&
  s.roleEpoch===s.epoch&&s.maxSize===input.maxSize&&s.target===input.target&&row.target===s.target&&
  row.fee===s.FEE&&row.cap===s.maxSize&&row.minimum===s.minMargin&&
  hash(row.hash)&&Number.isSafeInteger(row.height)&&row.height>=finalized.height&&
  Number.isSafeInteger(row.stamp)&&row.stamp>0&&row.stamp<=now+2000,'V5 checkpoint or identity mismatch.')
 for(const k of ['guardian','recoveryAdmin','reporter','verifier','witness','reconciler'])
  check(s[k]===input[k],'Changed V5 identity.')
 const asset=(v,token)=>{
  check(v?.token===token,'Wrong reserve.')
  const r={token,dp:token===c.wrapped?18:6,symbol:token===c.wrapped?'WHYPE':'USDC'}
  for(const k of ['reserves','available','committed','hedge','fees','actual','tracked']){
   r[k]=num(v[k]);check(r[k]>=0n,'Negative reserve.')
  }
  check(r.available===r.reserves-r.committed-r.hedge&&r.tracked===r.reserves+r.fees&&r.actual>=r.tracked,'Inconsistent V5 reserves.')
  return r
 }
 const balances={}
 for(const [key,owner] of [['treasury',input.treasury],['dedicated',input.account]]){
  const b=row.balances?.[key]
  if(b&&b.owner===owner)balances[key]={owner,...Object.fromEntries(['base','quote','native'].map(k=>[k,b[k]==null?null:num(b[k])]))}
 }
 const state=Object.fromEntries(Object.entries(s).map(([k,v])=>[k,typeof v==='string'&&/^-?\d+$/.test(v)?num(v):v]))
 check(!row.arb||+row.arb.height===row.height&&+row.arb.id===c.chain&&hash(row.arb.parent),'Invalid ArbSys checkpoint.')
 const deploymentEvents=history.map(r=>({height:r.height,hash:r.hash,tx:r.tx,idx:r.idx,kind:'V5 · '+r.name,
  body:JSON.stringify({utc:r.utc,fields:{chain:c.chain,nonce:r.nonce,feeWei:r.bill.feeWei,
   gasPolicy:r.bill.compliance,exceptions:r.bill.deviations,events:r.events}})})).reverse()
 return {...row,base:asset(row.base,c.wrapped),quote:asset(row.quote,c.usdc),state,balances,deploymentEvents,
  target:num(row.target),cap:num(row.cap),fee:num(row.fee),minimum:num(row.minimum)}
}
const blackout=new Map()
function cooldown(network,path='live'){
 if(!['mainnet','testnet'].includes(network)||!['live','pool'].includes(path))return 0
 const until=blackout.get('/api/v5/'+path+'?network='+network)
 return until?Math.max(0,Math.ceil(until-performance.now())):0
}
function backoff(uri,r){
 const raw=r.headers.get('retry-after')
 const ms=raw&&(/^\d+$/.test(raw)?Number(raw)*1000:Date.parse(raw)-Date.now())
 const hint=Number.isSafeInteger(ms)?Math.max(0,ms):raw!==null?30000:0
 blackout.set(uri,Math.max(blackout.get(uri)||0,performance.now()+Math.max(hint,r.status===429?2500:900)+Math.random()*250))
}
async function read(c,path,signal){
 signal.throwIfAborted()
 const deadline=performance.now()+16500
 const uri='/api/v5/'+path+'?network='+c.key
 check(!(blackout.get(uri)>performance.now()),'V5 read delayed.')
 const origin=globalThis.location?.origin
 const current=origin==='https://prommx-2312a-preview.julenosinger.workers.dev'
 const selected=c.key==='mainnet'&&c.chain===99901&&(current||origin==='https://prommx-2311a-preview.julenosinger.workers.dev')||
   c.key==='testnet'&&c.chain===99801&&current
 const early=selected&&globalThis.prommxMarket2311a
 const entry=early&&early.get(uri)
 let r
 if(entry){
  early.delete(uri)
  if(!early.size)delete globalThis.prommxMarket2311a
  // An older preload can still carry a binding rate signal. Inspect its
  // status before discarding stale data. Never overlap its bounded GET.
  const cancel=()=>entry.ctrl.abort()
  signal.addEventListener('abort',cancel,{once:true})
  try{r=await entry.task}finally{signal.removeEventListener('abort',cancel)}
  check(r&&r.url===location.origin+uri,'V5 read delayed.')
  // Do not drop a binding status when the consumer leaves in the same
  // microtask. A successful preload ages while its headers are in flight.
  if(r.ok&&!r.headers.has('retry-after')&&
     (signal.aborted||!Number.isFinite(entry.at)||performance.now()-entry.at>=10000)){
   try{await r.body?.cancel()}catch{}
   signal.throwIfAborted()
   r=null
  }
 }
 if(!r){
  // The preload and a replacement share a single elapsed-time budget.
  // Another consumer may have learned a cooldown while we were waiting.
  const left=deadline-performance.now()
  check(left>0&&!(blackout.get(uri)>performance.now()),'V5 read delayed.')
  signal.throwIfAborted()
  r=await fetch(uri,{signal:AbortSignal.any([signal,AbortSignal.timeout(Math.ceil(left))]),
   credentials:'omit',cache:'no-store',redirect:'error'})
 }
 if(!r.ok||r.headers.has('retry-after')){
  backoff(uri,r)
  try{await r.body?.cancel()}catch{}
  signal.throwIfAborted()
  throw Error('V5 read delayed.')
 }
 if(signal.aborted||performance.now()>=deadline||blackout.get(uri)>performance.now()){
  try{await r.body?.cancel()}catch{}
  signal.throwIfAborted()
  throw Error('V5 read delayed.')
 }
 const body=await r.json()
 signal.throwIfAborted()
 check(performance.now()<deadline&&!(blackout.get(uri)>performance.now()),'V5 read delayed.')
 scope(c,body)
 return body
}
// The legacy live endpoint can supply current HYPE prices during an outage.
// Discard all protocol states, account fields, positions and order information.
function pricesOnly(c,body){
 const t=body?.tape,r=record(c.chain)
 check(body?.chain===c.chain&&body.network===c.key&&body.writes===0&&body.maySign===false&&
  t?.chain===c.chain&&t.key===c.key&&t.coin==='HYPE'&&t.index===(c.chain===99901?159:135),'Wrong tape network.')
 const {key,chain,coin,index,started,completed,context,book,errors}=t
 return {network:c.key,chain:c.chain,writes:0,maySign:false,planHash:r.planHash,
  tape:{key,chain,coin,index,started,completed,context,book,errors},lastError:'V5_ACCOUNT_UNAVAILABLE'}
}
async function tape(c,signal){
 // A negative result is not permission to bypass ReadBudget on another URL.
 try{return await read(c,'live',signal)}catch{return null}
}
module.exports={read,projection,scope,tape,pricesOnly,cooldown}
