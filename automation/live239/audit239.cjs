'use strict'
// Public chain reads only. Do not submit orders, request signatures or change allowances.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const net=require('./network.cjs'), c=require('./release.json'), p=require('./acceptance.json')
const rpcs=['https://elysium.drpc.org',c.rpc[1]].map(url=>new E.JsonRpcProvider(url,99901,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1}))
const txs=["0xf842a8a075bcf82e4bc68c0f47ee015097c501efc0c42141fa0e5c24c739f81d","0xc07bc4d69dcd96d38e7da65bec8a64eafc64f2f2ad18a025e28fca3f64871ed6","0x40bb2599b12d3f4cc39c390a2c3479d5c99c142d852aa00ed7c1e97e370abb0a","0x4c3f51fb73537e6713e56aa7b1ee995524e5de19e6d3fb15f527172963a6c1ec"]
const emit=(k,data)=>console.log('AUDIT',k,JSON.stringify(data,(_,n)=>typeof n==='bigint'?String(n):n))
async function run(){
 const b=await net.head(rpcs)
 const fs=await Promise.all(rpcs.map(r=>r.getBlock('finalized')))
 const final=await net.paired(rpcs,async r=>{
  const f=await r.getBlock(Math.min(...fs.map(x=>x.number)))
  return {number:f.number,hash:f.hash,time:f.timestamp}
 })
 emit('headers',{b,final})
 const priorExpiry=1798380372
 emit('expiry',{chain:99901,priorExpiry,expiredAtHead:b.time>priorExpiry,expiredAtFinal:final.time>priorExpiry,
    finalHeight:final.number,finalTime:final.time,lag:b.time-final.time})
 assert(final.time>1798339001&&final.number<=b.number)
 emit('pinned',await net.pinCode(rpcs,b))
 for(const [j,a] of p.addresses.entries()){
  const t=performance.now()
  const state=await net.balances(rpcs,a,b)
  emit('current',{a,...state,ms:Math.round(performance.now()-t)})
  assert.equal(state.nonce,[0,2,1][j])
  assert.equal(state.pending,state.nonce)
  assert.equal(state.auth,0n)
  if(!j)assert(state.gas>=720000000000000n)
  else for(const amount of state.amounts[j-1])assert(amount>=BigInt(j===1?p.wrap:p.buyMax))
 }
 emit('funding',await net.confirmFunding(rpcs,txs))
 for(const {number,hash} of [b,final])assert.equal(await net.paired(rpcs,async r=>(await r.getBlock(number)).hash),hash)
 emit('checked',{height:b.number,chain:99901,finalized:final.number})
}
run().catch(e=>{emit('stopped',/^[A-Z_]{2,48}$/.test(e.message)?e.message:e.code||'CHECK_FAILED');process.exitCode=1}).finally(()=>rpcs.forEach(r=>r.destroy()))
