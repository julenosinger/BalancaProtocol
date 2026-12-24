'use strict'
const {Interface,keccak256}=require('./readonly-ethers.mjs')
const {pins,check}=require('./config.cjs')
// Verified Elysium deployments only. Group calls to known public, caller-independent getters.
// The transaction simulation, wallet and transaction count never enter this batch.
// Only audited V5 reads can opt into a single explicit trader/token argument.
const address='0xcA11bde05977b3631167028862bE2a173976CA11'
const codeHash='0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891'
const multi=new Interface(['function aggregate((address target,bytes callData)[]) returns (uint256,bytes[])',
 'function getCurrentBlockTimestamp() view returns (uint256)','function getChainId() view returns (uint256)',
 'function getEthBalance(address) view returns (uint256)'])
function grouped(direct,a,h,scope=pins,v5=null){
 const allowed=new Set()
 for(const [target,abi] of [[scope.amm,a],[scope.mandate,h]]){
  abi.forEachFunction(fn=>{
   if(fn.inputs.length===0&&fn.constant)allowed.add(target+fn.selector)
  })
 }
 for(const token of [scope.base,scope.usd])allowed.add(token+'0x313ce567')
 if(v5){
  check(scope.schema==='balanca.atomic/5'&&v5.trader&&scope.tokens.length===2,'WRONG_TARGET')
  const fixed=new Interface(['function nonces(address) view returns(uint256)','function ledger(address) view returns(uint128,uint128,uint128,uint128)',
   'function available(address) view returns(uint128)','function reconcile(address) view returns(uint256,uint256)'])
  allowed.add(scope.amm+fixed.encodeFunctionData('nonces',[v5.trader]))
  for(const t of scope.tokens)for(const k of ['available','ledger','reconcile'])allowed.add(scope.amm+fixed.encodeFunctionData(k,[t]))
  v5.fields.forEachFunction(fn=>{
   if(fn.constant&&fn.inputs.length===0)allowed.add((['maxPosition','maxResidual','dailyLimit'].includes(fn.name)?
    scope.mandate:scope.amm)+fn.selector)
  })
 }
 const groups=new Map()
 async function flush(tag){
  const jobs=groups.get(tag)
  groups.delete(tag)
  try{
   check(jobs.length>0&&jobs.length<=64,'BATCH_SIZE')
   const entries=jobs.map(j=>j.entry)
   for(const field of ['getCurrentBlockTimestamp','getChainId'])entries.push([address,multi.encodeFunctionData(field)])
   const data=multi.encodeFunctionData('aggregate',[entries])
   const [header,code,raw]=await Promise.all([direct('eth_getBlockByNumber',[tag,false]),direct('eth_getCode',[address,tag]),direct('eth_call',[{to:address,data},tag])])
   check(keccak256(code)===codeHash,'BYTECODE_MISMATCH')
   const [number,results]=multi.decodeFunctionResult('aggregate',raw)
   // NUMBER in Elysium's EVM is not the JSON-RPC block height. Anchor by RPC
   // tag, canonical header, EVM chain ID and timestamp, never by substituting NUMBER.
   check(header?.number===tag&&number>0n&&results.length===entries.length&&
    multi.decodeFunctionResult('getCurrentBlockTimestamp',results.at(-2))[0]===BigInt(header.timestamp)&&
    multi.decodeFunctionResult('getChainId',results.at(-1))[0]===BigInt(scope.chain)&&
    multi.encodeFunctionResult('aggregate',[number,results])===raw.toLowerCase(),'BAD_BATCH')
   const values=jobs.map((job,i)=>job.balance?'0x'+multi.decodeFunctionResult('getEthBalance',results[i])[0].toString(16):results[i])
   jobs.forEach((job,i)=>job.resolve(values[i]))
  }catch(error){for(const job of jobs)job.reject(error)}
 }
 return (method,params=[])=>{
  const [arg,tag]=params
  const balance=method==='eth_getBalance'&&['witness','reconciler','reporter','verifier','operator'].some(k=>scope[k]===arg)
  const getter=method==='eth_call'&&arg&&Object.keys(arg).length===2&&allowed.has(arg.to+arg.data)
  if(!(balance||getter)||params.length!==2||!/^0x[0-9a-f]+$/i.test(tag))return direct(method,params)
  return new Promise((resolve,reject)=>{
   if(!groups.has(tag)){groups.set(tag,[]);queueMicrotask(()=>flush(tag))}
   const entry=balance?[address,multi.encodeFunctionData('getEthBalance',[arg])]:[arg.to,arg.data]
   groups.get(tag).push({entry,resolve,reject,balance})
  })
 }
}
module.exports={grouped,address,codeHash}
