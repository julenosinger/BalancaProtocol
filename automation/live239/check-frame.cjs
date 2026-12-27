'use strict'
// Measure pricing against newly produced V5 evidence only. No user
// authorization, wallet injection, transaction generation or write RPC.
const E=require('../../vault/node_modules/ethers')
const p=require('./acceptance.json'),c=require('./release.json')
const {strict:assert}=require('node:assert')
const {predict}=require('../../vault/intent239.cjs')
const {quote,fundedSize}=require('./execution-price.cjs')
const {makeReader}=require('./market-frame.cjs')
const net=require('./network.cjs'),policy=require('./policy.cjs')
const {price}=require('../v5/economics232.cjs')
const rpcs=['https://elysium.drpc.org',c.rpc[1]].map(url=>new E.JsonRpcProvider(url,99901,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1}))
const source={fetch:r=>{
 const u=new URL(r.url)
 assert.equal(u.origin,c.source)
 assert((r.method==='GET'&&['/api/v5/live','/api/v5/quorum'].includes(u.pathname))||
  (r.method==='POST'&&u.pathname==='/api/v5/quote'))
 return fetch(r)
}}
const reader=makeReader()
const out=(label,v)=>console.log('RESULT '+label,JSON.stringify(v,(_,n)=>typeof n==='bigint'?String(n):n))
async function run(buy){
 const phase=Date.now()%60000
 if(phase>42000)await new Promise(r=>setTimeout(r,62000-phase))
 const start=Date.now(),{frame,tape}=await reader(rpcs,source)
 const now=Date.now(),qty=BigInt(p.trade),prediction=quote(frame,buy,qty,now)
 const n=fundedSize(frame,policy.BATCH,policy.FLOOR,now)
 const max=quote(frame,true,n,now).maximum
 assert(n>=policy.FLOOR&&max<=policy.BATCH)
 const book=policy.limit({...tape,frame:undefined},buy,qty,now)
 out('PRICE',{height:frame.height,buy,ms:now-start,book:book.value,v5:prediction.value,edge:prediction.edge,fee:prediction.fee,
  min:prediction.minimum,max:prediction.maximum,poolFeeCap:prediction.maxPoolFee,batch:n,batchMax:max})
 const trader=predict(c.router,c.implementation,p.addresses[1+Number(buy)])
 const x=await net.proof(source,{chain:99901,planHash:c.planHash,trader,buy,size:p.trade})
 assert(!x.error&&x.chain===99901&&x.planHash===c.planHash&&x.order.trader===trader&&x.order.buy===buy&&
  x.publicGrant==='0x3d92c690eabcdfdad8f1eeb2f8df56aadf982a0b27d0cae757058b9ba597a0b0'&&
  Number(x.pair.sourceChain)===999&&Number(x.pair.asset)===159&&String(x.order.size)===p.trade&&
  x.signatures?.length===4&&new Set(x.signatures).size===4&&x.expires>Date.now(),'NO_VALID_QUORUM_RESPONSE')
 const exact=price(frame.state,buy,qty,x.prices.feed)
 assert(exact.input===BigInt(x.order.maxIn)&&exact.output===BigInt(x.order.minOut),'V5_FORMULA')
 const acceptable=v=>exact.output>=v.minimum&&exact.input<=v.maximum&&exact.fee<=v.maxPoolFee
 out('COMPARISON',{buy,ms:Date.now()-now,input:exact.input,output:exact.output,poolFee:exact.fee,
  insideBook:acceptable(book),insideV5:acceptable(prediction)})
 assert(acceptable(prediction),'V5_BOUND')
}
async function main(){
 for(const buy of [true,false]){
  try{await run(buy)}catch(e){console.log('RESULT STOP',buy,/^[A-Z_]{2,40}$/.test(e.message)?e.message:'CHECK_FAILED',e.code||'',e.stack?.split('\n').filter(l=>/live239\//.test(l)).slice(0,2));process.exitCode=1}
  if(buy)await new Promise(r=>setTimeout(r,6500))
 }
}
main().finally(()=>rpcs.forEach(r=>r.destroy()))
