// All inputs here are isolated scenario data. There is no provider or wallet dependency.
const ProtocolLab=(()=>{
 const {check}=typeof module==='object'?require('../balances/common'):BalanceData
 const Q=10n**18n,B=10000n,abs=x=>x<0n?-x:x
 const min=(...values)=>values.reduce((a,b)=>a<b?a:b)
 const ceil=(x,y)=>(x+y-1n)/y
 const names=['Arc','HyperEVM','Elysium','Gateway','HyperCore']
 const underlying=asset=>asset==='WHYPE'?'HYPE':asset
 // Hypothetical precompile data for testing only. No live address or ABI is implied.
 function simulatedMarket(price,depth,impactBps,scenario){
  check(price>0n&&depth>=0n&&impactBps>=0n,'Invalid simulated inputs')
  check(['Normal','Thin','Crash','Unavailable'].includes(scenario),'Unknown scenario')
  const source='Simulation · EL1Read model'
  if(scenario==='Unavailable')return {source,oracle:null,mark:null,depth:null,impactBps:null}
  const mark=scenario==='Crash'?price*60n/100n:price
  return {source,oracle:price,mark,depth:scenario==='Thin'?depth/10n:depth,
   impactBps:scenario==='Crash'?impactBps+400n:impactBps}
 }
 function inventory(rows,asset,target,position,margin,equity){
  const seen=new Set()
  let held=0n,locked=0n,reserves=0n
  const capital={}
  for(const row of rows){
   check(row.owner==='protocol'&&row.mode==='simulation'&&names.includes(row.chain),'Scenario protocol lots only')
   check(row.id&&!seen.has(row.id),'Duplicate lot')
   seen.add(row.id)
   check(typeof row.amount==='bigint'&&row.amount>=0n&&row.locked>=0n&&row.locked<=row.amount,'Invalid lot')
   if(row.asset==='USDC'){
    check(row.chain!=='HyperCore','Perp equity already includes margin')
    reserves+=row.amount
    capital[row.chain]=(capital[row.chain]??0n)+row.amount-row.locked
   }else if(underlying(row.asset)===underlying(asset)){
    held+=row.amount
    locked+=row.locked
   }
  }
  check(target>=0n&&margin>=0n&&typeof position==='bigint'&&typeof equity==='bigint','Invalid account')
  return {held,locked,available:held-locked,target,reserves,capital,position,net:held+position,residual:held+position-target,
   margin,equity,freeMargin:equity>margin?equity-margin:0n}
 }
 function reconcile(position,orders){
  let pending=0n
  const ids=new Set()
  for(const {id,quantity,filled,cancelled} of orders){
   check(id&&!ids.has(id)&&quantity!==0n&&filled>=0n&&filled<=abs(quantity),'Invalid or duplicate order')
   ids.add(id)
   if(!cancelled)pending+=(quantity>0n?1n:-1n)*(abs(quantity)-filled)
  }
  return {pending,projected:position+pending}
 }
 function decide(account,opts){
  const {price,depth,ratio,maxSize,maxBps,impactBps,funding,orders,dynamic,lot}=opts
  check([price,depth,ratio,maxSize,maxBps,impactBps,funding,lot].every(v=>typeof v==='bigint')&&
    price>0n&&depth>=0n&&ratio>=0n&&ratio<=B&&maxSize>=0n&&impactBps>=0n&&maxBps>=0n&&lot>0n,'Invalid policy')
  const {pending,projected}=reconcile(account.position,orders)
  const delta=account.held-account.target
  const desired=opts.manualTarget??(-delta*ratio/B)
  check(desired*delta<=0n&&abs(desired)<=abs(delta),"Unsafe target")
  const gap=desired-projected
  const sign=gap<0n?-1n:1n
  const reversal=projected*desired<0n
  const reducing=gap*projected<0n
  const paying=sign*funding>0n
  const flags=[]
  let qty=min(abs(gap),maxSize,depth)
  if(depth<abs(gap))flags.push('Depth limited')
  if(maxSize<abs(gap))flags.push('Size limit')
  if(reducing){
   qty=min(qty,abs(projected))
   if(reversal)flags.push('Close first, then reassess')
  }else{
   // Scenario assumes 5x initial margin, 3.5 bps taker fee and one funding interval.
   const costRate=200000n+350n+impactBps*100n+(paying?abs(funding)*100n:0n)
   const capacity=account.freeMargin*Q*1000000n/(price*costRate)
   if(capacity<qty)flags.push('Margin limited')
   qty=min(qty,capacity)
   if(dynamic&&paying&&funding!==0n){
    qty=qty*B/(B+abs(funding)*100n)
    flags.push('Funding adjusted')
   }
  }
  if(impactBps>maxBps){qty=0n;flags.push('Slippage limit')}
  if(orders.some(o=>!o.cancelled&&o.filled<abs(o.quantity))){
   flags.push('Reconcile pending order first')
   qty=0n
  }
  qty=qty/lot*lot
  const value=ceil(qty*price,Q)
  const cost=ceil(value*(impactBps*100n+350n),1000000n)
  const carry=sign*value*funding/B
  return {mode:'simulation',delta,desired,projected,pending,order:sign*qty,
   residual:delta+projected+sign*qty,flags,cost,carry,notional:value,canExecute:false}
 }
 // Illustrative funding paths to protocol collateral. Scores are micro-USDC.
 function routes(available,amount,policy={}){
  check(amount>0n,'Positive amount required')
  const paths=[
   ['HyperCore','Free collateral',0n,0n,0n,0n],
   ['Gateway','Gateway → HyperEVM → HyperCore',75000n,0n,20n,2n],
   ['HyperEVM','HyperEVM → HyperCore',0n,20000n,10n,1n],
   ['Arc','Arc → Gateway → HyperEVM → HyperCore',95000n,12000n,35n,3n],
   ['Arc','CCTP Standard → HyperEVM → HyperCore',95000n,12000n,60n,2n],
   ['Elysium','Ecosystem bridge → HyperEVM → HyperCore',120000n,40000n,604800n,5n]
  ]
  return paths.map(([source,path,fee,gas,seconds,risk])=>{
   const {liquidity=available[source],enabled=true,gasBudget=gas}=policy[source]??{}
   const free=available[source]
   const eligible=enabled&&typeof free==='bigint'&&free>=amount+fee+gas&&liquidity>=amount&&gasBudget>=gas
   return {source,path,fee,gas,seconds,risk,eligible,free,score:fee+gas+seconds*100n+amount*risk/B,mode:'simulation'}
  }).sort((a,b)=>a.eligible!==b.eligible?(a.eligible?-1:1):a.score<b.score?-1:a.score>b.score?1:0)
 }
 const stages=['Preview','Source confirmed','In transit','Attested','Destination confirmed','Reconciled']
 function advance(state){
  const {index,amount,fee,from,to}=state
  check(stages[index]&&index<5&&from!==to&&amount>0n&&fee>=0n,'Invalid operation')
  const balances={...state.balances}
  let pending=state.pending
  if(index===0){
   check(balances[from]>=amount+fee,'Insufficient simulated capital')
   balances[from]-=amount+fee
   pending=amount
  }
  if(index===3){
   check(pending===amount&&typeof balances[to]==='bigint','Missing in-flight amount')
   balances[to]+=pending
   pending=0n
  }
  if(index===4)check(!pending&&Object.values(balances).reduce((s,n)=>s+n,0n)+fee===state.initial,'Reconciliation mismatch')
  return {...state,index:index+1,balances,pending}
 }
 return {simulatedMarket,inventory,reconcile,decide,routes,advance,stages,underlying}
})()
if(typeof module==='object')module.exports=ProtocolLab
