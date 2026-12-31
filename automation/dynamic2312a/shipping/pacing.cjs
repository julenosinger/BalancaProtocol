'use strict'
// The meter still decides every physical start. One stream, one in-flight
// envelope and at most seven charged reads per rolling second per origin.
// Include each member of the previous batches when continuing into the frame.
function pacing(times,now,weight=1){
 if(!Array.isArray(times)||!Number.isSafeInteger(now)||!Number.isSafeInteger(weight)||weight<1||weight>3||
   !times.every((x,i)=>Number.isSafeInteger(x)&&x<=now&&(!i||times[i-1]<=x)))throw Error('CLOCK')
 const n=times.length,k=n+weight-8
 return Math.max(0,n?times[n-1]+75-now:0,k>=0?times[k]+1015-now:0)
}
function pause(ms,signal){
 return new Promise((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(signal.reason)}
  const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms)
  signal.addEventListener('abort',abort,{once:true})
 })
}
// Kept inside the caller's invocation. Only calls already requested by the
// pinned projection may share a POST. No prefetch or replay on partial errors.
function feeQueue(dispatch,now=Date.now,wait=pause){
 const queue=[],starts=[],ids=new Set()
 let active=false,failed=null,signal
 async function drain(){
  while(queue.length){
   let jobs=[]
   try{
    signal.throwIfAborted()
    // Fill the available window even when only one or two debits fit.
    for(;;){
     const delay=pacing(starts,now())
     if(!delay)break
     await wait(delay,signal)
     signal.throwIfAborted()
    }
    const at=now()
    let weight=Math.min(3,queue.length)
    while(weight>1&&pacing(starts,at,weight))weight--
    if(pacing(starts,at,weight))throw Error('CLOCK')
    jobs=queue.splice(0,weight)
    const body=jobs.map(j=>j.q)
    for(const q of body)starts.push(at)
    const value=await dispatch(weight===1?body[0]:body,signal)
    signal.throwIfAborted()
    const rows=weight===1?[value]:value
    if(!Array.isArray(rows)||rows.length!==weight||new Set(rows.map(x=>x?.id)).size!==weight)throw Error('STATE_CHANGED')
    const results=body.map(q=>{
     const row=rows.find(x=>x?.id===q.id)
     if(row?.jsonrpc!=='2.0'||Object.hasOwn(row,'error')||!Object.hasOwn(row,'result')||row.result==null)
      throw Error('STATE_CHANGED')
     return row.result
    })
    jobs.forEach((j,i)=>j.resolve(results[i]))
   }catch(e){
    failed=e||Error('STATE_CHANGED')
    for(const job of jobs.concat(queue.splice(0)))job.reject(failed)
    break
   }
  }
  active=false
 }
 return async(q,stop)=>{
  if(failed)throw failed
  stop.throwIfAborted()
  if(signal&&signal!==stop||!Number.isSafeInteger(q.id)||q.id<1||ids.has(q.id)||ids.size>=36)throw Error('STATE_CHANGED')
  signal=stop
  ids.add(q.id)
  return new Promise((resolve,reject)=>{
   queue.push({q,resolve,reject})
   if(!active){active=true;queueMicrotask(drain)}
  })
 }
}
module.exports={pacing,feeQueue}
