'use strict'
// Amounts in wei, micro-USDC and gas. No floating point in the price path.
const c=require('./release.json')
const {check}=require('../../vault/intent239.cjs')
const UNIT=10n**18n,BATCH=320000n,FLOOR=3800000000000000n,MAX=600000000n,TIP=1000000n
const ceil=(n,d)=>(n+d-1n)/d
const min=(a,b)=>a<b?a:b
const max=(a,b)=>a>b?a:b
function gas(base){
 check(typeof base==='bigint'&&base>0n&&base+TIP<=MAX,'GAS_PRICE')
 // Reserve 2% for block variation. Never bypass the absolute limit.
 return {maxFeePerGas:min(MAX,ceil(base*102n,100n)+TIP),maxPriorityFeePerGas:TIP}
}
function market(tape,now){
 const {book,context,external,started,errors}=tape
 const live=t=>Number.isSafeInteger(t)&&now-t<15000&&now>=t-1500
 check(tape.chain===99901&&tape.key==='mainnet'&&tape.coin==='HYPE'&&tape.index===159&&live(started)&&live(book?.time)&&live(context?.received)&&
  !errors?.book&&!errors?.context&&!errors?.external&&external?.chain===999&&external.index===159&&live(external.time),'STALE_READING')
 const px=[context.mark,context.oracle,external.mark,external.oracle,book.asks[0].price,book.bids[0].price].map(BigInt)
 const low=px.reduce(min),high=px.reduce(max)
 check(low>0n&&high*100n<=low*101n&&px[4]>px[5],'DIVERGENCE')
 return {high:ceil(high,10n**12n),low:low/(10n**12n)}
}
function limit(tape,buy,size,now){
 market(tape,now)
 let remaining=BigInt(size),total=0n,last=0n
 const side=buy?tape.book.asks:tape.book.bids
 check(remaining>0n&&remaining<=BigInt(c.maxSize)&&side.length<=20,'SIZE')
 for(const row of side){
  const px=BigInt(row.price),qty=BigInt(row.size)
  check(px>0n&&qty>0n&&(!last||(buy?px>last:px<last)),'BOOK')
  const taken=min(qty,remaining)
  remaining-=taken
  total+=taken*px
  last=px
  if(!remaining)break
 }
 check(!remaining,'NO_DEPTH')
 const gross=buy?ceil(total,10n**30n):total/(10n**30n)
 const fee=ceil(gross*10n,10000n)
 const value=buy?gross+fee:gross-fee
 check(value>0n,'VALUE')
 return {value,minimum:buy?BigInt(size):value*9950n/10000n,
  maximum:buy?ceil(value*10050n,10000n):BigInt(size),maxPoolFee:ceil(fee*10050n,10000n)}
}
function recycleSize(tape,now){
 const {high}=market(tape,now)
 // Pay at most 0.32 USDC inclusive of pool fee and slippage. Clip
 // the buy to the actual V5 limit and verify the full depth separately.
 const size=min(BigInt(c.maxSize),(BATCH-3n)*UNIT*10000n*10000n/(high*10010n*10050n))
 check(size>=FLOOR&&limit(tape,true,size,now).maximum<=BATCH,'NO_RECYCLE')
 return size
}
function remuneration(buy,estimate,price,output){
 check(typeof buy==='boolean'&&estimate>0n&&estimate<=1200000n&&price>0n&&price<=MAX,'GAS_CAP')
 const cost=price*estimate
 let value
 if(buy){
  check(output>=FLOOR&&output<=BigInt(c.maxSize),'NO_RECYCLE')
  // Charge a pro-rata share of converting collected USDC, including
  // the worst-case gas of approval, settlement and withdrawal.
  value=ceil(cost*BATCH,output-1400000n*MAX)
 }else value=cost+100000n*price
 check(value>0n&&value<=BigInt(c.executorFeeCaps[+buy]),'FEE_CAP')
 return value
}
function schedule({base,units,tape,at}){
 const size=recycleSize(tape,at)
 const {maxFeePerGas:price}=gas(base)
 const executorFees=units.map((u,n)=>String(remuneration(!!n,u,price,size)))
 return {executorFees,units:units.map(String),price:String(price),size:String(size),at,until:at+12000}
}
// Only finalized, audited deltas enter these ledgers. No native deposits,
// AMM balances or margin can be claimed as collected revenue.
function ledger(fills,withdrawals){
 let whype=0n,usdc=0n,overhead=0n
 const hashes=new Set()
 for(const r of fills){
  check(r.stage==='FINALIZED'&&r.done&&r.hash&&!hashes.has(r.hash),'UNVERIFIED_FEE')
  hashes.add(r.hash)
  if(r.recycle){
   check(r.buy&&BigInt(r.executorFee)===0n&&BigInt(r.paid)<=BATCH&&BigInt(r.received)>=FLOOR,'RECYCLE')
   usdc-=BigInt(r.paid);whype+=BigInt(r.received)
  }else if(r.buy)usdc+=BigInt(r.executorFee)
  else whype+=BigInt(r.executorFee)
  overhead+=BigInt(r.gasCost)
 }
 for(const r of withdrawals){
  check(r.final&&r.hash&&!hashes.has(r.hash)&&BigInt(r.amount)>0n,'UNVERIFIED_DEBIT')
  hashes.add(r.hash);whype-=BigInt(r.amount);overhead+=BigInt(r.gasCost)
 }
 check(whype>=0n&&usdc>=0n,'FEE_DEFICIT')
 return {whype,usdc,overhead}
}
module.exports={ceil,min,max,gas,market,limit,recycleSize,remuneration,schedule,ledger,FLOOR,BATCH,UNIT,MAX}
