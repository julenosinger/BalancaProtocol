'use strict'
// One read per operation on the advertised public endpoints. No wallet,
// queue, private RPC/service binding, grants, signing capability or broadcast.
const net=require('./network.cjs'),fee=require('./policy.cjs')
const c=require('./release.json'),p=require('./acceptance.json')
const {predict}=require('../../vault/intent239.cjs')
const {strict:assert}=require('node:assert')
const E=require('../../vault/node_modules/ethers')
const {propose}=require('../../market/oracle.cjs')
const {price}=require('../v5/economics232.cjs')
const {profiles}=require('../networks.cjs')
const {candles}=require('../live.cjs')
const rpcs=['https://elysium.drpc.org',c.rpc[1]].map(url=>new E.JsonRpcProvider(url,99901,{cacheTimeout:-1,batchMaxCount:1,staticNetwork:true}))
async function state(){
 const b=await net.head(rpcs)
 return net.paired(rpcs,async r=>{
  const a=new E.Contract(c.amm,['function economicExposure() view returns(uint256)','function target() view returns(uint128)','function maxSize() view returns(uint128)'],r)
  const o={blockTag:b.number}
  const [economicExposure,target,maxSize,code]=await Promise.all([a.economicExposure(o),a.getFunction('target')(o),a.maxSize(o),r.getCode(c.amm,b.number)])
  assert.equal(E.keccak256(code),c.expected.amm)
  assert.equal((await r.getBlock(b.number)).hash,b.hash)
  return {economicExposure,target,maxSize}
 })
}
const {failure}=require('../v5/failure235.cjs')
const tied='0x3d92c690eabcdfdad8f1eeb2f8df56aadf982a0b27d0cae757058b9ba597a0b0'
const source={async fetch(req){
 const u=new URL(req.url)
 assert.equal(u.origin,c.source)
 assert((req.method==='GET'&&['/api/v5/live','/api/v5/quorum'].includes(u.pathname))||
  (req.method==='POST'&&u.pathname==='/api/v5/quote'))
 return fetch(req)
}}
async function check(buy){
 const phase=Date.now()%60000
 if(phase>44000)await new Promise(r=>setTimeout(r,61500-phase))
 const trader=predict(c.router,c.implementation,p.addresses[1+Number(buy)])
 const start=Date.now()
 const [tape,ledger,ch]=await Promise.all([net.book(source).catch(async e=>{
  if(e.message!=='STALE_READING')throw e
  await new Promise(r=>setTimeout(r,4200))
  return net.book(source)
 }),state(),candles('mainnet').catch(()=>null)])
 assert.equal(tape.context.index,159);assert.equal(tape.context.szDecimals,2)
 const q=fee.limit(tape,buy,BigInt(p.trade),Date.now())
 const indicative=propose(tape,ch,profiles.mainnet,BigInt(p.trade))
 const candidate=indicative.ready?price(ledger,buy,p.trade,indicative.market):null
 const read=Date.now()
 const v=await net.proof(source,{chain:99901,planHash:c.planHash,trader,buy,size:p.trade})
 const elapsed=Date.now()-read
 if(v.error){console.log('RESULT CHECK',JSON.stringify({buy,read:read-start,ms:elapsed,...failure(v)}));return false}
 const result=v.chain===99901&&v.planHash===c.planHash&&v.publicGrant===tied&&v.method==='swapAtomic'&&
  v.order?.trader===trader&&v.order.buy===buy&&String(v.order.size)===p.trade&&v.signatures?.length===4&&
  new Set(v.signatures).size===4&&v.expires>Date.now()&&BigInt(v.order.nonce)===0n&&
  BigInt(v.order.minOut)>=q.minimum&&BigInt(v.order.maxIn)<=q.maximum&&
  Number(v.pair.sourceChain)===999&&Number(v.pair.asset)===159
 const feed=v.prices.feed
 const exact=price(ledger,buy,p.trade,feed)
 const order=buy?v.order.maxIn:v.order.minOut
 const predicted=candidate&&(buy?candidate.input:candidate.output)
 const economic=predicted&&BigInt(order)*10000n>=(predicted*9950n)&&BigInt(order)*10000n<=(predicted*10050n)
 console.log('RESULT CHECK',JSON.stringify({buy,read:read-start,ms:elapsed,ok:result,
  book:String(q.value),bound:String(buy?q.maximum:q.minimum),order:String(order),
  quoteCost:String(exact.fee),feeCap:String(q.maxPoolFee),independentQuote:predicted?String(predicted):null,withinIndicative:!!economic,edge:String(exact.edge),
  mirrored:exact.input===BigInt(v.order.maxIn)&&exact.output===BigInt(v.order.minOut),
  nonce:String(v.order.nonce),source:Number(v.pair.sourceChain),asset:Number(v.pair.asset),grant:v.publicGrant===tied,
  identity:v.order.trader===trader,priceGuard:BigInt(v.order.minOut)>=q.minimum&&BigInt(v.order.maxIn)<=q.maximum}))
 return result
}
async function main(){const b=await check(true);await new Promise(r=>setTimeout(r,6000));const a=await check(false);if(!a||!b)process.exitCode=1}
main().catch(e=>{console.log('RESULT STOP',/^[A-Z_]{2,40}$/.test(e.message)?e.message:'PUBLIC_READ',String(e.code||'UNKNOWN').slice(0,30),e.stack?.split('\n').filter(l=>l.includes('/read-check.cjs')).slice(0,2));process.exitCode=1}).finally(()=>rpcs.forEach(p=>p.destroy()))
