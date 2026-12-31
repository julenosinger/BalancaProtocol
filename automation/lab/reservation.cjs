'use strict'
// Laboratory transport candidate only. Each invocation serves a single approved
// start, after the pinned meter's scope/identity/weight checks. No provider I/O.
// Before the grant is handed off, only this function owns it. After handoff
// the caller alone owns it. A lost or ambiguous reply never triggers retries.
const check=ok=>{if(!ok)throw Error('LEASE_INPUT')}
const sources=new Set(['HYPER_INFO','HYPER_INFO_TEST','HYPER_EVM','HYPER_EVM_TEST',
  'PUBLICNODE','DRPC','KINETIQ','KINETIQ_TEST'])
async function handoff({start,call,signal,ended,clock=Date.now,timeout=ms=>AbortSignal.timeout(ms)}){
  check(start?.op==='start'&&typeof start.id==='string'&&/^[a-f0-9-]{36}$/.test(start.id)&&
    sources.has(start.source)&&[0,1,2,3].includes(start.rank)&&Number.isSafeInteger(start.weight)&&
    start.weight>0&&typeof start.candle==='boolean'&&typeof ended==='function')
  const {id,source}=start
  const abort=()=>signal?.aborted===true||ended()
  if(abort())return {state:'BEFORE_START'}
  const began=clock()
  // The DO has its own 1s/2s queue deadline. Keep listening for its decision
  // even if the consumer goes away; never extend the 2.4s client deadline.
  const gate=timeout(2400)
  let reply
  try{reply=await call(start,gate)}catch{return {state:'UNKNOWN'}}
  if(reply?.admit!==true){
    if(!reply||typeof reply.why!=='string')return {state:'UNKNOWN'}
    return {state:'DENIED',reply}
  }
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
async function pressure({call,uuid,clock=Date.now}){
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
  await close(await start(make(b,21,0,true)))
  return {blockedMs:elapsed,lateGrantReleased:true,retainedDebit:true,critical:true}
}
module.exports={handoff,pressure}
