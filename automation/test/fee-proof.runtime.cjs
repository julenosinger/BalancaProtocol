'use strict'
// Node's fetch accepts redirect:'error'. The actual Worker must also reach
// the fixed explorer origin. This test runs the built module under workerd.
const {Miniflare}=require('miniflare')
const fs=require('node:fs'),assert=require('node:assert/strict')
async function run(){
 const outbound=[]
 const mf=new Miniflare({modules:true,script:fs.readFileSync(process.argv[2],'utf8'),
  compatibilityDate:'2026-02-01',outboundService:async req=>{
   const u=new URL(req.url),h=u.searchParams.get('txhash')
   outbound.push(u.host)
   assert.equal(u.protocol,'https:')
   assert.equal(req.method,'GET')
   assert.equal(u.searchParams.get('action'),'eth_getTransactionReceipt')
   if(h==='0x'+'b'.repeat(64))return Response.redirect('https://other.invalid/forbidden')
   const result={transactionHash:h,transactionIndex:'0x2',blockNumber:'0x123',blockHash:'0x'+'c'.repeat(64),
    status:'0x1',effectiveGasPrice:'0x1dceeba1',gasUsed:'0x1cdbf',extra:'not for the browser'}
   if(h==='0x'+'d'.repeat(64))result.transactionHash='0x'+'f'.repeat(64)
   return Response.json({result})
  }})
 try{
  const hosts=[]
  for(const network of ['mainnet','testnet']){
   const fetchRow=letter=>mf.dispatchFetch('https://preview.invalid/api/v5/fee-receipt?network='+network+'&hash=0x'+letter.repeat(64))
   const [a,b]=await Promise.all([fetchRow('a'),fetchRow('a')])
   assert.equal(a.status,200);assert.equal(b.status,200)
   const data=await a.json()
   assert.equal(BigInt(data.effectiveGasPrice),500100001n)
   assert.equal(data.extra,undefined)
   assert.deepEqual(await b.json(),data)
   const redirect=await fetchRow('b')
   assert.equal(redirect.status,503)
   assert.equal((await fetchRow('d')).status,409)
   hosts.push(...Array(3).fill(network==='mainnet'?'elysium.kinetiq.xyz':'testnet.elysium.kinetiq.xyz'))
  }
  assert.deepEqual(outbound,hosts)
  console.log('PASS workerd: both networks, deduplication, redirect refusal and mismatched receipt rejection')
 }finally{await mf.dispose()}
}
run().catch(e=>{console.error(e.message.slice(0,400));process.exitCode=1})
