'use strict'
// All costs are wei. Revenue is WHYPE18 (sales) or USDC6 (buys).
// An epoch ends after each USDC batch and its unwrap have finalized.
const {cap,unwrap,batch,floor,recycle,initial,net,dec,check,settleCaps,auxCaps}=require('./cost-policy.cjs')
const c=require('../live239/release.json')
const max=(a,b)=>a>b?a:b
const ceil=(n,d)=>(n+d-1n)/d
const feeCap=buy=>BigInt(c.executorFeeCaps[+buy])
const hash=h=>/^0x[a-f0-9]{64}$/.test(h)&&BigInt(h)>0n
function reconcile(rows,balance,pending){
 const seen=new Set(),slots=[false,true].map(buy=>({buy,count:0,peak:0n,fees:0n,cost:0n}))
 let native=initial,whype=0n,usdc=0n,total=0n,converted=0n,overhead=0n
 let approval=0n,output=0n,batchCost=0n,lastBlock=0,priorNonce=-1
 for(const r of rows){
  check(r.confirmed===true&&hash(r.hash)&&!seen.has(r.hash)&&r.nonce===seen.size&&Number.isSafeInteger(r.block)&&
    r.block>=lastBlock&&r.block>0&&hash(r.blockHash),'HISTORY')
  check(r.block!==lastBlock||r.nonce>priorNonce,'ORDER')
  priorNonce=r.nonce;lastBlock=r.block;seen.add(r.hash)
  const cost=dec(r.cost,true),gas=dec(r.gas,true)
  const {capUnits,capPrice}=r.kind==='approve'||r.kind==='unwrap'?auxCaps:settleCaps
  check(gas<=capUnits&&cost%gas===0n&&cost<=gas*capPrice&&native>=cost,'HISTORY_LIMITS')
  native-=cost;total+=cost
  if(r.kind==='settle'){
   check(!approval&&!output&&typeof r.buy==='boolean','PHASE')
   const fee=dec(r.fee,true),s=slots[+r.buy]
   check(fee<=feeCap(r.buy),'FEE_CAP')
   s.peak=max(s.peak,gas);s.fees+=fee;s.cost+=cost;s.count++
   if(r.buy)usdc+=fee
   else whype+=fee
   continue
  }
  overhead+=cost
  if(r.kind==='approve'){
   const amount=dec(r.amount,true)
   check(!output&&!approval&&usdc>=batch&&amount<=batch,'APPROVAL')
   approval=amount;batchCost=cost
  }else if(r.kind==='batch'){
   const paid=dec(r.spent,true),received=dec(r.received,true)
   check(approval>=paid&&r.fee==='0'&&r.buy===true&&received>=floor&&received<=BigInt(c.maxSize),'BATCH')
   usdc-=paid;whype+=received;output=received;approval=0n;batchCost+=cost
   check(batchCost+unwrap<=recycle,'BATCH_GAS')
  }else{
   check(r.kind==='unwrap'&&!approval,'KIND')
   const amount=dec(r.amount,true)
   check(amount<=whype&&amount>=output&&amount>cost,'UNWRAP')
   whype-=amount;native+=amount;converted+=amount
   if(output){
    check(batchCost+cost<=recycle,'BATCH_GAS')
    // Realized batch proceeds must cover the prior epoch, including recycling.
    // Carry no unverified gain forward. Residual USDC remains a token balance.
    const d=slots[1]
    check(output>=d.cost+batchCost+cost,'BATCH_DEFICIT')
    d.cost=0n;d.fees=0n;batchCost=0n;output=0n
   }else slots[0].cost+=cost
  }
 }
 const nonce=BigInt(seen.size)
 check(nonce===dec(balance.nonce)&&nonce===dec(pending),'NONCE')
 check(native===dec(balance.native)&&whype===dec(balance.whype)&&usdc===dec(balance.usdc),'UNRECONCILED')
 const reserved=recycle+unwrap
 return {native,whype,usdc,nonce,total,converted,overhead,slots,approval,output,batchCost,
  shortfall:max(0n,batch-usdc),capacity:native/cap,afterReserve:max(0n,native-reserved)/cap}
}
function coverage(ledger,buy,projected,ceiling){
 check(!ledger.approval&&!ledger.output&&typeof buy==='boolean','RECYCLE_PENDING')
 check(projected>0n&&projected<=ceiling&&ceiling<=cap,'GAS_CAP')
 check(ledger.native>=cap+recycle+unwrap,'NO_NATIVE_COVERAGE')
 const d=ledger.slots[+buy]
 check(d.count>0&&d.peak>0n,'NO_HISTORY')
 const cover=n=>buy?ceil(n*batch,net):n+unwrap
 check(d.fees>=cover(d.cost)||d.cost===0n,'PRIOR_DEFICIT')
 const normal=cover(projected),stress=max(0n,cover(d.cost+ceiling)-d.fees)
 const required=max(normal,stress)
 check(required<=feeCap(buy),'FEE_CAP')
 return {normal,stress,required}
}
function schedule(ledger,price){
 check(price>0n&&price<=settleCaps.capPrice,'GAS_PRICE')
 const units=ledger.slots.map(d=>ceil(d.peak*108n,100n))
 check(units.every(n=>n>0n&&n*115n<=settleCaps.capUnits*100n),'GAS_UNITS')
 const executorFees=units.map((u,j)=>String(coverage(ledger,!!j,u*price,cap).required))
 return {executorFees,units:units.map(String),price:String(price)}
}
module.exports={reconcile,coverage,schedule}
