'use strict'
// Offline artifact assembly and read-only estimation. No credentials or broadcast.
const fs=require('node:fs')
const E=require('../../vault/node_modules/ethers')
const {plans}=require('../v5/runtime234.cjs')
const assert=require('node:assert/strict')
const a=require('../v5/out/IntentSettlement239.sol/IntentSettlement239.json')
const b=require('../v5/out/IntentSettlement239.sol/Trader239.json')
const stringify=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v,2)
function release(p){
 const args=new E.Interface(a.abi).encodeDeploy([p.amm])
 const data=E.concat([a.bytecode.object,args])
 return {chain:p.chain,planHash:p.planHash,market:p.amm,tokens:p.tokens,mandate:p.mandate,proofs:p.proofs,
  constructorArgs:args,initHash:E.keccak256(a.bytecode.object),creationHash:E.keccak256(data),
  creation:data,abi:a.abi,adapterAbi:b.abi,adapterCreation:b.bytecode.object}
}
async function main(){
 for(const p of Object.values(plans())){
  const artifact=release(p)
  const rpc=new E.JsonRpcProvider(p.rpc,p.chain,{batchMaxCount:1})
  try{
   assert.equal(Number(await rpc.send('eth_chainId',[])),p.chain)
   const ref=await rpc.getBlock('latest')
   for(const k of ['amm','mandate','proofs'])assert.equal(E.keccak256(await rpc.getCode(p[k],ref.number)),p.expectedRuntime[k])
   const fees=await rpc.getFeeData()
   assert(fees.maxFeePerGas>0n)
   const gas=await rpc.estimateGas({data:artifact.creation,value:0n})
   const gasLimit=(gas*115n+99n)/100n
   const cap=fees.maxFeePerGas*gasLimit
   artifact.estimate={at:ref.number,hash:ref.hash,gas,gasLimit,maxFeePerGas:fees.maxFeePerGas,
    maxPriorityFeePerGas:fees.maxPriorityFeePerGas,cap,capHype:E.formatEther(cap)}
   console.log('ESTIMATE239',JSON.stringify({chain:p.chain,...JSON.parse(stringify(artifact.estimate)),creationHash:artifact.creationHash}))
  }catch(e){console.log('ESTIMATE_UNAVAILABLE',p.chain,e.shortMessage||e.message.slice(0,125))}
  finally{rpc.destroy()}
  const text=stringify(artifact)+'\n'
  fs.writeFileSync('creation-'+p.chain+'.json',text)
  const encoded=Buffer.from(text).toString('base64')
  for(let i=0;i<encoded.length;i+=3600)console.log('DEPLOY239',p.chain,i,encoded.slice(i,i+3600))
 }
}
module.exports={release}
if(require.main===module)main().catch(e=>{console.error(e.shortMessage||e.message.slice(0,110));process.exitCode=1})
