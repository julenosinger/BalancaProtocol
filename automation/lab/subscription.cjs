'use strict'
// One official HYPE subscription per owner. No accounts, auth or orders.
// Open-minute messages cannot supply closed observations. Only rows received
// after close and confirmed byte-for-field by the native REST snapshot enter
// the independent comparison. The stream cannot overrule an empty REST page.
const {setTimeout:wait}=require('node:timers/promises')
const minute=60000
const check=(v,k)=>{if(!v)throw Error(k)}
async function run(){
 const {validatePage}=await import('../infra2312a/pipeline.mjs')
 const ws=new WebSocket('wss://api.hyperliquid-testnet.xyz/ws')
 const series=new Map(),arrivals=new Set()
 const opened=Date.now()
 let n=0,ack=0,reason=null,alive=false,ping
 try{
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('CONNECT')),8000)
   ws.onerror=()=>{reason='SOCKET';reject(Error(reason))}
   ws.onclose=()=>{if(alive)reason='DISCONNECTED'}
   ws.onopen=()=>{
    clearTimeout(timer)
    alive=true
    ws.send(JSON.stringify({method:'subscribe',subscription:{type:'candle',coin:'HYPE',interval:'1m'}}))
    resolve()
   }
   ws.onmessage=event=>{
    try{
     check(typeof event.data==='string'&&event.data.length<=524288,'SIZE')
     const {channel,data}=JSON.parse(event.data)
     if(channel==='pong')return
     if(channel==='subscriptionResponse'){
      check(data.method==='subscribe'&&data.subscription.type==='candle'&&data.subscription.coin==='HYPE'&&
       data.subscription.interval==='1m','SUBSCRIPTION')
      ack++
      return
     }
     check(channel==='candle'&&ack===1,'CHANNEL')
     const end=Math.floor(Date.now()/minute)*minute
     for(const row of [].concat(data)){
      check(row.s==='HYPE'&&row.i==='1m'&&Number.isSafeInteger(row.t)&&row.t%minute===0&&
       row.T===row.t+minute-1&&row.t<=end,'IDENTITY')
      if(row.t<end-6*minute)continue
      arrivals.add(row.t)
      n++
      if(row.t===end)continue
      const prev=series.get(row.t)
      validatePage(prev?[prev,row]:[row],end)
      series.set(row.t,row)
     }
    }catch{reason='INVALID';ws.close()}
   }
  })
  ping=setInterval(()=>{if(ws.readyState===1)ws.send('{"method":"ping"}')},25000)
  const end=Math.floor(opened/minute)*minute+7*minute
  while(!reason&&Date.now()<end+3500)await wait(1000)
  console.log('SOCKET_TESTNET','ACK='+ack,'MINUTES_WITH_EVENTS='+arrivals.size,'CLOSED_UPDATES='+series.size,'EVENTS='+n)
  check(!reason&&ack===1,reason||'CHANNEL')
  const req={coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}
  const r=await fetch('https://api.hyperliquid-testnet.xyz/info',{method:'POST',credentials:'omit',redirect:'error',
   signal:AbortSignal.timeout(4800),headers:{'content-type':'application/json'},body:JSON.stringify({type:'candleSnapshot',req})})
  check(r.ok&&!r.headers.has('retry-after'),'HTTP')
  const rows=validatePage(await r.json(),end)
  const wsRows=validatePage(Array.from(series.values()),end)
  const union=validatePage([...rows,...wsRows],end)
  check(Date.now()<end+minute,'ROLLOVER')
  console.log('REST_TESTNET','CLOSED='+rows.length,'MATCHING_CLOSED='+String(rows.length+wsRows.length-union.length),'CERTIFIED=0')
  check(rows.length===6,'MISSING_NATIVE')
  check(wsRows.length===6,'NO_COMPLETE_CLOSED_FEED')
 }finally{clearInterval(ping);alive=false;ws.close()}
}
run().catch(e=>{
 const safe=['SOCKET','CHANNEL','DISCONNECTED','INVALID','CONNECT','HTTP','ROLLOVER','BAD_CANDLES','CONFLICTING_CANDLES','MISSING_NATIVE','NO_COMPLETE_CLOSED_FEED']
 console.log('SOCKET_STOP',safe.includes(e.message)?e.message:'UNVERIFIED')
 process.exitCode=1
})
