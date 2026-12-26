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
  const a=release(p),pinned=require('../../evidence/prommx239/creation-'+p.chain+'.json')
  for(const key of ['creation','creationHash','constructorArgs','adapterCreation','initHash'])assert.equal(a[key],pinned[key],key)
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
   pool:p.amm,whype:p.tokens.whype,usdc:p.tokens.usdc,expected:p.expectedRuntime,
   creationHash:a.creationHash,gas,gasLimit,maxFeePerGas,maxPriorityFeePerGas,cap,capHype:E.formatEther(cap)}
  show('CREATE239',row)
  assert.equal(nonce,pending)
  assert(balance>=cap)
  const out=await rpc.call({...tx,gasLimit,blockTag:block})
  assert(out.length>1000)
  show('RUNTIME239',{chain:p.chain,address,implementation,runtime:E.keccak256(out),bytes:E.dataLength(out)})
  return row
 }finally{rpc.destroy()}
}
async function main(){
 for(const p of Object.values(plans())){
  const reads=[]
  for(const url of [p.rpc,...(p.chain===99901?['https://elysium-rpc.publicnode.com']:[])]){
   try{reads.push(await read(p,url))}catch(e){console.error('BLOCKED',p.chain,url,e.shortMessage||e.message.slice(0,110));process.exitCode=1}
  }
  for(const r of reads)assert.equal(r.address,reads[0].address)
 }
}
main().catch(e=>{console.error(e.shortMessage||e.message.slice(0,200));process.exitCode=1})
