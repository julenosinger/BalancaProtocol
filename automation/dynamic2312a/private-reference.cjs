'use strict'
// Separate reconstruction for the Elysium component of the unsigned vector.
// Only reviewed release constants and raw request/response pairs enter here.
// No import of state23, group, manual234a, the subject or the budget code.
const {AbiCoder,id,keccak256,getAddress,ZeroAddress,toQuantity}=require('../../vault/node_modules/ethers')
const {isDeepStrictEqual:same}=require('node:util')
const abi=AbiCoder.defaultAbiCoder()
const selector=s=>id(s).slice(0,10)
const multi='0xca11bde05977b3631167028862be2a173976ca11'
const multiHash='0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891'
const arb='0x0000000000000000000000000000000000000064'
const ensure=(x,c='REFERENCE')=>{if(!x)throw Error(c)}
const hex=s=>typeof s==='string'&&/^0x[a-f0-9]{64}$/.test(s)&&BigInt(s)>0n
function canonical(t,v){
 const a=abi.decode(t,v)
 ensure(abi.encode(t,a)===v.toLowerCase(),'ABI')
 return a
}
function rpc(queries,replies){
 const qs=[].concat(queries),rs=[].concat(replies)
 ensure(Array.isArray(queries)===Array.isArray(replies)&&rs.length===qs.length&&qs.length&&
    new Set(qs.map(q=>q.id)).size===qs.length,'BATCH')
 return qs.map(q=>{
   const matches=rs.filter(r=>r.id===q.id),r=matches[0]
   ensure(matches.length===1&&q.jsonrpc==='2.0'&&r.jsonrpc==='2.0'&&!r.error&&r.result!=null&&
     (typeof q.id==='string'||Number.isSafeInteger(q.id)),'IDENTITY')
   return {method:q.method,params:q.params??[],result:r.result}
 })
}
function aggregate(p,header,arg,answer,values){
 ensure(arg.to.toLowerCase()===multi&&arg.data.slice(0,10)===selector('aggregate((address,bytes)[])'),'MULTI')
 const [calls]=canonical(['tuple(address,bytes)[]'],'0x'+arg.data.slice(10))
 const [evm,returns]=canonical(['uint256','bytes[]'],answer)
 ensure(evm>0n&&calls.length===returns.length&&calls.length>=3&&calls.length<=66,'MULTI')
 // Elysium's EVM NUMBER is not its RPC height.
 for(const [k,name,want] of [[-2,'getCurrentBlockTimestamp()',header.timestamp],[-1,'getChainId()',p.chain]]){
   const [to,data]=calls.at(k)
   ensure(to.toLowerCase()===multi&&data===selector(name)&&canonical(['uint256'],returns.at(k))[0]===BigInt(want),'MULTI_HEADER')
 }
 const selected={
  amm:{revision:'uint256',roleEpoch:'uint256',paused:'bool',economicExposure:'uint256',
   proofs:'address',hedgeMandate:'address',base:'address',usd:'address',treasury:'address',guardian:'address',
   reporter:'address',verifier:'address',recoveryAdmin:'address',proposedTreasury:'address',target:'uint128',maxSkew:'uint128',
   minInventory:'uint128',maxInventory:'uint128',maxSize:'uint128',maxGrossExposure:'uint128',dailyVolumeLimit:'uint256'},
  mandate:{sequence:'uint256',epoch:'uint256',position:'int256',minMargin:'uint128',operator:'address',
   account:'address',witness:'address',reconciler:'address',vault:'address',marketId:'bytes32',
   maxPosition:'uint128',maxResidual:'uint128',dailyLimit:'uint128',riskConfigured:'bool'}
 }
 for(const [j,[to,data]] of calls.slice(0,-2).entries()){
  const kind=to===p.amm?'amm':to===p.mandate?'mandate':null
  ensure(kind,'TARGET')
  for(const [key,t] of Object.entries(selected[kind]))if(data===selector(key+'()')){
   ensure(!Object.hasOwn(values,key),'DUPLICATE')
   const [v]=canonical([t],returns[j])
   values[key]=typeof v==='bigint'?v.toString():v
  }
 }
}
function reconstruct(p,cp,byOrigin,now){
 const main=p.chain===99901
 ensure((main&&p.network==='mainnet')||(p.chain===99801&&p.network==='testnet'),'NETWORK')
 const primary=main?'PUBLICNODE':'KINETIQ_TEST'
 const secondary=main?['DRPC','KINETIQ'].find(k=>byOrigin.get(k)?.length):primary
 ensure(secondary&&byOrigin.size===(main?2:1),'ORIGINS')
 const rows=byOrigin.get(primary)
 const latest=rows?.filter(q=>q.method==='eth_getBlockByNumber'&&q.params[0]==='latest')
 ensure(latest?.length===1,'HEAD')
 const h=latest[0].result,tag=h.number
 const stamp=Number(BigInt(h.timestamp))*1000
 ensure(hex(h.hash)&&hex(h.parentHash)&&tag===toQuantity(tag)&&BigInt(tag)>BigInt(cp.height)&&
   Number.isSafeInteger(stamp)&&Number.isSafeInteger(now)&&now>=stamp&&now-stamp<15000,'FRESHNESS')
 const block=(xs,n)=>xs.filter(x=>x.method==='eth_getBlockByNumber'&&x.params[0]===n&&x.params[1]===false).map(x=>x.result)
 for(const source of new Set([primary,secondary])){
  const xs=byOrigin.get(source),chain=xs.filter(r=>r.method==='eth_chainId')
  ensure(chain.length&&chain.every(x=>BigInt(x.result)===BigInt(p.chain)),'CHAIN')
  const final=block(xs,'finalized'),pin=block(xs,toQuantity(cp.height)),anchor=block(xs,tag)
  ensure(final.length&&final.every(x=>hex(x.hash)&&BigInt(x.number)>=BigInt(cp.height))&&pin.length&&
   pin.every(x=>x.hash===cp.hash&&BigInt(x.number)===BigInt(cp.height)),'CHECKPOINT')
  ensure(anchor.length&&anchor.every(x=>x.hash===h.hash&&x.parentHash===h.parentHash&&x.number===tag&&x.timestamp===h.timestamp),'FORK')
 }
 const expected={...p.expectedRuntime,multicall:multiHash}
 for(const [key,hash] of Object.entries(expected)){
   const target=key==='multicall'?multi:p[key].toLowerCase()
   const matches=rows.filter(r=>r.method==='eth_getCode'&&r.params[1]===tag&&r.params[0].toLowerCase()===target)
   ensure(matches.length&&matches.every(r=>keccak256(r.result)===hash),'BYTECODE')
 }
 const state={},system=new Map()
 for(const r of rows.filter(x=>x.method==='eth_call')){
   const [q,at]=r.params
   ensure(at===tag,'BLOCK_TAG')
   if(q.to.toLowerCase()===multi)aggregate(p,h,q,r.result,state)
   else{
    ensure(q.to.toLowerCase()===arb&&!system.has(q.data),'TARGET')
    system.set(q.data,r.result)
   }
 }
 const parent=BigInt(tag)-1n,past=block(rows,toQuantity(parent))
 ensure(past.length&&past.every(x=>x.hash===h.parentHash&&BigInt(x.number)===parent),'PARENT')
 const read=s=>canonical(['uint256'],system.get(selector(s)))[0]
 ensure(read('arbBlockNumber()')===BigInt(tag)&&read('arbChainID()')===BigInt(p.chain)&&read('arbOSVersion()')>0n&&
   system.get(selector('arbBlockHash(uint256)')+parent.toString(16).padStart(64,'0'))===h.parentHash,'ARBSYS')
 const {nonce,...limits}=p.limits
 const expectedState={...limits,...p.roles,proofs:p.proofs,hedgeMandate:p.mandate,base:p.tokens[0],usd:p.tokens[1],
   vault:p.amm,marketId:p.genesis.marketId,proposedTreasury:ZeroAddress,riskConfigured:true}
 if(state.operator===ZeroAddress)expectedState.operator=ZeroAddress
 for(const [k,v] of Object.entries(expectedState))ensure(state[k]===v,'DOMAIN')
 ensure(state.epoch!==undefined&&state.epoch===state.roleEpoch&&typeof state.paused==='boolean'&&
  ['position','economicExposure','revision','sequence'].every(k=>typeof state[k]==='string'),'FIELDS')
 return {contract:'VERIFIED_V5',paused:state.paused,block:tag,blockHash:h.hash,
  revision:state.revision,sequence:state.sequence,operatorAddress:getAddress(state.operator),position:state.position,
  inventory:state.economicExposure,maxResidual:state.maxResidual,minMargin:state.minMargin,
  marketId:state.marketId,signerHealth:'UNTESTED'}
}
function compare(expected,actual){
 ensure(same(expected,actual),'PROJECTION')
 return {projection:true,certified:0,executable:false}
}
module.exports={rpc,aggregate,reconstruct,compare}
