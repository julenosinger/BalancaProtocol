'use strict'
// Anonymous reads from the installed release. Never use a wallet or /intent
// POST, follow a redirect, publish a raw observation, or retry an outage.
const cfg=require('../../live239/release.json')
const price=require('../../live239/execution-price.cjs')
const {bounds,gap}=require('./book-bound.cjs')
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
const routes={live:'/api/v5/live?network=mainnet',pool:'/api/v5/pool?network=mainnet',fees:'/intent/fees'}
const check=(x,k)=>{if(!x)throw Error(k)}
const fresh=(t,at)=>Number.isSafeInteger(t)&&t<=at+1500&&t+15000>at
async function read(key,report){
 const start=performance.now(),r=report[key]={http:0}
 try{
  const response=await fetch(origin+routes[key],{method:'GET',credentials:'omit',cache:'no-store',
   redirect:'error',signal:AbortSignal.timeout(15500)})
  r.http=response.status
  for(const field of ['X-Quote-Class','X-Quote-Source','X-Quote-Attempts','Retry-After']){
   const v=response.headers.get(field)
   if(v&&/^[a-z-]{2,24}$|^\d{1,6}$/.test(v))r[field]=v
  }
  const reason=response.headers.get('X-Quote-Reason')
  if(/^(CANDLES_THROTTLED|CANDLES_UNAVAILABLE|CANDLES_TIMEOUT|INCOMPLETE_CANDLES|CANDLE_ROLLOVER|STALE_CANDLES|V5_BOOK_LIMIT|REDUCTION_ONLY|GAS_REVIEW|ECONOMIC_AUTHORIZATION_REQUIRED)$/.test(reason))r.reason=reason
  if(!response.ok||response.headers.has('Retry-After')){await response.body?.cancel();return}
  check(response.headers.get('Content-Type')?.includes('application/json'),'FORMAT')
  const data=await response.json()
  check(data.chain===99901,'NETWORK')
  if(key==='fees'){
   const now=Date.now()
   check(data.policy==='2312A'&&data.router===cfg.router&&data.frame?.plan===cfg.planHash&&
    Number.isSafeInteger(data.until)&&data.until<=data.frame.until&&data.until>now+500&&
    Array.isArray(data.executorFees)&&data.executorFees.length===2&&data.executorFees.every((x,i)=>
     typeof x==='string'&&/^[1-9][0-9]{0,19}$/.test(x)&&BigInt(x)<=BigInt(cfg.executorFeeCaps[i])),'PRICE')
   price.validate(data.frame,now)
   r.remainingMs=data.until-now
   r.height=data.frame.height
   r.executorFees=data.executorFees
  }else check(data.network==='mainnet'&&data.planHash===cfg.planHash&&data.writes===0&&data.maySign===false,'IDENTITY')
  return data
 }catch(e){r.failure=e?.name==='TimeoutError'?'TIMEOUT':'UNVERIFIED'}
 finally{r.ms=Math.round(performance.now()-start)}
}
async function preview(){
 const report={scope:'READ_ONLY',chain:99901,offersIssued:0,writes:0}
 const [live,pool,fees]=await Promise.all(Object.keys(routes).map(k=>read(k,report)))
 const at=Date.now(),s=pool?.row?.state
 if(s?.amm===cfg.amm&&typeof s.paused==='boolean')report.pool.paused=s.paused
 try{
  const tape=live.tape,b=tape.book
  check(fresh(tape.started,at)&&fresh(b.time,at)&&fresh(tape.context.received,at)&&
   !tape.errors?.book&&!tape.errors?.context&&tape.index===159&&tape.coin==='HYPE','TAPE')
  const side=(rows,sign)=>{
   check(Array.isArray(rows)&&rows.length>0&&rows.length<=20,'LEVELS')
   const a=rows.map(x=>({price:BigInt(x.price),size:BigInt(x.size)}))
   check(a.every((x,i)=>x.size>0n&&x.price>0n&&(!i||sign*(x.price-a[i-1].price)>0n)),'DEPTH')
   return a
  }
  const bids=side(b.bids,-1n),asks=side(b.asks,1n)
  check(bids[0].price<asks[0].price,'SPREAD')
  report.live.levels=[bids.length,asks.length]
  check(fees?.until>at+500&&s?.amm===cfg.amm&&s?.FEE==='10'&&s.paused===false,'SNAPSHOT')
  const view={book:{time:b.time,bids,asks},market:{fee:10n},freshInfo:true,started:tape.started}
  // Diagnostic examples of exact WHYPE sizes, never admission thresholds.
  report.bookComparisons=[10n**15n,2n*10n**15n].flatMap(n=>[false,true].map(buy=>{
   const item={sizeWHYPE:String(n),buy}
   try{
    const market=price.quote(fees.frame,buy,n,at)
    const q=require('../../../vault/live-model.cjs').indicative(view,n,buy,at)
    const book=bounds(q,n,buy)
    if(!buy)Object.assign(item,gap(market,book))
    price.protect(market,book,buy)
    item.result='INDICATIVE_ONLY'
   }catch(e){item.result=['NO_LIQUIDITY','INSUFFICIENT_DEPTH','NO_DEPTH','V5_BOOK_LIMIT','RISK_EDGE'].includes(e.message)?e.message:'UNVERIFIED'}
   return item
  }))
 }catch{report.noComparison=true}
 console.log('PREVIEW_READ_2312A',JSON.stringify(report))
 return report
}
module.exports={preview}
