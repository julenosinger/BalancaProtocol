'use strict'
// Never holds credentials. Construction, eth_call and estimation only.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {plans}=require('../v5/runtime234.cjs')
const {release}=require('../settlement239/deployment.cjs')
const show=(label,row)=>console.log(label,JSON.stringify(row,(_,v)=>typeof v==='bigint'?v.toString():v))
async function read(p,url){
 const rpc=new E.JsonRpcProvider(url,p.chain,{batchMaxCount:1,cacheTimeout:-1})
 try{
  const a=release(p)
  assert.equal(p.chain,99901)
  const from=p.roles.treasury
  assert.equal(Number(await rpc.send('eth_chainId',[])),p.chain)
  const ref=await rpc.getBlock('latest'),block=ref.number
  for(const k of ['amm','mandate','proofs'])assert.equal(E.keccak256(await rpc.getCode(p[k],block)),p.expectedRuntime[k])
  const nonce=await rpc.getTransactionCount(from,block)
  const pending=await rpc.getTransactionCount(from,'pending')
  const address=E.getCreateAddress({from,nonce}),implementation=E.getCreateAddress({from:address,nonce:1})
  const balance=await rpc.getBalance(from,block)
  const fees=await rpc.getFeeData()
  const tx={from,data:a.creation,value:0n,nonce}
  assert.equal(await rpc.getCode(from,block),'0x')
  for(const account of [address,implementation])assert.equal(await rpc.getCode(account,block),'0x')
  const gas=await rpc.estimateGas(tx),gasLimit=(gas*115n+99n)/100n
  const {maxFeePerGas,maxPriorityFeePerGas}=fees
  assert(maxFeePerGas>0n&&maxPriorityFeePerGas>=0n)
  const cap=gasLimit*maxFeePerGas
  const row={chain:p.chain,url,at:block,hash:ref.hash,time:ref.timestamp,from,nonce,pending,balance,address,implementation,
   pool:p.amm,whype:p.tokens[0],usdc:p.tokens[1],expected:p.expectedRuntime,
   creationHash:a.creationHash,gas,gasLimit,maxFeePerGas,maxPriorityFeePerGas,cap,capHype:E.formatEther(cap)}
  show('CREATE239',row)
  assert.equal(nonce,pending)
  assert(balance>=cap)
  const out=await rpc.call({...tx,gasLimit,blockTag:block})
  assert(out.length>1000)
  show('RUNTIME239',{chain:p.chain,address,implementation,runtime:E.keccak256(out),bytes:E.dataLength(out)})
  const trader=await rpc.call({from:address,data:E.concat([a.adapterCreation,a.constructorArgs]),value:0n,blockTag:block})
  assert.equal((await rpc.getBlock(block)).hash,ref.hash)
  return {...row,runtime:E.keccak256(out),implementationHash:E.keccak256(trader)}
 }finally{rpc.destroy()}
}
async function main(){
 const p=plans().mainnet
 const urls=[p.rpc,'https://elysium-rpc.publicnode.com']
 assert.equal(new Set(urls.map(u=>new URL(u).hostname)).size,2)
 const data=JSON.stringify(release(p))
 const [x,y]=await Promise.all(urls.map(url=>read(p,url)))
 for(const k of ['chain','pool','from','nonce','pending','address','implementation','creationHash','runtime','implementationHash'])assert.equal(x[k],y[k],k)
 const larger=(k)=>x[k]>y[k]?x[k]:y[k]
 const gasLimit=larger('gasLimit'),maxFeePerGas=larger('maxFeePerGas'),maxPriorityFeePerGas=larger('maxPriorityFeePerGas')
 const cap=gasLimit*maxFeePerGas
 assert.equal(maxPriorityFeePerGas,0n)
 assert(x.balance>=cap && y.balance>=cap)
 const {chain,from,nonce,address,implementation,creationHash,runtime,implementationHash,pool,expected}=x
 show('PLAN239',{chain,from,nonce,address,implementation,creationHash,runtime,implementationHash,gasLimit,maxFeePerGas,
  maxPriorityFeePerGas,cap,pool,expected,url:y.url,at:y.at})
 // Creation data and ABIs are public build outputs. No signer is used.
 console.log('BUILD239',data.length,E.id(data))
 for(let i=0;i<data.length;i+=3000)console.log('PUBLIC239',i,data.slice(i,i+3000))
}
main().catch(e=>{console.error(e.shortMessage||e.message.slice(0,200));process.exitCode=1})
