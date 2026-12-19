const ReserveModel=(()=>{
 const node=typeof module==='object'
 const {check}=node?require('../balances/common'):BalanceData
 const abs=x=>x<0n?-x:x,Q=10n**18n
 function summary({cash,held,locked,price,position,equity,used,transit,reserved}){
  const reserves=['Arc','Elysium','HyperEVM','Gateway'].reduce((n,k)=>n+cash[k],0n)
  check(held>=locked&&locked>=0n&&price>0n&&used>=0n&&reserved>=0n&&reserved<=cash.Elysium,'Check committed or reserved assets')
  // Router HyperCore funds are a separate unposted staging balance, not margin.
  const collateral=equity+cash.HyperCore*10n**12n
  const total=collateral+(reserves+transit)*10n**12n+held*price/Q
  return {total,reserves,available:reserves-reserved,committed:locked,reserved,collateral,transit,
   net:held+position,coverage:held?(-position*100n*Q)/held:null,free:equity>used?equity-used:0n}
 }
 function record(events,event){
  const prior=events.find(x=>x.id===event.id)
  if(prior){check(prior.kind===event.kind&&prior.ref===event.ref,'Event conflict');return events}
  return [...events,event].slice(-100)
 }
 return {summary,record}
})()
if(typeof module==='object')module.exports=ReserveModel
