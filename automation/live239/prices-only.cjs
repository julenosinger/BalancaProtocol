'use strict'
// Read public inventory and unsigned market data only. No user
// authorization, wallet injection, transaction generation or write RPC.
const E=require('../../vault/node_modules/ethers')
const p=require('./acceptance.json'),c=require('./release.json')
const {strict:assert}=require('node:assert')
const {quote,fundedSize}=require('./execution-price.cjs')
const {makeReader}=require('./market-frame.cjs')
const net=require('./network.cjs'),policy=require('./policy.cjs')
const rpcs=['https://elysium.drpc.org',c.rpc[1]].map(url=>new E.JsonRpcProvider(url,99901,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1}))
const source={fetch:r=>{
 const u=new URL(r.url)
 assert.equal(u.origin,c.source)
 assert(r.method==='GET'&&['/api/v5/live','/api/v5/quorum'].includes(u.pathname))
 return fetch(r)
}}
const reader=makeReader()
const out=(label,v)=>console.log('RESULT '+label,JSON.stringify(v,(_,n)=>typeof n==='bigint'?String(n):n))
async function run(){
 const phase=Date.now()%60000
 if(phase>42000)await new Promise(r=>setTimeout(r,62000-phase))
 const start=Date.now()
 const {frame,tape}=await reader(rpcs,source).catch(async e=>{
  if(e.message!=='STALE_READING')throw e
  await new Promise(r=>setTimeout(r,4400))
  return reader(rpcs,source)
 })
 for(const buy of [true,false]){
 const now=Date.now(),qty=BigInt(p.trade),prediction=quote(frame,buy,qty,now)
 const n=fundedSize(frame,policy.BATCH,policy.FLOOR,now)
 const max=quote(frame,true,n,now).maximum
 assert(n>=policy.FLOOR&&max<=policy.BATCH)
 const book=policy.limit({...tape,frame:undefined},buy,qty,now)
 const guarded=require('./execution-price.cjs').protect(prediction,book,buy)
 assert(guarded.value===prediction.value&&guarded.external===book.value)
 out('PRICE',{height:frame.height,buy,ms:now-start,book:book.value,v5:prediction.value,edge:prediction.edge,fee:prediction.fee,
  min:prediction.minimum,max:prediction.maximum,poolFeeCap:prediction.maxPoolFee,batch:n,batchMax:max})
 }
}
run().catch(e=>{console.log('RESULT STOP',/^[A-Z_]{2,40}$/.test(e.message)?e.message:'CHECK_FAILED');process.exitCode=1}).finally(()=>rpcs.forEach(r=>r.destroy()))
