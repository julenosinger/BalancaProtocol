'use strict'
// Chain context only. No HyperCore price, balance or execution inference.
const C=require('../chain.cjs')
const {context,head}=require('../fleet.cjs')
const {check,reason}=require('../config.cjs')
const {id}=require('../../vault/node_modules/ethers')
async function observe(env){
 const {c}=context(env)
 check(c.family==='Elysium','INVALID_ENVIRONMENT')
 const {call}=C.clients(AbortSignal.timeout(30000),undefined,env)
 const b=await head(call,c)
 const values=await Promise.all(['arbBlockNumber()','arbChainID()','arbOSVersion()'].map(async fn=>{
  const word=await call('eth_call',[{to:'0x0000000000000000000000000000000000000064',data:id(fn).slice(0,10)},b.number])
  check(/^0x[\da-f]{64}$/i.test(word),'BAD_ABI')
  return BigInt(word)
 }))
 check(values[0]===C.quantity(b.number)&&values[1]===BigInt(c.chain)&&values[2]>0n,'WRONG_CHAIN')
 await C.canonical(call,b)
 return {env,block:b,source:'ArbSys',historical:true,values:values.map(String)}
}
if(require.main===module)Promise.all(['testnet','mainnet'].map(async env=>{
 try{console.log(JSON.stringify(await observe(env)))}catch(e){console.log(JSON.stringify({env,error:reason(e)}));process.exitCode=1}
}))
module.exports={observe}
