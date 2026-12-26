'use strict'
// Read-only boundary capture from the configured source. No synthetic market rows.
const assert=require('node:assert/strict')
const {setTimeout:sleep}=require('node:timers/promises')
const {plans}=require('../v5/runtime234.cjs')
const {candles}=require('../live.cjs')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const show=(what,v)=>console.log(what,JSON.stringify(v))
async function probe(network,at){
 const now=Date.now(),end=Math.floor(now/60000)*60000
 const stats={network,offset:now-end,at:now,requested:at}
 try{
  const row=await candles(network,async(url,opts)=>{
   const r=await fetch(url,opts)
   stats.code=r.status
   const body=await r.clone().json().catch(()=>null)
   if(Array.isArray(body)){
    stats.count=body.length
    stats.starts=body.map(c=>c.t-end)
    stats.close=body.every(c=>c.T===c.t+59999)
   }
   return r
  },now)
  stats.valid=row.end===end&&row.count===6&&Date.now()-end<60000
 }catch(e){stats.error=e.message.slice(0,65)}
 stats.ms=Date.now()-now
 show('boundary',stats)
}
async function main(){
 const pp=plans()
 for(const [network,p] of Object.entries(pp)){
  const r=await fetch(origin+'/api/v5/quorum?network='+network,{signal:AbortSignal.timeout(15000)})
  const q=await r.json()
  show('roles',{network,chain:p.chain,amm:p.amm,planHash:p.planHash,tokens:p.tokens,mandate:p.mandate,expected:['witness','reconciler','reporter','verifier'].map(k=>[k,p.roles[k]]),code:r.status,mode:q.mode,members:q.members,ready:q.ready})
 }
 const boundary=Math.ceil((Date.now()+2300)/60000)*60000
 await Promise.all([-1400,50,1200,3200,6000,10000].map(async ms=>{
  await sleep(Math.max(0,boundary+ms-Date.now()))
  await Promise.all(['mainnet','testnet'].map(k=>probe(k,ms)))
 }))
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
