'use strict'
// Read-only test bridge. Keep the original response, request id and caller
// deadline. A provider hint survives page changes and JSON error envelopes.
// No provider substitution and no new retry in this layer.
const {setTimeout:pause}=require('node:timers/promises')
const allowed=/^eth_(chainId|getTransactionByHash|getTransactionReceipt|getTransactionCount|getBalance|getBlockByNumber|getStorageAt|getCode|call|estimateGas|gasPrice)$/
function pace(send,rpc,{now=Date.now,sleep=ms=>pause(ms)}={}){
 let until=0,tail=Promise.resolve(),queued=0
 return async function read(url,init){
  const q=JSON.parse(init.body)
  if(url!==rpc||init.method!=='POST'||!allowed.test(q.method)||q.jsonrpc!=='2.0'||!Number.isSafeInteger(q.id)||
   !init.signal||queued>=6)throw Error('FEE_SCOPE')
  queued++
  const task=tail.then(async()=>{
   const signal=init.signal
   while(now()<until){
    signal.throwIfAborted()
    await sleep(Math.min(250,until-now()))
   }
   signal.throwIfAborted()
   until=now()+275
   const r=await send(url,{...init,credentials:'omit',redirect:'manual'})
   const hint=r.headers.get('retry-after')
   if(hint!==null||[429,503].includes(r.status)){
    const t=now(),next=hint===null?t+2000:/^[0-9]+$/.test(hint)?t+Number(hint)*1000:Date.parse(hint)
    until=Math.max(until,t+1000,Number.isSafeInteger(next)?next:Number.MAX_SAFE_INTEGER)
   }
   if(r.status===200&&hint===null){
    const value=await r.clone().json().catch(()=>null)
    if(!value||[-32005,-32017,429].includes(value.error?.code))until=Math.max(until,now()+2000)
   }
   return r
  }).finally(()=>{queued--})
  tail=task.catch(()=>{})
  return task
 }
}
module.exports={pace}
