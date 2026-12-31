'use strict'
// Admission analysis for the laboratory. An envelope bounds one shared
// rolling minute, not one quota per network. Never issues a lease.
// "ordinary" includes everything other than the protected demand below.
// An incomplete reservation must veto positive certification.
const check=ok=>{if(!ok)throw Error('LOAD_INPUT')}
const info=Object.freeze({metaAndAssetCtxs:20,l2Book:2,clearinghouseState:2,openOrders:20,candleSnapshot:21})
const sample=Object.values(info).reduce((a,b)=>a+b,0)
const uint=n=>Number.isSafeInteger(n)&&n>=0&&n<=1200
function envelope({chains,extraSamples,secondWindows,ordinary,review}){
 check([1,2].includes(chains)&&[extraSamples,secondWindows,ordinary,review].every(uint))
 const lanes=4*chains+extraSamples
 check(extraSamples<=chains&&secondWindows<=lanes)
 const protectedCost=lanes*sample+secondWindows*info.candleSnapshot
 const total=protectedCost+review+ordinary
 const shortfall=Math.max(0,total-1200)
 return {protectedCost,ordinaryRoom:Math.max(0,1200-protectedCost-review),total,shortfall,
   fits:shortfall===0,certified:0,deploymentAllowed:false}
}
// For an audited, declared lab wave only. Never discard a previous debit
// on cancellation or when the network changes. Include existing obligations
// outside this wave in the ordinary ledger before testing admission.
function admission(plan,ledger,now,units){
 check(Number.isSafeInteger(now)&&now>0&&Array.isArray(ledger)&&ledger.length<=1200)
 check([2,20,21,60,520].includes(units))
 let used=0
 for(const row of ledger){
   check(Number.isSafeInteger(row.at)&&row.at>=0&&row.at<=now&&uint(row.units)&&row.units>0)
   if(now-row.at<60000)used+=row.units
 }
 check(used<=1200)
 const loads=envelope({...plan,ordinary:used})
 return {defer:used+units>loads.ordinaryRoom,previous:used,room:loads.ordinaryRoom,certified:0,deploymentAllowed:false}
}
module.exports={sample,envelope,admission}
