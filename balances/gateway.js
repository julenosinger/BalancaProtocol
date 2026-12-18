const CircleBalances=(()=>{
 const {domains}=typeof module!=='undefined'?require('./common.js'):BalanceData
 const {gatewayRows}=typeof module!=='undefined'?require('./reconciliation.js'):BalanceReconciliation
 async function read({c,address,signal,request}){
   const sources=Object.keys(domains).map(domain=>({domain:Number(domain),depositor:address}))
   const data=await request(c.gateway,{token:'USDC',sources},signal)
   const result=gatewayRows(data,address)
   if(!result.rows.some(row=>row.amount!==null))throw Error("No Gateway balances returned")
   return result
 }
 return {read}
})()
if(typeof module!=='undefined')module.exports=CircleBalances
