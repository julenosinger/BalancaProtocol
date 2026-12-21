'use strict'
// Historical observation of real Info responses. A reference-size walk is not an order.
const {parseBook,parseContext}=require('../../market/sources.js')
const {estimate}=require('../../market/analysis.js')
const {profiles}=require('../networks.cjs')
const {stringify}=require('../cycle.cjs')
const {check,reason}=require('../config.cjs')
const P=require('../../vault/positions.cjs')
async function observe(env,request=fetch){
 check(Object.hasOwn(profiles,env),'INVALID_ENVIRONMENT')
 const {network,index}=profiles[env]
 const query=async body=>{
  const r=await request(network.infoURL,{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json'},
   redirect:'manual',signal:AbortSignal.timeout(9500)})
  check(r.ok&&!r.redirected,r.status===429?'RPC_THROTTLED':'INFO_FAILED')
  const chunks=[]
  let n=0
  for await(const bytes of r.body){n+=bytes.length;check(n<2097152,'RESPONSE_TOO_LARGE');chunks.push(bytes)}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
 }
 const started=Date.now()
 const [rows,payload]=await Promise.all([query({type:'l2Book',coin:'HYPE'}),query({type:'metaAndAssetCtxs'})])
 const at=Date.now(),book=parseBook(rows,'HYPE',at),context=parseContext(payload,'HYPE')
 check(context.index===index&&context.szDecimals===2&&!context.issues.length&&book.bids.length&&book.asks.length,'WRONG_MARKET')
 const bid=book.bids[0].price,ask=book.asks[0].price,reference=10n**16n
 const depth=side=>side.reduce((a,x)=>a+x.size,0n)
 const absolute=context.mark>context.oracle?context.mark-context.oracle:context.oracle-context.mark
 return {env,source:'Hyperliquid Info',elapsedMs:at-started,bookTime:book.time,received:at,contextTime:null,
  context,bookHash:P.digest(rows),contextHash:P.digest(payload),bid,ask,spread:ask-bid,
  bidDepth:depth(book.bids),askDepth:depth(book.asks),priceDivergent:absolute*100n>context.oracle,
  referenceLot:reference,referenceBuy:estimate(book.asks,reference,true),referenceSell:estimate(book.bids,reference,false),
  unit:'Q18',historical:true,maySign:false,writes:0}
}
if(require.main===module)Promise.all(['mainnet','testnet'].map(async env=>{
 try{console.log(stringify(await observe(env)))}catch(e){console.log(stringify({env,error:reason(e)}));process.exitCode=1}
}))
module.exports={observe}
