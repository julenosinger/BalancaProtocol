'use strict'
// Laboratory transport candidate only. Each invocation serves a single approved
// start, after the pinned meter's scope/identity/weight checks. No provider I/O.
// Before the grant is handed off, only this function owns it. After handoff
// the caller alone owns it. A lost or ambiguous reply never triggers retries.
const check=ok=>{if(!ok)throw Error('LEASE_INPUT')}
const sources=new Set(['HYPER_INFO','HYPER_INFO_TEST','HYPER_EVM','HYPER_EVM_TEST',
  'PUBLICNODE','DRPC','KINETIQ','KINETIQ_TEST'])
async function handoff({start,call,signal,ended,clock=Date.now,arrival=clock(),timeout=ms=>AbortSignal.timeout(ms)}){
  check(typeof call==='function'&&Number.isFinite(arrival)&&start?.op==='start'&&typeof start.id==='string'&&/^[a-f0-9-]{36}$/.test(start.id)&&
    sources.has(start.source)&&[0,1,2,3].includes(start.rank)&&Number.isSafeInteger(start.weight)&&
    start.weight>0&&typeof start.candle==='boolean'&&typeof ended==='function')
  const {id,source}=start
  const abort=()=>signal?.aborted===true||ended()
  const began=arrival
  const age=clock()-began
  if(abort()||age<0||age>=2400)return {state:'BEFORE_START'}
  // The DO has its own 1s/2s queue deadline. Keep listening for its decision
  // even if the consumer goes away; never extend the 2.4s client deadline.
  const gate=timeout(Math.ceil(2400-age))
  let reply
  try{reply=await call(start,gate)}catch{return {state:'UNKNOWN'}}
  if(reply?.admit!==true){
    if(!reply||reply.admit!==false&&reply.admit!==undefined||typeof reply.why!=='string')return {state:'UNKNOWN'}
    return {state:'DENIED',reply}
  }
  if(reply.why!==undefined)return {state:'UNKNOWN'}
  if(!abort()&&!gate.aborted&&clock()>=began&&clock()-began<2400)
    return {state:'HANDOFF',reply}
  // Confirmed grant, never returned to its consumer. Release this id only,
  // never refund the rolling charge or claim consumer I/O / a consumer ACK.
  try{
    const response=await call({op:'release',source,id,inconclusive:true},timeout(2400))
    return {state:response?.closed===true?'ABANDONED':'UNCONFIRMED'}
  }catch{return {state:'UNCONFIRMED'}}
}
// Isolated pressure test on a separate, disposable controller database.
// No consumer participates, no captured provider data, no financial credit.
async function pressure({call:send,uuid,clock=Date.now,pause=ms=>new Promise(res=>setTimeout(res,ms))}){
  const call=(x,sig)=>send(x,sig??AbortSignal.timeout(3500))
  const make=(source,units,rank,candle=false)=>({op:'start',id:uuid(),source,weight:1,units,rank,candle})
  const start=async x=>{check((await call(x)).admit===true);return x}
  const close=async x=>{check((await call({op:'release',source:x.source,id:x.id,inconclusive:true})).closed===true)}
  const a='HYPER_INFO',b='HYPER_INFO_TEST'
  const gone=make(b,2,3)
  const lost=await start(gone)
  const before=clock()
  const blocked=await call(make(a,2,3))
  const elapsed=clock()-before
  check(blocked.why==='BUSY')
  await close(await start(make(a,21,0,true)))
  // This test is the owner of the initial grant; no external releases.
  await close(lost)
  await close(await start(make(a,2,3)))
  let ended=false
  const x=make(b,520,3)
  const result=await handoff({start:x,clock,ended:()=>ended,call:async (msg,sig)=>{
    const reply=await call(msg,sig)
    if(msg.op==='start')ended=true
    return reply
  }})
  check(result.state==='ABANDONED')
  await close(await start(make(a,2,3)))
  check((await call(make(a,520,3))).why==='RESERVED')
  // 526 units charged to rank 3; 598 - 526 = 72. Allow start-rate
  // tokens to replenish without resetting the rolling weighted ledger.
  await pause(1100)
  for(const n of [60,2,2,2,2,2,2])await close(await start(make(b,n,3)))
  await pause(1100)
  check((await call(make(a,2,3))).why==='RESERVED')
  await close(await start(make(b,21,0,true)))
  return {blockedMs:elapsed,lateGrantReleased:true,retainedDebit:true,ordinaryBoundary:598,critical:true}
}
// One instance for an entire rehearsal. Only background Info is queued.
// Higher priorities go straight to the shared controller. Never share a reply,
// reclassify a sample or hide a local admission failure as provider throttling.
function transport({call,clock=Date.now,limit=14}){
  check(typeof call==='function'&&Number.isSafeInteger(limit)&&limit>=1&&limit<=14)
  const waiting=[],stats=Object.create(null)
  let owner=null,wake=null
  function arm(){
    if(wake!==null){clearTimeout(wake);wake=null}
    if(waiting.length&&owner?.until!==undefined){
      const held=owner
      wake=setTimeout(()=>{wake=null;if(owner===held){reap();arm()}},Math.max(1,Math.ceil(held.until-clock())))
    }
  }
  const record=code=>{stats[code]=(stats[code]||0)+1}
  const stop=code=>{record(code);throw Error(code)}
  function next(){
    while(!owner&&waiting.length){
      const item=waiting.shift()
      if(item.signal?.aborted||clock()>=item.deadline){item.done(false);continue}
      owner=item.owner
      item.done(true)
    }
  }
  // A missing acknowledgement invalidates the entire rehearsal. Expiry
  // releases only local exclusion. It never manufactures a controller ACK.
  function reap(){
    if(owner?.until!==undefined&&clock()>=owner.until){
      record('EXPIRED_UNACKED')
      unlock(owner)
    }
  }
  function queue(lease,signal,arrival){
    reap()
    if(signal?.aborted||clock()<arrival||clock()>=arrival+1800)return Promise.resolve(false)
    if(!owner){owner=lease;return Promise.resolve(true)}
    if(waiting.length>=limit)stop('LOCAL_FULL')
    const remaining=1800-(clock()-arrival)
    if(remaining<=0||signal?.aborted)return Promise.resolve(false)
    record('QUEUED')
    return new Promise(resolve=>{
      const cancel=()=>item.done(false)
      const item={owner:lease,signal,deadline:arrival+1800,done(ok){
        clearTimeout(timer)
        signal?.removeEventListener('abort',cancel)
        const index=waiting.indexOf(item)
        if(index!==-1)waiting.splice(index,1)
        if(!waiting.length)arm()
        resolve(ok)
      }}
      const timer=setTimeout(cancel,remaining)
      signal?.addEventListener('abort',cancel,{once:true})
      waiting.push(item)
      arm()
    })
  }
  function unlock(slot){
    if(owner===slot){owner=null;next();arm()}
  }
  // The original strict meter must authorize each dispatch. Unknown replies,
  // late grants and local waits are terminal errors for a positive vector.
  async function dispatch(meter,x,{signal,ended,arrival=clock()}){
    return meter.gate(x,async()=>{
      reap()
      if(x.op==='release'){
        const response=await call(x,signal)
        reap()
        if(response?.closed===true&&owner?.meter===meter&&owner.id===x.id&&owner.source===x.source)
          unlock(owner)
        return response
      }
      const background=x.rank===3&&['HYPER_INFO','HYPER_INFO_TEST'].includes(x.source)
      const slot={meter,id:x.id,source:x.source}
      if(background&&!await queue(slot,signal,arrival))stop('LOCAL_DEADLINE')
      if(background&&(clock()<arrival||clock()>=arrival+1800||signal?.aborted||ended())){
        unlock(slot)
        stop('LOCAL_DEADLINE')
      }
      let r
      try{r=await handoff({start:x,call,signal,ended,clock,arrival})}
      finally{if(background){slot.until=clock()+12500;arm()}}
      if(r.state==='HANDOFF'){record('HANDOFF');return r.reply}
      if(r.state==='UNKNOWN'||r.state==='UNCONFIRMED')stop(r.state)
      if(background)unlock(slot)
      if(r.state==='DENIED'){record('DENIED');return r.reply}
      stop(r.state)
    })
  }
  function finish(){
    reap()
    check(!owner&&!waiting.length&&!stats.EXPIRED_UNACKED&&!stats.UNKNOWN&&!stats.UNCONFIRMED)
    return {...stats}
  }
  return {dispatch,finish}
}
module.exports={handoff,pressure,transport}
