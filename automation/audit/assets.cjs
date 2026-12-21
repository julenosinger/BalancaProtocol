'use strict'
// Read-only predeployment inventory. Token metadata, runtime and canonicality are checked
// without inventing a deployer, nonce or production identity.
const C=require('../chain.cjs'),{context,head}=require('../fleet.cjs')
const {check,reason}=require('../config.cjs'),{stringify}=require('../cycle.cjs')
const {Interface,keccak256}=require('../readonly-ethers.mjs')
const {address,codeHash}=require('../group.cjs')
const erc=new Interface(['function symbol() view returns (string)'])
async function inspect(key,call){
 const {c,scope}=context(key)
 check(c.family==='Elysium'&&scope.network.chain===c.chain,'WRONG_CHAIN')
 const block=await head(call,c,'finalized')
 const tokens={}
 for(const [name,token,decimals]of [['WHYPE',c.wrapped,18],['USDC',c.usdc,6]]){
  const [code,units,symbol]=await Promise.all([call('eth_getCode',[token,block.number]),
   call('eth_call',[{to:token,data:'0x313ce567'},block.number]),
   call('eth_call',[{to:token,data:erc.encodeFunctionData('symbol')},block.number])])
  check(/^0x(?:[a-f0-9]{2})+$/i.test(code)&&!/^0x0+$/i.test(code),'MISSING_CODE')
  check(/^0x[0-9a-f]{64}$/i.test(units)&&BigInt(units)===BigInt(decimals),'BAD_TOKEN_UNITS')
  check(symbol.toLowerCase()===erc.encodeFunctionResult('symbol',[name]),'WRONG_TOKEN')
  tokens[name]={address:token,decimals,hash:keccak256(code)}
 }
 const aggregate=await call('eth_getCode',[address,block.number])
 check(keccak256(aggregate)===codeHash,'BYTECODE_MISMATCH')
 const tip=await head(call,c)
 const gasPrice=C.quantity(await call('eth_gasPrice'))
 check(gasPrice>0n&&C.quantity(tip.number)>=C.quantity(block.number),'INVALID_HEAD')
 await Promise.all([C.canonical(call,block),C.canonical(call,tip)])
 return {key,chain:c.chain,hyper:scope.hyper.chain,block,tip,tokens,multicall:{address,codeHash},
  gasPrice,sampledAt:new Date().toISOString(),scope:'FINALIZED_TOKEN_METADATA_AND_CODE',writes:0,maySign:false}
}
if(require.main===module)(async()=>{
 for(const key of ['mainnet','testnet']){
  try{console.log(stringify(await inspect(key,C.clients(AbortSignal.timeout(85000),undefined,key).call)))}
  catch(e){console.log(stringify({key,error:reason(e)}));process.exitCode=1}
 }
})()
module.exports={inspect}
