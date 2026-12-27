'use strict'
// Live read path only. No injected provider, account permissions or signatures.
const registry=require('../../multi/registry.js')
const {refresh}=require('../../vault/swap-wallet.cjs')
const {summary}=require('../../vault/latency239.cjs')
const {book}=require('./network.cjs')
const {limit}=require('./policy.cjs')
const p=require('./acceptance.json')
const c=registry.get('mainnet')
const rows=[],errors=[]
async function run(){
 for(let i=0;i<12;i++){
  const start=performance.now(),buy=Boolean(i%2)
  const holder=p.addresses[buy?2:1]
  const read=refresh(registry,c,holder,AbortSignal.timeout(7500)).then(r=>{
   if(r.chain!==99901||r.owner!==holder)throw Error('wallet')
   return {balances:Math.ceil(performance.now()-start),block:r.block.height}
  })
  const quote=book({fetch}).then(t=>{
   const input=performance.now()
   const q=limit(t,buy,BigInt(p.trade),Date.now())
   if(q.minimum<=0n)throw Error('depth')
   return {indicative:Math.ceil(performance.now()-input),cold:Math.ceil(performance.now()-start)}
  })
  const [a,b]=await Promise.allSettled([read,quote])
  for(const s of [a,b])if(s.status==='rejected')errors.push(s.reason?.message?.slice(0,90))
  rows.push({...a.value,...b.value})
  await new Promise(r=>setTimeout(r,1300))
 }
 const {balances,indicative}=summary(rows)
 const cold=summary(rows.map(r=>({indicative:r.cold}))).indicative
 console.log('RESULT PUBLIC_READS',JSON.stringify({balances,indicative,cold,errors}))
 if(!balances.n||!indicative.n)process.exitCode=1
}
run().catch(e=>{console.error(e.message.slice(0,130));process.exitCode=1})
