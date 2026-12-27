'use strict'
const c=require('./release.json')
const {check}=require('../../vault/intent239.cjs')
const E=require('../../vault/node_modules/ethers')
const {engine}=require('../../market/candles238.cjs')
const {history,propose}=require('../../market/oracle.cjs')
const q=require('./execution-price.cjs')
const net=require('./network.cjs')
const config={index:159,network:{env:'mainnet',chain:99901},hyper:{chain:999}}
const decimal=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,String(v)]))
function makeReader(){
 // A completed six-candle set is immutable for the remainder of its minute.
 // Each reader belongs to one execution lane. No proof or key enters it.
 const candles=engine({history,load:async(_k,query,signal)=>{
  const r=await fetch('https://api.hyperliquid.xyz/info',{method:'POST',signal,redirect:'error',
    headers:{'content-type':'application/json'},body:JSON.stringify(query)})
  check(r.ok,'CANDLES_UNAVAILABLE')
  const bytes=await r.arrayBuffer()
  check(bytes.byteLength>0&&bytes.byteLength<=131072,'BAD_CANDLES')
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
 }})
 return async function read(rpcs,source){
  const work=net.head(rpcs).then(async b=>{
   const state=await net.paired(rpcs,async r=>{
    const a=new E.Contract(c.amm,['function economicExposure() view returns(uint256)','function target() view returns(uint128)',
     'function maxSize() view returns(uint128)','function paused() view returns(bool)','function available(address) view returns(uint128)'],r)
    const o={blockTag:b.number}
    const [economicExposure,target,maxSize,paused,whype,usdc,code]=await Promise.all([a.economicExposure(o),a.getFunction('target')(o),
     a.maxSize(o),a.paused(o),a.available(c.tokens[0],o),a.available(c.tokens[1],o),r.getCode(c.amm,b.number)])
    check(!paused&&E.keccak256(code)===c.expected.amm&&(await r.getBlock(b.number)).hash===b.hash,'MARKET_CHANGED')
    return decimal({economicExposure,target,maxSize,whype,usdc})
   })
   return {b,state}
  })
  const [tape,closed,{b,state}]=await Promise.all([net.book(source),candles('mainnet'),work])
  const at=Date.now()
  const proposal=propose(tape,closed,config,1n,null,at)
  check(proposal.ready,proposal.issues[0]||'INVALID_FEED')
  const until=Math.min(at+12000,Number(proposal.market.time)*1000+14500,tape.external.time+14500,
   tape.context.received+14500,b.time*1000+14500,closed.end+60000)
  const frame=q.validate({chain:99901,plan:c.planHash,market:c.amm,height:b.number,hash:b.hash,
   state,feed:decimal(proposal.market),at,until},at)
  return {frame,tape:{...tape,frame},block:b}
 }
}
module.exports={makeReader}
