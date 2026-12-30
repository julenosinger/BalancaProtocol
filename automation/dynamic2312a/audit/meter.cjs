'use strict'
const {check,sha,profile}=require('./seal.cjs')
const providers={
  PUBLICNODE:'https://elysium-rpc.publicnode.com/',
  DRPC:'https://elysium.drpc.org/',
  KINETIQ:'https://rpc.elysium.kinetiq.xyz/',
  KINETIQ_TEST:'https://testnet-rpc.elysium.kinetiq.xyz/',
  HYPER_INFO:'https://api.hyperliquid.xyz/info',
  HYPER_INFO_TEST:'https://api.hyperliquid-testnet.xyz/info',
  HYPER_EVM:'https://rpc.hyperliquid.xyz/evm',
  HYPER_EVM_TEST:'https://rpc.hyperliquid-testnet.xyz/evm'
}
const reads=new Set(('eth_chainId eth_getCode eth_getTransactionReceipt eth_getTransactionByHash eth_getTransactionCount eth_blockNumber eth_getBlockByNumber eth_getBlockByHash eth_getBalance eth_getStorageAt eth_call eth_getLogs eth_estimateGas eth_gasPrice eth_feeHistory eth_maxPriorityFeePerGas').split(' '))
const info={candleSnapshot:21,l2Book:2,allMids:2,clearinghouseState:2,spotClearinghouseState:2,
  userRole:60,userFillsByTime:520,userFunding:520,userNonFundingLedgerUpdates:520,
  metaAndAssetCtxs:20,openOrders:20,userAbstraction:20,meta:20,extraAgents:20}
const limits=Object.fromEntries(Object.keys(providers).map(k=>[k,k.startsWith('HYPER_INFO')?
  {starts:10,slots:2,unitsPerMinute:1200}:k.startsWith('HYPER_EVM')?
    {starts:8,slots:2,unitsPerMinute:100,critical:40,review:20}:{starts:8,slots:2}]))
function scope(i,source){
  check(Object.hasOwn(providers,source)&&source.endsWith('_TEST')===(profile(i).chain===99801),'NETWORK_SCOPE')
}
function describe(i,url,body){
  const source=Object.keys(providers).find(k=>providers[k]===url)
  scope(i,source)
  const isInfo=source.startsWith('HYPER_INFO')
  const batch=Array.isArray(body)?body:[body]
  if(isInfo)check(!Array.isArray(body)&&Object.hasOwn(info,body.type),'METHOD')
  else check(batch.length>0&&batch.every(v=>reads.has(v.method)&&v.jsonrpc==='2.0')&&
    new Set(batch.map(x=>x.id)).size===batch.length,'METHOD')
  const weight=batch.length,units=isInfo?info[body.type]:source.startsWith('HYPER_EVM')?weight:undefined
  const types=isInfo?[body.type]:batch.map(v=>v.method)
  const candle=types[0]==='candleSnapshot'
  const params=isInfo?structuredClone(body):batch.map(v=>[v.method,v.params??[]])
  const end=Math.floor(Date.now()/60000)*60000
  if(candle){
    check(params.req.startTime===end-360000&&params.req.interval==='1m'&&params.req.coin==='HYPE'&&params.req.endTime===end-1,'CANDLE_TIME')
    params.req.startTime-=end;params.req.endTime-=end
  }
  const requestHash=sha(JSON.stringify([source,params]))
  return {source,weight,units,candle,requestHash,types,end}
}
// One monitor per service, a global UUID set, and one physical debit per outbound read.
// Ambiguity is an error. A sibling role cannot donate its lease.
function meter(i,ids){
  const grants=new Map(),issued=new Map(),events=[]
  let failure=false,closed=0,denied=0
  function guard(f){
    return async (...args)=>{try{return await f(...args)}catch(e){failure=true;throw e}}
  }
  const gate=guard(async (x,dispatch)=>{
    scope(i,x.source)
    check(typeof x.id==='string'&&/^[a-f0-9-]{36}$/.test(x.id),'UUID')
    if(x.op==='start'){
      check(!ids.has(x.id)&&Number.isSafeInteger(x.weight)&&x.weight>0&&
        [0,1,2,3].includes(x.rank),'START')
      ids.add(x.id)
      if(x.source.startsWith('HYPER_EVM'))check(x.units===x.weight,'WEIGHT')
      if(x.source.startsWith('HYPER_INFO'))check(Object.values(info).includes(x.units),'UNITS')
      if(x.units===520)check(x.rank===3,'RANK')
      const reply=await dispatch()
      if(reply.admit===true)grants.set(x.id,{...x,until:Date.now()+12500,used:false})
      else denied++
      return reply
    }
    const grant=grants.get(x.id)
    check(x.op==='release'&&grant&&grant.source===x.source&&grant.used&&Date.now()<grant.until,'RELEASE')
    const reply=await dispatch()
    check(reply.closed===true&&grants.delete(x.id),'LEASE')
    closed++
    return reply
  })
  const physical=guard(async (url,body,reply)=>{
    const d=describe(i,url,body)
    const matches=[...grants.values()].filter(x=>!x.used&&x.until>Date.now()&&
      d.source===x.source&&d.units===x.units&&d.weight===x.weight&&d.candle===x.candle)
    check(matches.length===1,'UNMETERED')
    const lease=matches[0]
    if(i>=6)check(lease.rank===0,'PROOF_RANK')
    if(d.candle&&i!==0)check(lease.rank===0,'CANDLE_RANK')
    lease.used=true
    const event={...d,rank:lease.rank,at:Date.now(),ordinal:issued.get(d.requestHash)||0}
    issued.set(d.requestHash,event.ordinal+1)
    events.push(event)
    return reply(event)
  })
  function finish(){
    check(!failure&&events.length>0&&closed===events.length&&grants.size===0,'INCOMPLETE')
    check(events.some(x=>x.types.some(t=>!['eth_chainId','eth_blockNumber','eth_getCode'].includes(t))),'NO_BUSINESS')
    return {events,closed,denied}
  }
  return {gate,physical,finish}
}
module.exports={providers,limits,scope,describe,meter}
