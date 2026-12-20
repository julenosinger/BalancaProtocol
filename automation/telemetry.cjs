'use strict'
// Numeric counters only. No URLs, bodies, RPC error text, arguments, or keys.
function create(){
 return Object.fromEntries(['elysium','hyper','info'].map(k=>[k,{
  requests:0,operations:0,http429:0,rpc32017:0,busy:0,timeout:0,unavailable:0,slowestMs:0,retryAt:0
 }]))
}
function retryAt(header,now){
 if(!header)return 0
 const ms=/^\d+$/.test(header)?now+1000*Number(header):Date.parse(header)
 return Number.isSafeInteger(ms)&&ms>now?ms:0
}
function measured(send,telemetry,network,clock=Date.now){
 return async function transport(url,body,...rest){
  const stats=telemetry[url===network.rpcURL?'elysium':url===network.infoURL?'info':'hyper']
  const start=clock()
  if(stats.retryAt>start)throw Object.assign(Error('Cooldown'),{status:429,retryAfter:String(Math.ceil((stats.retryAt-start)/1000))})
  stats.requests++
  stats.operations+=Array.isArray(body)?body.length:1
  try{
   const out=await send(url,body,...rest)
   for(const row of [].concat(out)){
    const code=row?.error?.code
    if(code===-32017)stats.rpc32017++
    if(code===-32005||code===-32016||code===-32002)stats.busy++
   }
   return out
  }catch(e){
   if(e?.status===429)stats.http429++
   else if(e?.status===408||/timed out|abort/i.test(e?.message))stats.timeout++
   else stats.unavailable++
   stats.retryAt=Math.max(stats.retryAt,retryAt(e?.retryAfter,clock()))
   throw e
  }finally{stats.slowestMs=Math.max(stats.slowestMs,clock()-start)}
 }
}
// Enforce a fixed numeric schema even across private RPC.
function counters(input){
 const out=create()
 for(const [key,fields] of Object.entries(out)){
  for(const name in fields){
   const n=input?.[key]?.[name]
   if(Number.isSafeInteger(n)&&n>=0)fields[name]=n
  }
 }
 return out
}
function blockedUntil(audit){
 return Math.max(...[audit.rpc,audit.policyRpc].flatMap(x=>Object.values(counters(x)).map(v=>v.retryAt)))
}
module.exports={measured,create,counters,blockedUntil,retryAt}
