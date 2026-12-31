'use strict'
// Probe only the public market read. Calling /intent/fees or the status
// endpoint may persist an issuance. Both are intentionally out of scope.
const {reference}=require('./display-depth.cjs')
const {model}=require('../../vault/live-model.cjs')
const {bounded}=require('../lab/r0-public.cjs')
const {setTimeout:wait}=require('node:timers/promises')
async function run(){
 const root='https://prommx-2312a-preview.julenosinger.workers.dev/api/v5/live?network='
 for(const key of ['mainnet','testnet']){
  const spec={key,chain:key==='mainnet'?99901:99801}
  let http=0,source='OTHER',sell='INVALID',buy='INVALID',hint=false
  const start=Date.now()
  try{
   const signal=AbortSignal.timeout(19000)
   const r=await fetch(root+key,{credentials:'omit',redirect:'manual',signal})
   http=r.status
   hint=r.headers.has('retry-after')
   const tag=r.headers.get('x-market-source')
   if(['memory','joined','overlap','upstream','backoff'].includes(tag))source=tag
   if(http!==200||hint||!r.headers.get('content-type')?.includes('application/json')){
    await r.body?.cancel()
    sell=buy='HTTP'
   }else{
    const {data}=await bounded(r,524288,signal)
    if(!data.planHash)throw Error()
    const now=Date.now(),x=model(data,spec,now)
    const size=key==='mainnet'?2000000000000000n:500000000000000n
    sell=reference(x,size,false,now).reason
    buy=reference(x,size,true,now).reason
   }
  }catch(e){if(e.name==='TimeoutError')sell=buy='TIMEOUT'}
  console.log('PUBLIC_DEPTH',key,'HTTP='+http,'SOURCE='+source,'MS='+(Date.now()-start),'SELL='+sell,'BUY='+buy,'HINT='+Number(hint),'OFFERS=0')
  if(buy!=='OK'||sell!=='OK')process.exitCode=1
  if(hint||http===429||http===403)break
  if(key==='mainnet')await wait(3000)
 }
}
if(require.main===module)run().catch(()=>{process.exitCode=1})
