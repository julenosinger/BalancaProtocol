'use strict'
// Diagnose the absence of native Testnet candles. This code cannot turn
// trades, longer windows, marks or empty intervals into candles.
const {session}=require('./closed-intervals.cjs')
const {setTimeout:wait}=require('node:timers/promises')
const minute=60000
const check=(x,k)=>{if(!x)throw Error(k)}
async function read(payload){
 const r=await fetch('https://api.hyperliquid-testnet.xyz/info',{method:'POST',redirect:'error',credentials:'omit',
    signal:AbortSignal.timeout(5000),headers:{'content-type':'application/json'},body:JSON.stringify(payload)})
 check(r.ok&&!r.headers.has('retry-after'),r.status===429?'RATE':'HTTP')
 const {data}=await require('./r0-public.cjs').bounded(r,2097152,AbortSignal.timeout(5000))
 check(Array.isArray(data)&&data.length<=2000,'SHAPE')
 return data
}
async function run(){
 // Stay away from the minute change to distinguish sparse data from rollover.
 if(Date.now()%minute>40000)await wait(minute-Date.now()%minute+3000)
 const end=Math.floor(Date.now()/minute)*minute
 const s=session(end)
 const keys=new Set()
 for(const width of [6,60]){
   const req={coin:'HYPE',interval:'1m',startTime:end-width*minute,endTime:end-1}
   const rows=await read({type:'candleSnapshot',req})
   const v=s.add(rows)
   for(const row of rows)if(row.t>=end-6*minute&&row.t<end)keys.add(row.t)
   const closed=rows.filter(c=>Number.isSafeInteger(c.t)&&c.t>=req.startTime&&c.t<end&&c.T===c.t+59999&&c.t%minute===0&&c.s==='HYPE'&&c.i==='1m')
   const last=closed.length?Math.max(...closed.map(r=>r.t)):null
   console.log('COVERAGE_TESTNET',width,'NATIVE_COUNT='+closed.length,'RESPONSE='+v.responseMask,'UNION='+v.mask,'LATEST_AGE_MIN='+(last?(end-last)/minute:'NA'))
   await wait(1100)
 }
 const times=(await read({type:'recentTrades',coin:'HYPE'})).map(x=>{
   check(x.coin==='HYPE'&&Number.isSafeInteger(x.time)&&x.time>0&&x.time<=Date.now(),'TRADE_TIME')
   return x.time
 })
 check(Date.now()<end+minute,'ROLLOVER')
 const observed=new Set(times.filter(n=>n>=end-6*minute&&n<end).map(n=>Math.floor(n/minute)*minute))
 const covers=times.length>0&&Math.min(...times)<end-6*minute
 const absent=[...observed].filter(n=>!keys.has(n)).length
 console.log('TRADE_DIAGNOSTIC','REACHES_START='+covers,'TRADED_MINUTES='+observed.size,'MISSING_WITH_TRADE='+absent,'FINANCIAL_CREDIT=0')
 check(!absent,'MISSING_WITH_TRADE')
 check(covers,'UNKNOWN_EXTENT')
 check(keys.size===6,'SPARSE')
 check(observed.size===6,'INCOMPLETE_TRADE_TAPE')
}
run().catch(e=>{
 console.log('STOP_TESTNET',['RATE','HTTP','SHAPE','TRADE_TIME','ROLLOVER','SPARSE','INCOMPLETE_TRADE_TAPE','MISSING_WITH_TRADE','UNKNOWN_EXTENT','REFERENCE_CONFLICT'].includes(e.message)?e.message:'UNVERIFIED')
 process.exitCode=1
})
