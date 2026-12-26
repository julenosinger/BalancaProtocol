'use strict'
// Offline only. Build JSON compatible with eth_signTypedData_v4 and validate
// isolated wallet vectors. No provider, private key, signing or RPC transport.
const {TypedDataEncoder,verifyTypedData,AbiCoder,getAddress,ZeroAddress}=require('../../vault/node_modules/ethers')
const fields=[
 ['address','trader'],['address','receiver'],['address','market'],['address','tokenIn'],['address','tokenOut'],
 ['bool','buy'],['uint128','size'],['uint128','maxIn'],['uint128','minOut'],['uint128','maxFeeUSDC'],
 ['uint256','nonce'],['uint64','expires']
]
const types={Intent:fields.map(([type,name])=>({type,name}))}
function build(chainId,router,terms){
 const domain={name:'PROMMX isolated execution',version:'1',chainId,verifyingContract:getAddress(router)}
 const message=Object.fromEntries(fields.map(([type,name])=>{
  const value=terms[name]
  if(type==='address'&&getAddress(value)===ZeroAddress)throw Error('Zero address')
  if(type==='bool'&&typeof value!=='boolean')throw Error('Direction')
  return [name,value]
 }))
 if(![99801n,99901n].includes(BigInt(chainId))||domain.verifyingContract===ZeroAddress||
    getAddress(message.trader)!==getAddress(message.receiver)||getAddress(message.tokenIn)===getAddress(message.tokenOut)||
    [message.size,message.maxIn,message.minOut,message.expires].some(x=>BigInt(x)<=0n))throw Error('Invalid limits')
 return {payload:TypedDataEncoder.getPayload(domain,types,message),digest:TypedDataEncoder.hash(domain,types,message)}
}
function verify(chainId,router,terms,signature,now){
 const {payload,digest}=build(chainId,router,terms)
 if(!Number.isSafeInteger(now)||now<0||BigInt(now)>=BigInt(terms.expires))throw Error('Expired')
 if(verifyTypedData(payload.domain,types,payload.message,signature)!==getAddress(terms.trader))throw Error('Consent mismatch')
 return digest
}
module.exports={build,verify}
if(require.main===module){
 const assert=require('node:assert/strict')
 const log=require('node:fs').readFileSync(process.argv[2],'utf8')
 const tuple='tuple('+fields.map(pair=>pair.join(' ')).join(',')+')'
 for(const side of ['sell','buy']){
  const data=log.match(new RegExp('typed-'+side+': (0x[0-9a-fA-F]+)'))[1]
  const [chain,router,i,digest,consent]=AbiCoder.defaultAbiCoder().decode(['uint256','address',tuple,'bytes32','bytes'],data)
  const terms=i.toObject(),at=Number(terms.expires)-52
  assert.equal(i.buy,side==='buy')
  const {payload}=build(chain,router,terms)
  assert.equal(payload.primaryType,'Intent')
  assert.equal(verify(chain,router,terms,consent,at),digest)
  assert.throws(()=>verify(99901,router,terms,consent,at),/mismatch/)
  assert.throws(()=>verify(chain,router,terms,consent,Number(i.expires)),/Expired/)
  for(const name of ['maxIn','maxFeeUSDC','minOut','nonce','size','expires'])
   assert.throws(()=>verify(chain,router,{...terms,[name]:i[name]+1n},consent,at),/mismatch/)
  console.log('typed-data',side,digest,'Solidity and ethers agree, eight negative checks')
 }
}
