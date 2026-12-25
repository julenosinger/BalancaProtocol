'use strict'
// Amounts in micro-USDC, prices and quantities in 18-decimal units.
// A diagnostic can veto an order. It never signs, changes limits or rounds up a hedge.
const {check}=require('../v5/finality.cjs')
const {minimum}=require('./margin236.cjs')
const abs=x=>x<0n?-x:x
const min=(...xs)=>xs.reduce((a,b)=>a<b?a:b)
const max=(a,b)=>a>b?a:b
const ceil=(a,b)=>(a+b-1n)/b
const scale=10n**30n
function calibrate({stock,position,price,lot,positionCap,daily,usedDay,grossCap,residualCap,
 floor,free,maintenance,equity,feeBps,slippageBps,funding18,gasUsd,orderCap,active,pending}){
 const nonnegative=[stock,price,lot,positionCap,daily,usedDay,grossCap,residualCap,floor,maintenance]
 check(nonnegative.every(x=>typeof x==='bigint'&&x>=0n)&&price>0n&&lot>0n&&typeof position==='bigint'&&
  typeof equity==='bigint'&&typeof free==='bigint'&&[active,pending].every(x=>typeof x==='boolean'),'RISK_INPUT')
 const remaining=max(0n,daily-usedDay),net=stock+position
 const isClose=position*net>0n
 const capacity=isClose?abs(position):min(max(0n,positionCap-abs(position)),max(0n,grossCap-stock-abs(position)))
 const minLots=ceil(minimum*scale,lot*price)
 const openingMin=minLots*lot
 const structural=min(remaining,capacity)/lot*lot
 const proposed=min(abs(net),structural)/lot*lot
 const size=orderCap==null?0n:min(proposed,orderCap)/lot*lot
 const reasons=[]
 if(!net)reasons.push('FLAT')
 if(abs(net)>residualCap)reasons.push('RESIDUAL_BREACH')
 if(abs(net)<lot&&net)reasons.push('BELOW_LOT')
 if(proposed<openingMin)reasons.push('BELOW_MIN_NOTIONAL')
 if(structural<openingMin)reasons.push('MINIMUM_EXCEEDS_CAP')
 if(free<floor)reasons.push('INSUFFICIENT_MARGIN')
 if(maintenance>0n&&equity<=maintenance)reasons.push('MAINTENANCE_BREACH')
 if(!active)reasons.push('OPERATOR_REVOKED')
 if(pending)reasons.push('PENDING_ORDER')
 if(size<openingMin)reasons.push('ORDER_CAP')
 const notional=ceil(proposed*price,scale)
 const known=[feeBps,slippageBps,gasUsd].every(x=>typeof x==='bigint'&&x>=0n)&&typeof funding18==='bigint'
 const reserve=known?ceil(notional*(feeBps+slippageBps),10000n)+ceil(notional*abs(funding18),10n**18n)+gasUsd:null
 if(!known)reasons.push('COSTS_UNVERIFIED')
 if(known&&free<floor+reserve)reasons.push('COST_BUFFER')
 const stress=[-3000n,-1000n,1000n,3000n].map(bps=>{
  const impact=qty=>{const n=qty*price*bps;return n<0n?-ceil(-n,scale*10000n):n/(scale*10000n)}
  return {bps,poolMove:impact(stock),netMove:impact(net),maintenanceGap:equity+impact(position)-maintenance}
 })
 return {net,deficit:max(0n,floor-free),remaining,openingMin,structural,proposed,notional,reserve,stress,
  residual:net,minimumViablePrice:structural?ceil(minimum*scale,structural):null,
  candidateDelta:reasons.length?0n:net>0n?-size:size,reasons}
}
module.exports={calibrate}
