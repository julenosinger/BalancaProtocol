'use strict'
const E=require('../../vault/node_modules/ethers'),assert=require('node:assert/strict')
async function check(p,url){
 const rpc=new E.JsonRpcProvider(url,p.chain,{cacheTimeout:-1,batchMaxCount:1})
 const a=require('../../evidence/prommx239/creation-'+p.chain+'.json')
 try{
  assert.equal(Number(await rpc.send('eth_chainId',[])),p.chain)
  const blockTag=await rpc.getBlockNumber()
  const creation=E.concat([a.adapterCreation,a.constructorArgs])
  const code=await rpc.call({from:p.address,data:creation,value:0n,blockTag})
  assert(code.includes(p.address.slice(2).toLowerCase())&&code.includes(p.pool.slice(2).toLowerCase()))
  console.log('TRADER239',p.chain,blockTag,E.keccak256(code),E.dataLength(code))
  const nonce=await rpc.getTransactionCount(p.from,'pending')
  const current=await rpc.getCode(p.address)
  if(current!=='0x'){
   assert.equal(E.keccak256(current),p.runtime)
   assert.equal(await rpc.getCode(p.implementation),code)
   console.log('PRESENT239',p.chain,p.address)
  }else{
   assert.equal(nonce,p.nonce)
   assert.equal(E.keccak256(await rpc.call({from:p.from,data:a.creation,nonce,value:0n,blockTag})),p.runtime)
  }
 }finally{rpc.destroy()}
}
async function probe(url,body){
 try{
  const res=await fetch(url,{signal:AbortSignal.timeout(7500),redirect:'error',...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})})
  const data=res.ok?await res.json():null
  console.log('SOURCE239',url,res.status,body?Number(data?.result):data?.total_blocks||data?.block_number||Object.keys(data||{}).slice(0,5))
 }catch{console.log('SOURCE_UNAVAILABLE',url)}
}
async function main(){
 for(const n of [99801,99901]){
  const p=require('./plan-'+n+'.json')
  await check(p,p.url)
  if(n===99901)await check(p,'https://elysium-rpc.publicnode.com')
 }
}
Promise.all([main(),probe('https://testnet.elysium.kinetiq.xyz/api/v2/stats'),
 probe('https://elysium-testnet-rpc.publicnode.com',{jsonrpc:'2.0',id:1,method:'eth_chainId',params:[]}),
 probe('https://testnet.elysium.kinetiq.xyz/api/eth-rpc',{jsonrpc:'2.0',id:2,method:'eth_chainId',params:[]})])
.catch(e=>{console.error(e.shortMessage||e.message.slice(0,160));process.exitCode=1})
