'use strict'
// Read-only Testnet diagnostic. One pair per invocation, one closed boundary.
// A wider response may only contribute rows in the identical six-minute window.
const {minutes,retain,decimal}=require('./role-oracle.cjs')
const {history}=require('../../market/oracle.cjs')
const {setTimeout:wait}=require('node:timers/promises')
const minute=60000
const check=(ok,code)=>{if(!ok)throw Error(code)}
function session(end,clock=Date.now){
 const target={coin:'HYPE',interval:'1m',startTime:end-6*minute,endTime:end-1}
 const closed=()=>{const t=clock();check(Number.isSafeInteger(end)&&end%minute===0&&Number.isSafeInteger(t)&&t>=end&&t<end+minute,'ROLLOVER');return t}
 closed()
 let prior,failed=false
 function add(rows){
   check(!failed,'INVALID_SESSION')
   failed=true
   const now=closed()
   const curr=retain(prior,{req:target},rows)
   const exact=curr.r.slice().sort((a,b)=>a.t-b.t)
   const union=new Map((prior?.r??[]).map(x=>[x.t,x]))
   for(const x of exact){
     check(Number.isSafeInteger(x.t)&&Number.isSafeInteger(x.n)&&x.n>0&&decimal(x.v)>0n,'VOLUME')
     const l=decimal(x.l),h=decimal(x.h),o=decimal(x.o),c=decimal(x.c)
     check(l>0n&&l<=o&&l<=c&&h>=o&&h>=c,'OHLC')
     union.set(x.t,x)
   }
   const selected=Array.from(union.values()).sort((a,b)=>a.t-b.t)
   const mask=Array.from({length:6},(_,i)=>union.has(target.startTime+i*minute)?'1':'0').join('')
   const responseMask=Array.from({length:6},(_,i)=>exact.some(x=>x.t===target.startTime+i*minute)?'1':'0').join('')
   const result={received:exact.length,mask,responseMask,responseComplete:exact.length===6,complete:false}
   if(selected.length===6){
     const independent=minutes(selected,end,now)
     const validated=history(selected,'testnet',end)
     check(validated.count===6&&validated.rmsBps===independent,'DISAGREE')
     result.complete=true
     result.window=structuredClone(selected)
   }
   closed()
   prior=structuredClone(curr)
   failed=false
   return result
 }
 return {add}
}
async function probe(){
 let n=0
 try{
   const end=Math.floor(Date.now()/minute)*minute
   const s=session(end)
   for(const width of [6,15]){
     if(n)await wait(1200)
     check(Date.now()<end+minute,'ROLLOVER')
     n++
     const r=await fetch('https://api.hyperliquid-testnet.xyz/info',{method:'POST',credentials:'omit',redirect:'error',
       signal:AbortSignal.timeout(4500),headers:{'Content-Type':'application/json'},
       body:JSON.stringify({type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-width*minute,endTime:end-1}})})
     check(r.ok,r.status===429?'THROTTLED':'HTTP')
     const {data:rows}=await require('./r0-public.cjs').bounded(r,524288,AbortSignal.timeout(4500)),v=s.add(rows)
     console.log('TESTNET_CANDLES','WIDTH='+width,'RETURNED='+rows.length,'IN_WINDOW='+v.received,'RESPONSE='+v.responseMask,'UNION='+v.mask,'UNION_SIX='+v.complete)
     if(n===2)check(v.complete,'MISSING_CLOSED')
   }
 }catch(e){
   const safe=['ROLLOVER','MISSING_CLOSED','HTTP','THROTTLED','REFERENCE_WINDOW','REFERENCE_CONFLICT','REFERENCE_COUNT','REFERENCE_DECIMAL','OHLC','VOLUME','DISAGREE']
   console.log('CANDLE_STOP',n,safe.includes(e.message)?e.message:'UNVERIFIED')
   process.exitCode=1
 }
}
if(require.main===module)probe()
module.exports={session}
