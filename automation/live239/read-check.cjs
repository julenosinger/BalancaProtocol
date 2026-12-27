'use strict'
// One read per operation on the advertised public endpoints. No wallet,
// queue, private RPC/service binding, grants, signing capability or broadcast.
const net=require('./network.cjs'),fee=require('./policy.cjs')
const c=require('./release.json'),p=require('./acceptance.json')
const {predict}=require('../../vault/intent239.cjs')
const {strict:assert}=require('node:assert')
const {failure}=require('../v5/failure235.cjs')
const tied='0x3d92c690eabcdfdad8f1eeb2f8df56aadf982a0b27d0cae757058b9ba597a0b0'
const source={async fetch(req){
 const u=new URL(req.url)
 assert.equal(u.origin,c.source)
 assert((req.method==='GET'&&['/api/v5/live','/api/v5/quorum'].includes(u.pathname))||
  (req.method==='POST'&&u.pathname==='/api/v5/quote'))
 return fetch(req)
}}
async function check(buy){
 const phase=Date.now()%60000
 if(phase>44000)await new Promise(r=>setTimeout(r,61500-phase))
 const trader=predict(c.router,c.implementation,p.addresses[1+Number(buy)])
 const start=Date.now()
 const tape=await net.book(source)
 assert.equal(tape.context.index,159);assert.equal(tape.context.szDecimals,2)
 const q=fee.limit(tape,buy,BigInt(p.trade),Date.now())
 const read=Date.now()
 const v=await net.proof(source,{chain:99901,planHash:c.planHash,trader,buy,size:p.trade})
 const elapsed=Date.now()-read
 if(v.error){console.log('RESULT CHECK',JSON.stringify({buy,read:read-start,ms:elapsed,...failure(v)}));return false}
 const result=v.chain===99901&&v.planHash===c.planHash&&v.publicGrant===tied&&v.method==='swapAtomic'&&
  v.order?.trader===trader&&v.order.buy===buy&&String(v.order.size)===p.trade&&v.signatures?.length===4&&
  new Set(v.signatures).size===4&&v.expires>Date.now()&&BigInt(v.order.nonce)===0n&&
  BigInt(v.order.minOut)>=q.minimum&&BigInt(v.order.maxIn)<=q.maximum&&
  Number(v.pair.sourceChain)===999&&Number(v.pair.asset)===159
 console.log('RESULT CHECK',JSON.stringify({buy,read:read-start,ms:elapsed,ok:result}))
 return result
}
async function main(){if(!(await check(false))||!(await check(true)))process.exitCode=1}
main().catch(e=>{console.log('RESULT STOP',/^[A-Z_]{2,40}$/.test(e.message)?e.message:'PUBLIC_READ');process.exitCode=1})
