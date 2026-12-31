'use strict'
// Public header only. Neither accounts nor amounts are guessed on pointer entry.
// Single-use, same registry and endpoint only. The wallet still checks runtime,
// chain, timestamp, and the header hash again after the grouped balance read.
const slots=new WeakMap(),limited=new WeakMap()
// Only the public display uses this order. Every failover restarts the entire
// verified checkpoint. Trading and wallet simulation keep their own clients.
function sources(c){
 return c.chain===99901?['wallet-backup','wallet']:['wallet']
}
function warm(r,c){
 if(!c||![99901,99801].includes(c.chain)||c.family!=='Elysium'||r.get(c.key)!==c)return
 const t=performance.now()
 if(t<(limited.get(c)??0))return
 limited.set(c,t+10000)
 const signal=AbortSignal.timeout(1500)
 const item={t,rpc:r.rpc,block:r.block,url:c.rpcURL}
 item.job=Promise.resolve().then(()=>r.block(c,r.rpc(c,signal,undefined,sources(c)[0])))
  .then(value=>({value}),error=>({error}))
 slots.set(c,item)
 return item.job
}
async function take(r,c,raw,provider,signal){
 signal.throwIfAborted()
 const x=slots.get(c)
 if(!x||!r.groupWallet||provider!==sources(c)[0])return r.block(c,raw)
 slots.delete(c)
 if(x.rpc!==r.rpc||x.block!==r.block||x.url!==c.rpcURL||performance.now()-x.t>=1500)return r.block(c,raw)
 const {value:b,error}=await x.job
 signal.throwIfAborted()
 if(error)throw error
 const age=Date.now()-b.time
 if(b.chain!==c.chain)throw Error('Wrong RPC network')
 if(performance.now()-x.t>=1500||!Number.isSafeInteger(age)||age<0||age>5000)return r.block(c,raw)
 return b
}
// One preparation slot even when both controls refer to the same node.
// Never request an account or intercept the user's click.
function listen(controls,prepare){
 for(const trigger of new Set(controls))if(trigger){
  for(const type of ['pointerenter','focus','pointerdown'])trigger.addEventListener(type,prepare)
 }
}
module.exports={warm,take,sources,listen}
