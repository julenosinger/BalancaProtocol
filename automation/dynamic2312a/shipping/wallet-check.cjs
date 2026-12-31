'use strict'
// Public, read-only checkpoint of the original release address. No wallet,
// secrets, transaction submission, signatures, or extra RPC sources.
const a=require('node:assert/strict')
const registry=require('../../../multi/registry.js')
const {plans}=require('../../v5/runtime234.cjs')
const {refresh}=require('../../../vault/swap-wallet.cjs')
const lanes={...registry,groupWallet:true}
const watch=globalThis.fetch
async function go(key,prepare=false){
 const c=registry.get(key),owner=plans()[key].roles.treasury
 const costs=[],batch=[],seen=new Set()
 globalThis.fetch=async(url,o)=>{
  a.ok(url===c.rpcURL||key==='mainnet'&&url==='https://elysium-rpc.publicnode.com')
  const rows=[].concat(JSON.parse(o.body))
  a.ok(rows.length<=5&&rows.every(q=>['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call','eth_getBalance'].includes(q.method)))
  batch.push(rows.length)
  for(const row of rows)seen.add(row.method)
  const start=performance.now()
  try{return await watch(url,o)}
  finally{costs.push((url===c.rpcURL?'K':'P')+Math.ceil(performance.now()-start))}
 }
 const start=performance.now()
 let begin=start
 try{
  if(prepare){
   // Time to header and time after readiness are both visible in CI.
   await require('../../../vault/wallet-head.cjs').warm(lanes,c)
   begin=performance.now()
  }
  const data=await refresh(lanes,c,owner,AbortSignal.timeout(7400))
  a.ok(data.chain===c.chain&&data.owner.toLowerCase()===owner.toLowerCase()&&data.block.chain===c.chain&&
    [data.native,data.base.balance,data.quote.balance,data.base.allowance,data.quote.allowance].every(x=>typeof x==='bigint'&&x>=0n))
  a.equal(seen.size,5)
  console.log('BALANCES_2312A',key,prepare?'PREPARED':'COLD','TOTAL_MS='+Math.ceil(performance.now()-start),'MS='+Math.ceil(performance.now()-begin),'POST_SIZES='+batch.join(','),'PROVIDER_MS='+costs.join(','),'ANCHORED=1')
 }catch{
  console.log('BALANCES_2312A',key,prepare?'PREPARED':'COLD','TOTAL_MS='+Math.ceil(performance.now()-start),'MS='+Math.ceil(performance.now()-begin),'POST_SIZES='+batch.join(','),'PROVIDER_MS='+costs.join(','),'ANCHORED=0')
  process.exitCode=1
 }finally{globalThis.fetch=watch}
}
globalThis.PROMMX_LIVE239=true
;(async()=>{for(const k of ['mainnet','testnet'])await go(k)
 await new Promise(done=>setTimeout(done,3000))
 for(const k of ['mainnet','testnet'])await go(k,true)
})()
