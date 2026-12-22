'use strict'
const {check}=require('./finality.cjs')
// Whole-snapshot failover. Never retry a write or splice a missing header from another endpoint.
// One instance per environment. Budget is in RPC methods, not HTTP requests.
function createPool({chain,clock=Date.now,random=Math.random,capacity=24,spacing=12000,timeout=6500}){
 check([99801,99901].includes(chain),'WRONG_CHAIN')
 const lanes=new Map(),active=new Map()
 const lane=name=>{
  if(!lanes.has(name))lanes.set(name,{failures:0,next:0,used:0,since:clock(),inFlight:false})
  return lanes.get(name)
 }
 function run(key,providers,read){
  if(active.has(key))return active.get(key)
  async function job(){
   const attempts=[]
   for(const {name,batch} of providers){
    const l=lane(name),t=clock()
    if(t-l.since>=60000){l.since=t;l.used=0}
    if(t<l.next||l.inFlight||l.used>=capacity){attempts.push({name,reason:'COOLDOWN',until:l.next});continue}
    l.inFlight=true
    const c=new AbortController()
    let timer
    const limit=new Promise((_,reject)=>{timer=setTimeout(()=>{c.abort();reject(Error('TIMEOUT'))},timeout)})
    const send=async rows=>{
     check(!c.signal.aborted&&rows.length>0&&rows.every(([m])=>['eth_chainId','eth_getBlockByNumber','eth_getTransactionReceipt'].includes(m)),'READ_ONLY')
     check(l.used+rows.length<=capacity,'RPC_BUDGET')
     l.used+=rows.length
     return batch(rows,c.signal)
    }
    try{
     const value=await Promise.race([read(send,name,c.signal),limit])
     check(value.chain===chain,'WRONG_CHAIN')
     l.failures=0;l.next=clock()+spacing
     return {provider:name,elapsed:clock()-t,value,attempts}
    }catch(e){
     const reason=e.status===429||e.code===-32017?'RPC_THROTTLED':
      ['RPC_BUDGET','TIMEOUT','STALE_BLOCK','WRONG_CHAIN','WRONG_SCOPE','UNSTABLE_TAG','READ_ONLY'].includes(e.message)?e.message:'RPC_UNAVAILABLE'
     const wait=Math.min(120000,2000*2**Math.min(++l.failures,6))
     l.next=clock()+Math.max(spacing,wait,Math.min(300000,Number(e.retryAfter)*1000||0))+Math.floor(800*random())
     if(reason==='RPC_BUDGET')l.next=Math.max(l.next,l.since+60000)
     attempts.push({name,reason,until:l.next})
    }finally{clearTimeout(timer);c.abort();l.inFlight=false}
   }
   return {provider:null,value:null,attempts}
  }
  const task=job().finally(()=>active.delete(key))
  active.set(key,task);return task
 }
 return {run}
}
function rpcTransport(url,post){
 return async (rows,signal)=>{
  const req=rows.map(([method,params],id)=>({method,params,id,jsonrpc:'2.0'}))
  const result=await post(url,req,signal)
  check(Array.isArray(result)&&result.length===rows.length,'BAD_BATCH')
  return rows.map((_,id)=>{
   const r=result.find(x=>x.id===id)
   if(r?.error)throw Object.assign(Error('RPC_REJECTED'),{code:r.error.code})
   check(r?.jsonrpc==='2.0'&&Object.hasOwn(r,'result'),'BAD_REPLY')
   return r.result
  })
 }
}
module.exports={createPool,rpcTransport}
