'use strict'
// Public GET-equivalent Ethereum reads, no wallet or tx object. Never invoke
// the historical live executor. Read both sources on the same anchored chain.
const {setTimeout:delay}=require('node:timers/promises')
const {observeFees}=require('../dynamic2312a/startup.cjs')
const {settleCaps}=require('../live2311/cost-policy.cjs')
const urls=['https://elysium-rpc.publicnode.com','https://elysium.drpc.org']
const methods=['eth_chainId','eth_getBlockByNumber','eth_gasPrice','eth_feeHistory']
async function main(){
 let seq=0
 const log=[]
 function provider(origin,i){
   let tail=Promise.resolve()
   return {origin,rpc:{send(method,params){
     tail=tail.then(async()=>{
       if(!methods.includes(method))throw Error('SCOPE')
       await delay(250)
       const row={i,method,code:'TRANSPORT'},id=++seq,t=performance.now()
       log.push(row)
       try{
         const res=await fetch(origin,{method:'POST',redirect:'error',signal:AbortSignal.timeout(4200),
           headers:{'content-type':'application/json'},body:JSON.stringify({id,jsonrpc:'2.0',method,params})})
         if(!res.ok){row.code='HTTP_'+res.status;throw Error('HTTP')}
         row.code='ENVELOPE'
         const body=await res.json()
         if(body.id!==id||body.jsonrpc!=='2.0'||body.error||body.result==null)throw Error('RPC')
         row.code='OK'
         return body.result
       }finally{row.ms=Math.round(performance.now()-t)}
     })
     return tail
   }},done:()=>tail.catch(()=>{})}
 }
 const clients=urls.map(provider)
 let status='UNVERIFIED'
 try{
   const value=await observeFees(clients)
   status=Date.now()-value.at>=15000?'STALE':value.maxFee>settleCaps.capPrice?'OVER_CAP':'READ_OK'
   console.log('GAS_HEAD',value.chain,String(value.block),String(value.maxFee))
 }catch(e){
   if(['Gas sources','Gas head','Gas reward','Gas price','Gas history length','Gas history height','Gas history base','Gas reorg'].includes(e.message))
     status=e.message.replaceAll(' ','_').toUpperCase()
 }finally{
   await Promise.all(clients.map(c=>c.done()))
   for(const r of log)console.log('READ',r.i,r.method,r.code,r.ms)
   console.log('PRICE_INPUT_ONLY',status,'EXECUTABLE=false CERTIFIED=0')
   if(status!=='READ_OK')process.exitCode=1
 }
}
main().catch(()=>{console.log('INPUT_BLOCKED');process.exitCode=1})
