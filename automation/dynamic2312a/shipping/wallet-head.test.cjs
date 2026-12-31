'use strict'
const test=require('node:test'),a=require('node:assert/strict'),{warm,take}=require('./wallet-head.cjs')
function model(){
 const c={key:'mainnet',chain:99901,family:'Elysium',rpcURL:'test'}
 let n=0
 const r={groupWallet:true,get:()=>c,rpc:(cfg,s,u,lane)=>{
  a.equal(cfg,c);a.equal(lane,'wallet-backup')
  return 'public'
 },block:async(k,origin)=>({chain:k.chain,time:Date.now(),n:++n,origin})}
 return {c,r,read:(lane='wallet-backup')=>take(r,c,'fresh',lane,new AbortController().signal)}
}
test('anonymous checkpoint is consumed once only on the same primary',async()=>{
 const {r,c,read}=model()
 a.equal(warm(r,{...c}),undefined)
 await warm(r,c)
 a.equal(warm(r,c),undefined)
 a.equal((await read('wallet')).origin,'fresh')
 a.equal((await read()).origin,'public')
 a.equal((await read()).origin,'fresh')
})
test('do not warm across URL changes, stale blocks, aborts or wrong chains',async()=>{
 for(const mode of ['changed','stale','cancel','identity']){
  const {r,c,read}=model()
  if(mode==='identity'||mode==='stale')r.block=async(k,o)=>({
   chain:mode==='identity'?99801:99901,time:0,origin:o})
  await warm(r,c)
  if(mode==='changed')c.rpcURL='new'
  if(mode==='cancel')await a.rejects(take(r,c,null,'wallet-backup',AbortSignal.abort()),/abort/i)
  else if(mode==='identity')await a.rejects(read(),/Wrong RPC/)
  else a.equal((await read()).origin,'fresh')
 }
})

test('no cross-chain or provider reuse',()=>{
 const {sources}=require('./wallet-head.cjs')
 a.deepEqual(sources({chain:99801}),['wallet'])
 a.deepEqual(sources({chain:99901}),['wallet-backup','wallet'])
})
