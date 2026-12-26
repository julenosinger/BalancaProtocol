'use strict'
// An immutable set of six CLOSED intervals. No fill-forward, averaging of
// conflicting rows, inferred volatility or cache sharing between signers.
const minute=60000
const boundary=t=>Math.floor(t/minute)*minute
function normalize(rows,end){
 if(!Number.isSafeInteger(end)||end%minute||!Array.isArray(rows)||rows.length>64)throw Error('BAD_CANDLES')
 const byTime=new Map()
 for(const row of rows){
  if(!row||!Number.isSafeInteger(row.t))throw Error('BAD_CANDLES')
  const {t,T,s,i,c}=row
  if(t<end-6*minute||t>=end)continue
  if(t%minute||T!==t+minute-1||s!=='HYPE'||i!=='1m'||typeof c!=='string'||
     !/^[0-9]{1,20}(?:\.[0-9]{1,18})?$/.test(c)||!/[1-9]/.test(c))throw Error('BAD_CANDLES')
  if(byTime.has(t)){
   const old=byTime.get(t)
   if(['c','o','h','l','v','n'].some(k=>row[k]!==old[k]))throw Error('CONFLICTING_CANDLES')
  }else byTime.set(t,row)
 }
 if(byTime.size!==6)throw Error('INCOMPLETE_CANDLES')
 return [...byTime.values()].sort((a,b)=>a.t-b.t)
}
function engine({load,history,clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),note=()=>{}}){
 const saved=new Map(),running=new Map()
 async function collect(key){
  for(let attempt=0;attempt<2;attempt++){
   const start=clock(),end=boundary(start)
   try{
    const rows=await load(key,{type:'candleSnapshot',req:{
     coin:'HYPE',interval:'1m',startTime:end-6*minute,endTime:end-1}},AbortSignal.timeout(2700))
    const value=history(normalize(rows,end),key,end)
    if(boundary(clock())!==end)throw Error('CANDLE_ROLLOVER')
    if(value?.key!==key||value?.end!==end||value.count!==6||!/^\d+$/.test(value.rmsBps))throw Error('BAD_CANDLES')
    saved.set(key,Object.freeze(value))
    note({key,end,attempt,ms:clock()-start,status:'OK'})
    return value
   }catch(error){
    const status=error.name==='TimeoutError'?'TIMEOUT':
     /^(RPC_THROTTLED|INFO_FAILED|INCOMPLETE_CANDLES|BAD_CANDLES|CONFLICTING_CANDLES|CANDLE_ROLLOVER)$/.test(error.message)?error.message:'SOURCE_ERROR'
    note({key,end,attempt,ms:clock()-start,status})
    const delay=error.retryMs??(status==='RPC_THROTTLED'?900:350)
    if(attempt||status==='CONFLICTING_CANDLES'||status==='BAD_CANDLES'||delay>1500)throw error
    await sleep(delay)
   }
  }
 }
 return async function read(key){
  if(!['mainnet','testnet'].includes(key))throw Error('SOURCE_IDENTITY')
  const end=boundary(clock()),cached=saved.get(key)
  if(cached?.end===end)return cached
  const id=key+'/'+end
  if(!running.has(id))running.set(id,collect(key).finally(()=>running.delete(id)))
  const result=await running.get(id)
  if(result.end!==boundary(clock()))throw Error('CANDLE_ROLLOVER')
  return result
 }
}
module.exports={normalize,boundary,engine}
