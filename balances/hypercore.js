const HyperCoreBalances=(()=>{
 const {fresh,check,decimal}=typeof module!=='undefined'?require('./common.js'):BalanceData
 function coreSummary(data,now=Date.now()){
   check(fresh(data?.time,now),'Stale HyperCore data')
   const margin=data.marginSummary
   const summary={equity:decimal(margin?.accountValue,8,true),margin:decimal(margin?.totalMarginUsed,8),
     withdrawable:decimal(data.withdrawable,8),time:data.time,positions:null,notional:null}
   if(data.assetPositions===undefined)return summary
   check(Array.isArray(data.assetPositions),'Invalid positions')
   const seen=new Set()
   const positions=data.assetPositions.map(item=>{
     const p=item?.position
     check(item?.type==='oneWay'&&typeof p?.coin==='string'&&/^[A-Za-z0-9._-]{1,32}$/.test(p.coin)&&!seen.has(p.coin),'Unrecognized or duplicate position')
     seen.add(p.coin)
     const size=decimal(p.szi,8,true),notional=decimal(p.positionValue,8)
     check(size!==0n||notional===0n,'Inconsistent position')
     return {coin:p.coin,size,notional}
   }).filter(p=>p.size!==0n)
   const gross=positions.reduce((n,p)=>n+p.notional,0n)
   if(margin.totalNtlPos!==undefined)check(decimal(margin.totalNtlPos,8)===gross,'Inconsistent position exposure')
   return {...summary,positions,notional:gross}
 }
 async function read({c,address,signal,request}){
   const data=await request(c.core,{type:'clearinghouseState',user:address},signal)
   if(data?.user!==undefined)check(data.user.toLowerCase()===address.toLowerCase(),'Unexpected HyperCore account')
   return coreSummary(data)
 }
 return {coreSummary,read}
})()
if(typeof module!=='undefined')module.exports=HyperCoreBalances
