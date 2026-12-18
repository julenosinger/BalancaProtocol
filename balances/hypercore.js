const HyperCoreBalances=(()=>{
 const {fresh,check,decimal}=typeof module!=='undefined'?require('./common.js'):BalanceData
 function accountSummary(data,now=Date.now(),places=8){
   check(Number.isSafeInteger(data?.time)&&data.time>0&&data.time<=now+2000,'Invalid HyperCore timestamp')
   check(fresh(data?.time,now),'Stale HyperCore data')
   const margin=data.marginSummary
   return {places,equity:decimal(margin?.accountValue,places,true),margin:decimal(margin?.totalMarginUsed,places),
     withdrawable:decimal(data.withdrawable,places),time:data.time,positions:null,notional:null}
 }
 function reconcilePositions(data,places=8){
   const margin=data.marginSummary
   check(Array.isArray(data.assetPositions),'Invalid positions')
   const seen=new Set()
   const positions=data.assetPositions.map(item=>{
     const p=item?.position
     check(item?.type==='oneWay'&&typeof p?.coin==='string'&&/^[A-Za-z0-9._-]{1,32}$/.test(p.coin)&&!seen.has(p.coin),'Unrecognized or duplicate position')
     seen.add(p.coin)
     if(p.leverage!==undefined)check(['isolated','cross'].includes(p.leverage?.type),'Unknown margin mode')
     const size=decimal(p.szi,places,true),notional=decimal(p.positionValue,places)
     check(size!==0n||notional===0n,'Inconsistent position')
     return {coin:p.coin,size,notional}
   }).filter(p=>p.size!==0n)
   const gross=positions.reduce((n,p)=>n+p.notional,0n)
   if(margin.totalNtlPos!==undefined)check(decimal(margin.totalNtlPos,places)===gross,'Inconsistent position exposure')
   return {positions,notional:gross}
 }
 // Preserve the strict validator for callers requiring an atomic report.
 function coreSummary(data,now){
   const account=accountSummary(data,now)
   return data.assetPositions===undefined?account:{...account,...reconcilePositions(data)}
 }
 function coreReport(data,now){
   const account=accountSummary(data,now,18)
   try{return {...account,...reconcilePositions(data,18)}}
   catch(error){return {...account,complete:false,positionError:error.message}}
 }
 async function read({c,address,signal,request}){
   const data=await request(c.core,{type:'clearinghouseState',user:address},signal)
   if(data?.user!==undefined)check(data.user.toLowerCase()===address.toLowerCase(),'Unexpected HyperCore account')
   return coreReport(data)
 }
 return {coreSummary,coreReport,read}
})()
if(typeof module!=='undefined')module.exports=HyperCoreBalances
