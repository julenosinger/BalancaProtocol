'use strict'
// Only six caller-independent V5 views. The caller supplies a verified tag,
// never calldata, an alternative target, a wallet or a mutable default block.
const E=require('../../../vault/node_modules/ethers')
const cfg=require('../../live239/release.json')
const {address,codeHash}=require('../../group.cjs')
const ok=v=>{if(!v)throw Error('FRAME_BATCH')}
const abi=new E.Interface(['function aggregate((address target,bytes callData)[]) returns(uint256,bytes[])'])
const selector=s=>E.id(s).slice(0,10)
const queries=['economicExposure()','target()','maxSize()','paused()'].map(selector)
for(const token of cfg.tokens)queries.push(selector('available(address)')+token.slice(2).toLowerCase().padStart(64,'0'))
const items=queries.map(q=>[cfg.amm,q]).concat([[address,selector('getCurrentBlockTimestamp()')],[address,selector('getChainId()')]])
const encoded=abi.encodeFunctionData('aggregate',[items])
function decode(code,result,h,onNumber){
 ok(E.isHexString(code)&&E.keccak256(code)===codeHash&&E.isHexString(result)&&result.length<4096)
 return unpack(result,h,onNumber)
}
function unpack(result,h,onNumber){
 const [number,values]=abi.decodeFunctionResult('aggregate',result)
 // Elysium EVM NUMBER differs from the RPC height (see automation/group.cjs).
 // Compare NUMBER across independent providers in addition to both tagged headers.
 ok(/^0x[1-9a-f][0-9a-f]*$/.test(h.number)&&number>0n&&values.length===8&&values.every(x=>E.isHexString(x,32))&&
   abi.encodeFunctionResult('aggregate',[number,values])===result.toLowerCase()&&
   BigInt(values[6])===BigInt(h.timestamp)&&BigInt(values[7])===99901n&&
   BigInt(values[3])<=1n&&[1,2,4,5].every(i=>BigInt(values[i])<1n<<128n))
 onNumber?.(number)
 return Array.from(values).slice(0,6)
}
function frameViews(rpc,h){
 const requested=new Set()
 let batch,verified=false,evm
 return {async get(data){
  const i=queries.indexOf(data)
  ok(i>=0&&!requested.has(i))
  requested.add(i)
  // A single fixed envelope is allowed on each of the two providers. The
  // six results remain private until code, chain, height and time agree.
  batch??=Promise.all([
   rpc('eth_getCode',[address,h.number]),
   rpc('eth_call',[{to:address,data:encoded},h.number])
  ]).then(([code,result])=>{const items=decode(code,result,h,n=>{evm=n});verified=true;return items})
  return (await batch)[i]
 },evm:()=>evm,complete:()=>verified&&requested.size===6}
}
function allowed(q){
 const [to,tag]=q.params||[]
 if(q.params?.length!==2||!/^0x[0-9a-f]+$/.test(tag))return false
 if(q.method==='eth_getBlockByNumber')return false
 return q.method==='eth_getCode'?to===address:q.method==='eth_call'&&to?.to===address&&to.data===encoded&&Object.keys(to).length===2
}
module.exports={frameViews,allowed,decode,unpack,queries:Object.freeze(queries)}
