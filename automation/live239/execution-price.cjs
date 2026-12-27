'use strict'
// The on-chain V5 price is a function of inventory, target and risk inputs.
// Amounts use native token units. The executor charge stays separate.
const {price}=require('../v5/economics232.cjs')
const {check}=require('../../vault/intent239.cjs')
const c=require('./release.json')
const num=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(x)
const ceil=(n,d)=>(n+d-1n)/d
function validate(frame,now){
 const {state:s,feed:f}=frame
 check(Number.isSafeInteger(now)&&Number.isSafeInteger(frame.at)&&Number.isSafeInteger(frame.until)&&
  frame.at<=now+1500&&frame.until>now&&frame.until<=frame.at+12000&&
  frame.chain===99901&&frame.market===c.amm&&frame.plan===c.planHash&&
  Number.isSafeInteger(frame.height)&&frame.height>0&&/^0x[a-f0-9]{64}$/.test(frame.hash)&&BigInt(frame.hash)>0n,'V5_FRAME')
 check(s.maxSize===c.maxSize&&['economicExposure','target','whype','usdc'].every(k=>num(s[k])&&BigInt(s[k])<2n**128n),'V5_STATE')
 check(['mark','oracle','depth','time','spread','volatility','slippage'].every(k=>num(f[k])&&BigInt(f[k])<2n**128n)&&
  typeof f.funding==='string'&&/^-?(0|[1-9][0-9]{0,37})$/.test(f.funding)&&
  +f.time*1000<=now+1500&&now-Number(f.time)*1000<15000,'V5_FEED')
 return frame
}
// Price move, excluding pool/executor charges, signed relative to the V5 mid.
function impact(q){
 const delta=q.price-q.mid
 const sign=delta<0n?'-':delta>0n?'+':''
 const value=((delta<0n?-delta:delta)*10000n+q.mid/2n)/q.mid
 return sign+String(value/100n)+'.'+String(value%100n).padStart(2,'0')+'%'
}
function quote(frame,buy,n,now=Date.now()){
 validate(frame,now)
 check(typeof buy==='boolean'&&typeof n==='bigint'&&n>0n,'SIZE')
 const x=price(frame.state,buy,n,frame.feed)
 check(buy?x.output<=BigInt(frame.state.whype):x.output+x.fee<=BigInt(frame.state.usdc),'NO_LIQUIDITY')
 const value=buy?x.input:x.output,unit=10000n,slip=BigInt(c.slippageBps)
 check(slip===50n&&value>0n,'SLIPPAGE')
 // Round in favour of the owner even at a one-micro-USDC boundary.
 return {value,fee:x.fee,gross:buy?value-x.fee:value+x.fee,price:x.price*10n**12n,mid:x.mid*10n**12n,edge:x.edge,
  minimum:buy?n:ceil(value*(unit-slip),unit),maximum:buy?value*(unit+slip)/unit:n,
  maxPoolFee:ceil(x.fee*(unit+slip),unit)}
}
function fundedSize(frame,budget,floor,now){
 validate(frame,now)
 const cap=[frame.state.maxSize,frame.feed.depth,frame.state.whype].map(BigInt).reduce((a,b)=>a<b?a:b)
 check(cap>=floor&&floor>0n,'NO_RECYCLE')
 const fits=n=>quote(frame,true,n,now).maximum<=budget
 check(fits(floor),'NO_RECYCLE')
 let l=floor,h=cap
 while(l<h){
  const m=(l+h+1n)/2n
  if(fits(m))l=m
  else h=m-1n
 }
 return l
}
// Sales retain the external floor in addition to the V5 floor. Buy limits
// use the verified pool amount. The external book stays visible to the user.
const bookCap=buy=>!buy
function protect(pool,book,buy){
 check(book?.value>0n&&book.minimum>0n&&book.maximum>0n,'NO_DEPTH')
 const result={...pool,external:book.value}
 if(bookCap(buy)){
  if(result.minimum<book.minimum)result.minimum=book.minimum
  if(result.maxPoolFee>book.maxPoolFee)result.maxPoolFee=book.maxPoolFee
 }
 check((buy?result.value<=result.maximum:result.value>=result.minimum)&&result.fee<=result.maxPoolFee,'V5_BOOK_LIMIT')
 return result
}
module.exports={validate,quote,fundedSize,protect,bookCap,impact}
