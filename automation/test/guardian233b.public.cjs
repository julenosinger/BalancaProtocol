'use strict'
// Fixed read-only independent check. No roles, account access, credentials,
// configurable destinations or signing methods. Not part of offline unit tests.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {mainnet:p}=require('../evidence/phase233a.json')
const x=p.receipts[2],hash=x.hash,b=E.toQuantity(x.block)
const api='https://elysium.kinetiq.xyz/api?module=proxy&action='
async function read(method,params){
 const original=method==='eth_getTransactionReceipt'||method==='eth_getTransactionByHash'
 assert(original||['eth_getBlockByNumber','eth_getBalance','eth_chainId'].includes(method))
 const url=original&&params===null?api+method+'&txhash='+hash:p.checks[0]
 const options={redirect:'error',signal:AbortSignal.timeout(15000)}
 if(params)Object.assign(options,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({method,params,id:1,jsonrpc:'2.0'})})
 const res=await fetch(url,options)
 assert(res.ok,method+' HTTP '+res.status)
 const body=await res.json()
 assert(body.result&&!body.error,method+' no result')
 return body.result
}
async function verify(){
 const [walletFree,explorer,tx,block,finalized,chain]=await Promise.all([
  read('eth_getTransactionReceipt',[hash]),read('eth_getTransactionReceipt',null),
  read('eth_getTransactionByHash',[hash]),read('eth_getBlockByNumber',[b,false]),
  read('eth_getBlockByNumber',['finalized',false]),read('eth_chainId',[])])
 assert.equal(+chain,99901)
 assert.equal(block.hash,x.blockHash)
 assert.equal(+block.number,x.block)
 assert(+finalized.number>=x.block)
 const recheck=await read('eth_getBlockByNumber',[finalized.number,false])
 assert.equal(recheck.hash,finalized.hash)
 assert.equal(block.transactions[+walletFree.transactionIndex],hash)
 assert.equal(tx.hash,hash);assert.equal(tx.blockHash,x.blockHash);assert.equal(+tx.chainId,99901)
 assert.equal(E.keccak256(tx.input),x.inputHash)
 const signed=E.Transaction.from({type:2,chainId:99901,nonce:2,to:p.runtime[0].address,
  gasLimit:tx.gas,maxFeePerGas:tx.maxFeePerGas,maxPriorityFeePerGas:tx.maxPriorityFeePerGas,
  value:0,data:tx.input,accessList:tx.accessList,signature:{r:tx.r,s:tx.s,v:+tx.v}})
 assert.equal(signed.hash,hash);assert.equal(signed.from,p.treasury)
 const price=BigInt(block.baseFeePerGas)+signed.maxPriorityFeePerGas
 const expected=price>signed.maxFeePerGas?signed.maxFeePerGas:price
 const row=(name,r)=>{
  assert.equal(r.transactionHash,hash);assert.equal(r.blockHash,x.blockHash)
  assert.equal(+r.status,1);assert.equal(+r.gasUsed,x.gasUsed)
  assert.equal(+r.transactionIndex,+walletFree.transactionIndex)
  console.log(name,'effectiveGasPrice',BigInt(r.effectiveGasPrice).toString(),'gasUsed',+r.gasUsed)
  assert.equal(BigInt(r.effectiveGasPrice),expected)
  assert.equal(BigInt(r.gasUsed)*expected,BigInt(x.feeWei))
 }
 console.log('setGuardians',hash,'block',+block.number,'finalized',+finalized.number,'base',+block.baseFeePerGas,
  'priority',+tx.maxPriorityFeePerGas,'cap',+tx.maxFeePerGas,'tx.gasPrice',+tx.gasPrice)
 row('public',walletFree)
 row('explorer',explorer)
 const batch=await fetch(p.checks[0],{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
  headers:{'Content-Type':'application/json'},body:JSON.stringify(['eth_getTransactionReceipt','eth_getTransactionByHash'].map(
   (method,id)=>({method,jsonrpc:'2.0',id,params:[hash]})))})
 assert(batch.ok)
 const selected=await batch.json()
 row('public batch',selected.find(r=>r.id===0).result)
 assert.equal(selected.find(r=>r.id===1).result.hash,hash)
 try{
  const [pre,post]=await Promise.all([x.block-1,x.block].map(n=>read('eth_getBalance',[p.treasury,E.toQuantity(n)])))
  const delta=BigInt(pre)-BigInt(post)
  console.log('Treasury historical debit in wei',delta.toString(),'equals fee',delta===BigInt(x.feeWei))
 }catch{console.log('Historical balance unavailable')}
 return {tx,receipt:walletFree,explorer,block}
}
if(require.main===module)verify().catch(e=>{console.error(e.name,e.message.slice(0,130));process.exitCode=1})
module.exports={verify}
