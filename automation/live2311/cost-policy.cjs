'use strict'
// Public cost accounting and comparative simulation only. No signing key,
// stored order, payout authority or relay. Integer amounts are wei and USDC6.
const v5=require('../live239/execution-price.cjs')
const c=require('../live239/release.json')
// Financial ceilings only. Never use them as an RPC price or a gas estimate.
const settleCaps=Object.freeze({capUnits:1420000n,capPrice:507000000n})
const auxCaps=Object.freeze({capUnits:BigInt(c.approvalGasCap),capPrice:BigInt(c.approvalPriceCap)})
const cap=settleCaps.capUnits*settleCaps.capPrice,unwrap=auxCaps.capUnits*auxCaps.capPrice
const batch=320000n,floor=3800000000000000n,recycle=840000000000000n
const unit=10n**18n,initial=4000000000000000n,net=floor-recycle
const budgets=[50000n,100000n,250000n,500000n,1000000n,5000000n,10000000n]
const check=(b,m)=>{if(!b)throw Error(m)}
const max=(a,b)=>a>b?a:b,min=(a,b)=>a<b?a:b
const ceil=(a,b)=>(a+b-1n)/b
const dec=(s,positive=false)=>{
 check(typeof s==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(s),'INTEGER')
 const n=BigInt(s)
 check(!positive||n>0n,'ZERO')
 return n
}
function fmt(n,p=6){
 if(n==null)return '—'
 const s=String(n).padStart(p+1,'0')
 return s.slice(0,-p)+'.'+s.slice(-p)
}
function offer(r,now){
 check(r?.chain===99901&&r.router===c.router,'IDENTITY')
 v5.validate(r.frame,now)
 check(Number.isSafeInteger(r.at)&&Number.isSafeInteger(r.until)&&r.at<=now+1500&&
   r.until>now+500&&r.at>=r.frame.at&&r.until<=r.frame.until&&r.until<=r.at+12000,'OFFER_WINDOW')
 check([r.executorFees,r.gasEstimateWei].every(x=>Array.isArray(x)&&x.length===2),'INCOMPLETE')
 for(let k=0;k<2;k++){
  check(dec(r.executorFees[k],true)<=BigInt(c.executorFeeCaps[k]),'FEE_CAP')
  check(dec(r.gasEstimateWei[k],true)<=cap,'GAS_CAP')
 }
}
// Only count fees for unique, finalized settlements on this router. No token
// donation, available LP capital or unrealized trade may increase the credit.
// A new settlement or recycling event must first be independently reconciled.
function inventory(rows,balance,pending){
 const unique=new Set(),slots=[false,true].map(buy=>({buy,fees:0n,cost:0n,peak:0n,peakPrice:0n,count:0}))
 check(rows.length>0,'NO_HISTORY')
 let total=0n
 for(const r of rows){
  check(r.confirmed===true&&typeof r.buy==='boolean'&&r.nonce===unique.size&&
   /^0x[a-f0-9]{64}$/.test(r.hash)&&!unique.has(r.hash),'HISTORY')
  unique.add(r.hash)
  const d=slots[+r.buy],gas=dec(r.gas,true),cost=dec(r.cost,true),fee=dec(r.fee,true)
  check(gas<=settleCaps.capUnits&&cost%gas===0n&&cost<=gas*settleCaps.capPrice&&fee<=BigInt(c.executorFeeCaps[+r.buy]),'HISTORY_LIMITS')
  d.count++;d.fees+=fee;d.cost+=cost;d.peak=max(d.peak,gas);d.peakPrice=max(d.peakPrice,cost/gas);total+=cost
 }
 const native=dec(balance.native),nonce=dec(balance.nonce)
 check(nonce===BigInt(rows.length)&&nonce===dec(pending),'NONCE')
 check(native+total===initial&&slots[0].fees===dec(balance.whype)&&slots[1].fees===dec(balance.usdc),'UNRECONCILED')
 const capacity=native/cap,afterBatchReserve=native>recycle?(native-recycle)/cap:0n
 return {native,nonce,total,capacity,afterBatchReserve,slots,shortfall:max(0n,batch-slots[1].fees)}
}
// A public scalar bound for one *prospective* settlement. The cost of converting
// one USDC batch is already subtracted once from its floor. Gross revenue in
// the other token is never used to subsidize this direction. This calculation
// must not be applied independently to concurrent orders. An accepted quote
// would require a durable, exclusive reservation through final reconciliation.
function scenario(ledger,r,buy,now){
 offer(r,now)
 check(typeof buy==='boolean','DIRECTION')
 const d=ledger.slots[+buy],gas=dec(r.gasEstimateWei[+buy],true),fee=dec(r.executorFees[+buy],true)
 check(d?.buy===buy&&d.count>0,'NO_HISTORY')
 const allowance=buy?recycle:unwrap
 check(ledger.native>=cap+allowance,'NO_NATIVE_COVERAGE')
 const backing=n=>buy?BigInt(ceil(BigInt(n)*batch,net)):BigInt(n)+unwrap
 const paid=backing(d.cost)
 check(paid<=d.fees,'PRIOR_DEFICIT')
 const surplus=BigInt(d.fees)-paid
 // Indicative only, before calldata exists. Use observed gas and receipt prices
 // and the current cost forecast calibrated by actual / estimated gas.
 // For sparse history use the full worst-case floor against all earned fees.
 const high=BigInt(d.peak)*BigInt(d.peakPrice)
 const calibrated=max(high,min(gas,ceil(high*108n,100n)))
 const amortized=backing(calibrated),worst=backing(BigInt(d.cost)+cap)-BigInt(d.fees)
 const guarded=max(amortized,worst)
 const underwritten=guarded<=fee&&guarded<=BigInt(c.executorFeeCaps[+buy])
 let output=null,possible=false
 if(buy)try{
  output=v5.fundedSize(r.frame,batch,floor,now)
  possible=output>=floor&&v5.quote(r.frame,true,output,now).maximum<=batch
 }catch{}
 const candidate=underwritten&&(!buy||possible)?guarded:null
 const reason=!underwritten?'COVERAGE_BELOW_STRESS_LIMIT':buy&&!possible?'BATCH_PRICE_OR_LIQUIDITY':'REQUIRES_AUTHORIZATION_AND_SERIAL_RESERVATION'
 return {buy,fee,gas,calibrated,paid,surplus,amortized,worst,candidate,
  decrease:candidate===null?null:fee-candidate,output,possible:buy?possible:null,reason,
  deficitAtCap:max(0n,worst-fee),live:false}
}
// Mirror the V5 client conservative 500 bps buy envelope in native units.
// Every comparison uses the same WHYPE size across the three versions.
function desired(frame,budget,fee){
 if(budget<=fee)return 0n
 const mid=(BigInt(frame.feed.mark)+BigInt(frame.feed.oracle))/2n
 const n=(BigInt(budget)-BigInt(fee))*10000n/10010n
 return n>1n?n*unit/ceil(mid*10500n,10000n):0n
}
function compare(r,remaining,now,versionFees,alternative){
 offer(r,now)
 check(typeof remaining==='bigint'&&remaining>=0n,'CAPACITY')
 const limits=[r.frame.state.maxSize,r.frame.state.whype,r.frame.feed.depth].map(BigInt)
 const available=limits.reduce(min,remaining)
 const gas=dec(r.gasEstimateWei[1],true)
 const versions=['2.3.9','2.3.10','2.3.11']
 const active=dec(r.executorFees[1],true)
 check(versionFees.length===3&&versionFees.every(n=>n===active),'UNACKNOWLEDGED_POLICY')
 const rows=[]
 for(const budget of budgets){
  const n=desired(r.frame,budget,active)
  let detail=null,status=n===0n?'BELOW_FEE_OR_DUST':n>available?'EXCEEDS_CAPACITY':'INDICATIVE'
  if(status==='INDICATIVE'){
   const q=v5.quote(r.frame,true,n,now)
   check(q.value+active<=budget,'OVER_BUDGET')
   detail={net:q.value-q.fee,poolFee:q.fee,amm:q.value,received:n,maximum:min(budget,q.maximum+active)}
  }
  for(const [i,fee] of versionFees.entries()){
   const debit=detail?BigInt(detail.amm)+BigInt(fee):null
   const bps=debit?(BigInt(fee)*10000n+debit/2n)/debit:null
   rows.push({version:versions[i],budget,sizeRequested:n,status:status==='INDICATIVE'&&5n*fee>debit?'HIGH_FEE':status,
    fee,gas,detail,debit,bps,conditionalDebit:i===2&&detail&&alternative!=null?detail.amm+alternative:null})
  }
 }
 return {available,rows}
}
// Dual-RPC estimate for an already validated, fully formed transaction. Never
// substitute history, the unit cap or a stale offer if estimation is refused.
async function gasCheck({rpc,tx,kind,remaining,readGas}){
 const ancillary=['approve','unwrap','batchUnwrap'].includes(kind)
 const budget=kind==='settlement'?cap:kind==='unwrap'?unwrap:remaining
 const caps=ancillary?auxCaps:settleCaps
 check(['settlement','approve','batchBuy','batchUnwrap','unwrap'].includes(kind),'GAS_SCOPE')
 check(typeof budget==='bigint'&&budget>0n&&budget<=(kind==='settlement'?cap:recycle),'GAS_CAP')
 check(Array.isArray(rpc)&&rpc.length===2&&rpc[0]!==rpc[1]&&rpc.every(x=>typeof x==='function'),'TWO_READS')
 const target=kind==='settlement'?c.router:kind==='batchBuy'?c.amm:kind==='approve'?c.tokens[1]:c.tokens[0]
 check(tx?.from===c.executor&&tx.to===target&&/^0x(?:[0-9a-fA-F]{2}){4,}$/.test(tx.data)&&
  (tx.value==null||tx.value==='0x0')&&Object.keys(tx).every(k=>['to','from','data','value'].includes(k)),'GAS_SCOPE')
 const quoteGas=readGas??require('../../vault/gas2311.cjs').quote
 const gas=await quoteGas({chain:c.chain,tx:{...tx},rpc,...caps,capWei:min(budget,caps.capUnits*caps.capPrice)})
 check(gas?.chain===c.chain&&typeof gas.legacy==='boolean'&&/^0x[0-9a-f]{64}$/.test(gas.hash)&&
  BigInt(gas.hash)>0n&&dec(gas.block,true)>0n,'GAS_ANCHOR')
 const estimate=dec(gas.estimate,true),limit=dec(gas.limit,true),price=dec(gas.price,true)
 const maxFee=dec(gas.maxFee,true),priority=dec(gas.priority),projected=dec(gas.projected,true),ceiling=dec(gas.ceiling,true)
 check(limit===ceil(estimate*115n,100n)&&limit<=caps.capUnits&&price<=maxFee&&priority<=price&&
  maxFee<=caps.capPrice&&projected===estimate*price&&ceiling===limit*maxFee&&ceiling<=budget,'GAS_CAP')
 return {estimate,price,limit,maxFee,priority,ceiling,projected,block:gas.block,hash:gas.hash,legacy:gas.legacy}
}
// A signed fee is immutable. An increase requires fresh consent. A forecast
// below it is not reimbursed by inventing a post-settlement transfer.
function gasCoverage(ledger,buy,priced,fee){
 const prior=ledger.slots[+buy],signed=dec(fee,true)
 check(prior?.buy===buy&&prior.count>0&&signed<=BigInt(c.executorFeeCaps[+buy]),'FEE_CAP')
 check(ledger.native>=priced.ceiling+recycle+unwrap,'NO_NATIVE_COVERAGE')
 const backing=n=>buy?BigInt(ceil(BigInt(n)*batch,net)):BigInt(n)+unwrap
 check(prior.fees>=backing(prior.cost),'PRIOR_DEFICIT')
 const stress=backing(BigInt(prior.cost)+BigInt(priced.ceiling))-BigInt(prior.fees)
 const projectedFee=backing(priced.projected),required=max(projectedFee,stress)
 check(required<=signed,'NEW_CONSENT_REQUIRED')
 return {required,projectedFee,stress,signed,conditionalExcess:signed-required,live:false}
}
module.exports={gasCheck,gasCoverage,settleCaps,auxCaps,cap,unwrap,batch,floor,recycle,initial,net,budgets,fmt,dec,check,offer,inventory,scenario,compare,desired}
