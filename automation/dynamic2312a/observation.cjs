'use strict'
// Public deterministic pre-attestation checks. Each observer fetches its own inputs.
// No signer or network access. Monetary inputs at this boundary must already be
// converted without floating point (micro-USDC, wei WHYPE).
const E=require('../../vault/node_modules/ethers')
const {normalize,boundary}=require('../../market/candles238.cjs')
const abi=E.AbiCoder.defaultAbiCoder()
const check=(ok,why)=>{if(!ok)throw Error(why)}
const uint=v=>{
 check(typeof v==='bigint'||(typeof v==='string'&&/^[0-9]+$/.test(v)),'Integer input')
 const n=BigInt(v)
 check(n>0n&&n<1n<<128n,'Range')
 return n
}
function observe({size=0n,buy=false,pages,now,observed,bids,asks,sourceChain,asset,oracle,readBlock}){
 check((sourceChain===998&&asset===135)||(sourceChain===999&&asset===159),'Network')
 check(E.isHexString(readBlock,32)&&readBlock!==E.ZeroHash,'Source anchor')
 check(Number.isSafeInteger(now)&&Number.isSafeInteger(observed)&&observed<=now&&now-observed<15000&&
  boundary(now)===boundary(observed),'Expired observation')
 const end=boundary(now)
 check(Array.isArray(pages)&&pages.length>0&&pages.length<=2,'Candle attempts')
 const rows=normalize(pages.flat(),end)
 const prices=rows.map(r=>E.parseUnits(r.c,18))
 let volatility=0n
 for(let i=1;i<6;i++){
  const diff=prices[i]-prices[i-1]
  const change=((diff<0n?-diff:diff)*10000n+prices[i-1]-1n)/prices[i-1]
  if(change>volatility)volatility=change
 }
 check(volatility<=65535n,'Volatility out of range')
 const candles=E.keccak256(abi.encode(['uint32','uint16','uint64','uint256[6]'],[sourceChain,asset,end,prices]))
 const mid=uint(oracle)
 const band=(levels,buy)=>{
  check(Array.isArray(levels)&&levels.length>0,'No depth')
  const out=[]
  let depth=0n,prev
  for(const [p,q] of levels){
   const price=uint(p),size=uint(q)
   check(!prev||(buy?price>prev:price<prev),'Book order')
   prev=price
   if((buy?price*10000n>mid*10050n:price*10000n<mid*9950n))continue
   out.push([price,size]);depth+=size
  }
  check(depth>0n&&depth<(1n<<128n),'No eligible depth')
  return {out,depth,worst:out.at(-1)[0]}
 }
 const sell=band(bids,false),buySide=band(asks,true)
 check(sell.out[0][0]<=buySide.out[0][0],'Crossed book')
 // The book hash always covers the full verified band. Price only the requested quantity.
 const pricedSize=size===0n?0n:uint(size)
 let bid=sell.worst,ask=buySide.worst
 if(pricedSize){
  check(typeof buy==='boolean','Side')
  let left=pricedSize,value=0n
  for(const [p,q] of (buy?buySide:sell).out){
   const take=left<q?left:q
   value+=p*take
   left-=take
   if(!left)break
  }
  check(left===0n,'Insufficient depth')
  // Round toward the trader when translating a rational book price to micro-USDC.
  if(buy){bid=sell.out[0][0];ask=value/pricedSize}
  else {bid=(value+pricedSize-1n)/pricedSize;ask=buySide.out[0][0]}
 }
 const book=E.keccak256(abi.encode(['uint32','uint16','bytes32','uint128[2][]','uint128[2][]'],
   [sourceChain,asset,readBlock,sell.out,buySide.out]))
 const time=BigInt(Math.floor(observed/1000))
 const expires=BigInt(end/1000+59)
 check(expires>=BigInt(Math.floor(now/1000)),'Minute rollover')
 return {sourceChain,asset,readBlock,observed:time,validUntil:time+15n<expires?time+15n:expires,
  book,candles,oracle:mid,bestBid:sell.out[0][0],bestAsk:buySide.out[0][0],pricedSize,bid,ask,bidDepth:sell.depth,askDepth:buySide.depth,volatilityBps:volatility}
}
module.exports={observe}
