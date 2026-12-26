// Discover the single authorized deployment without requiring wallet access.
// Read-only. Never infer completion from the presence of code at an address.
import {JsonRpcProvider,keccak256,toQuantity} from '../../vault/node_modules/ethers/lib.esm/index.js'
import {inspect} from './read.mjs'
import {check,p,same,verifyTx} from './envelope.mjs'
const clients=['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz']
 .map(url=>new JsonRpcProvider(url,p.chain,{batchMaxCount:1,cacheTimeout:-1}))
try{
 const heads=await Promise.all(clients.map(async rpc=>{
  check(Number(await rpc.send('eth_chainId',[]))===p.chain,'CHAIN')
  return rpc.getBlockNumber()
 }))
 const height=Math.min(...heads)
 const reads=await Promise.all(clients.map(async rpc=>{
  const block=await rpc.getBlock(height)
  const router=await rpc.getCode(p.address,height)
  const impl=await rpc.getCode(p.implementation,height)
  const nonce=await rpc.getTransactionCount(p.from,height)
  const pending=await rpc.getTransactionCount(p.from,'pending')
  const pool=keccak256(await rpc.getCode(p.pool,height))
  check(block?.hash&&pool===p.expected.amm&&block.hash===(await rpc.getBlock(height)).hash,'STATE')
  return {height,hash:block.hash,nonce,pending,pool,router:router==='0x'?null:keccak256(router),implementation:impl==='0x'?null:keccak256(impl)}
 }))
 console.log('READ_ONLY239',JSON.stringify(reads))
 const [a,b]=reads
 check(JSON.stringify(a)===JSON.stringify(b),'DISAGREEMENT')
 if(a.router===null){
  check(a.implementation===null&&a.nonce===20,'UNEXPECTED_NONCE')
  console.log(a.pending===20?'NOT_INCLUDED239':'PENDING_NONCE239')
 }else{
  check(a.router===p.runtime&&a.implementation===p.implementationHash&&a.nonce>p.nonce,'CODE')
  const rpc=clients[0]
  let lo=p.at,hi=height
  while(lo<hi){
   const mid=Math.floor((lo+hi)/2)
   const n=await rpc.getTransactionCount(p.from,mid)
   if(n>p.nonce)hi=mid
   else lo=mid+1
  }
  const block=await rpc.send('eth_getBlockByNumber',[toQuantity(lo),true])
  const tx=block.transactions.find(t=>same(t.from,p.from)&&Number(t.nonce)===p.nonce)
  check(tx,'NOT_FOUND')
  verifyTx(tx,tx.hash)
  const receipt=await inspect(tx.hash)
  check(receipt.height===lo&&receipt.block===block.hash,'RECEIPT')
  console.log('CREATION_RECEIPT239',tx.hash,JSON.stringify(receipt))
 }
}finally{clients.forEach(c=>c.destroy())}
