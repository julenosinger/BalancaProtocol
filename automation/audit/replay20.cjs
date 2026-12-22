'use strict'
// Reproduce both base-size directions against the same canonical public block.
// Raw RPC is intentional here. We need the revert bytes even on error code 3.
const assert=require('node:assert/strict')
const {postRotation:p}=require('../config.cjs')
const {a}=require('../chain.cjs')
const {get}=require('../../multi/registry.js')
const {post}=require('../../balances/common.js')
const {explain}=require('../../market/revert.cjs')
async function replay(tag='latest'){
 const net=get('testnet'),signal=AbortSignal.timeout(60000)
 assert.match(tag,/^(?:latest|0x[1-9a-f][a-f0-9]*)$/)
 let id=0
 async function read(method,params){
  const q={id:++id,jsonrpc:'2.0',method,params}
  const r=await post(net.rpcURL,q,signal)
  assert.equal(r.id,q.id)
  assert.equal(r.jsonrpc,q.jsonrpc)
  return r
 }
 const getBlock=async height=>(await read('eth_getBlockByNumber',[height,false])).result
 const h=await getBlock(tag),chain=Number((await read('eth_chainId',[])).result)
 assert.equal(chain,p.chain)
 if(tag!=='latest')assert.equal(h.number,tag)
 const out={chain,block:Number(h.number),hash:h.hash,utc:new Date(Number(h.timestamp)*1000),quotes:[],state:{},writes:0}
 for(const buy of [false,true]){
  const tx={to:p.amm,data:a.encodeFunctionData('quote',[buy,500000000000000n])}
  const r=await read('eth_call',[tx,h.number])
  const result=r.error?explain(r.error):a.decodeFunctionResult('quote',r.result)[0].toObject()
  out.quotes.push({buy,tx,result,raw:r.error?.data??r.result})
 }
 for(const k of ['paused','revision','market','referencePrice','referenceTime','consumed']){
  const r=await read('eth_call',[{to:p.amm,data:a.encodeFunctionData(k)},h.number])
  assert.ok(r.result,'Block state unavailable')
  out.state[k]=a.decodeFunctionResult(k,r.result).toArray(true)
 }
 assert.equal((await getBlock(h.number)).hash,h.hash)
 const final=await getBlock('finalized')
 out.finalized=Number(final.number)>=out.block
 return out
}
if(require.main===module){
 const tag=process.argv[2]||'37557788'
 replay(tag==='latest'?tag:'0x'+BigInt(tag).toString(16)).then(v=>console.log(JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x)))
  .catch(e=>{console.error(e.name,'Public RPC failed to verify the requested block.');process.exitCode=1})
}
module.exports={replay}
