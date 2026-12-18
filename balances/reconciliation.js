// Reconcile only within a single USDC Gateway response. Never combine independent ledgers.
const BalanceReconciliation=(()=>{
 const {decimal,check,validAddress,domains}=typeof module!=='undefined'?require('./common.js'):BalanceData
 function gatewayRows(data,address){
   check(validAddress(address)&&Array.isArray(data?.balances)&&data.token==='USDC','Invalid Gateway account or token')
   const seen=new Map()
   for(const row of data.balances){
     check(row&&Number.isInteger(row.domain)&&Object.hasOwn(domains,row.domain)&&!seen.has(row.domain),'Unexpected or duplicate Gateway domain')
     check(validAddress(row.depositor)&&row.depositor.toLowerCase()===address.toLowerCase(),'Unexpected Gateway depositor')
     const amount=decimal(row.balance)
     const pending=row.pendingBatch===undefined?null:decimal(row.pendingBatch)
     seen.set(row.domain,{amount,pending})
   }
   const rows=Object.entries(domains).map(([key,name])=>{
     const id=Number(key)
     return {id,name,amount:null,pending:null,...seen.get(id)}
   })
   const sum=key=>rows.every(r=>r[key]!==null)?rows.reduce((n,r)=>n+r[key],0n):null
   const total=sum('amount'),pending=sum('pending')
   const funded=rows.filter(row=>row.amount>0n).sort((a,b)=>a.amount>b.amount?-1:a.amount<b.amount?1:a.id-b.id)
   if(total>0n){
     // Largest remainders allocate exactly 100.0% in tenths. Raw balances never change.
     let left=1000n
     for(const r of funded){r.tenths=r.amount*1000n/total;left-=r.tenths}
     const remainder=r=>r.amount*1000n%total
     const order=[...funded].sort((a,b)=>remainder(a)>remainder(b)?-1:remainder(a)<remainder(b)?1:0)
     for(const r of order){if(!left)break;r.tenths++;left--}
   }
   return {rows,total,pending,funded,complete:total!==null}
 }
 return {gatewayRows}
})()
if(typeof module!=='undefined')module.exports=BalanceReconciliation
