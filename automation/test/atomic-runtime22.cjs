'use strict'
// Local workerd: validate the built artifact, RPC batch and denial behavior with synthetic headers.
const {Miniflare,Response}=require('miniflare'),path=require('node:path'),assert=require('node:assert/strict')
const {id,toQuantity:q}=require('../../vault/node_modules/ethers')
const scriptPath=path.resolve(process.argv[2]),url='https://preview.invalid/api/atomic?network='
let calls=0,lookups=0,tx
const at=Math.floor(Date.now()/1000)
const mf=new Miniflare({modules:true,modulesRoot:path.dirname(scriptPath),scriptPath,compatibilityDate:'2026-02-01',
 outboundService:async req=>{
  calls++
  assert.equal(new URL(req.url).hostname,'testnet-rpc.elysium.kinetiq.xyz')
  const batch=await req.json()
  assert(batch.filter(x=>x.method==='eth_getBlockByNumber').length<=1)
  const receipt=batch.find(x=>x.method==='eth_getTransactionReceipt')
  if(receipt)tx=receipt.params[0]
  const rows=batch.map(({id:i,method:m,params:[tag]})=>{
   lookups++
   const n=({latest:80,safe:75,finalized:70})[tag]||Number(tag)
   assert(['eth_getTransactionReceipt','eth_chainId','eth_getBlockByNumber'].includes(m))
   return {id:i,jsonrpc:'2.0',result:m==='eth_chainId'?q(99801):m==='eth_getTransactionReceipt'?
    {transactionHash:tx,transactionIndex:'0x0',status:'0x1',blockHash:id('65'),blockNumber:q(65)}:
    {number:q(n),timestamp:q(at),hash:id(String(n)),transactions:[tx]}}
  })
  return Response.json(rows.reverse())
 }})
async function test(){
 const run=async()=>await (await mf.dispatchFetch(url+'testnet')).json()
 const [a,b]=await Promise.all([run(),run()])
 for(const value of [a,b]){
  assert.equal(value.maySign,false)
  assert(value.observation,JSON.stringify(value.attempts))
  assert.equal(value.observation.receipt.state,'FINALIZED')
  assert(!value.historical&&value.observation.receipt.canonical)
 }
 assert((await run()).historical)
 assert.equal((await mf.dispatchFetch(url+'testnet&from=0x1')).status,400)
 assert.equal((await mf.dispatchFetch(url+'mainnet',{method:'POST'})).status,400)
 assert.equal(calls,7);assert.equal(lookups,8)
 console.log('PASS workerd, local fixture, seven paced requests, eight methods, zero writes')
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>mf.dispose())
