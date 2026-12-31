'use strict'
// Synthetic arithmetic unit tests, never market observations.
const {test}=require('node:test'),a=require('node:assert/strict')
const {lot,frontier,assess}=require('./matched-lot.cjs')
function sample(n){
 const leg=(id,sell)=>({id:String(id),owner:sell?'a':'b',independent:true,funded:true,current:true,bookOK:true,riskOK:true,
  size:2000000000000000n,reference:140000n,lp:140n,cap:546n,
  consideration:sell?139320n:140680n,bound:sell?139300n:140700n,
  costs:{conversion:10n,gas:20n,slippage:10n,remuneration:10n,operations:10n,hedge:0n,funding:5n,basis:5n}})
 return {stock:150000000000000000n,short:150000000000000000n,openPrice:70000000n,closePrice:70000000n,decimals:2,
  unencumbered:true,sponsorOnly:true,reconciled:true,collateral:6000000n,stressLoss:4000000n,maintenance:1000000n,
  buffer:500000n,cash:1000000n,lpAssets:1000000n,lpDue:1000000n,available:true,fresh:true,
  fixed:{entry:4725n,exit:4725n,idle:100n,carry:110n,closeSlippage:120n,capital:100n,replenishment:120n},
  pairs:Array.from({length:n},(_,i)=>({sell:leg(2*i,true),buy:leg(2*i+1,false),atomic:true}))}
}
test('minimum and tick apply to the independent hedge lot only',()=>{
 const x=sample(1),size=x.pairs[0].buy.size
 a.equal(lot(size,x.openPrice,3),'MINIMUM_NOTIONAL')
 a.equal(lot(size,x.openPrice,2),'SIZE_PRECISION')
 a.equal(lot(x.stock,70001001n,2),'PRICE_PRECISION')
 a.equal(lot(100000000000000000n,100000000n,2),'LOT_ONLY')
 a.equal(lot(100000000000000000n,99999000n,2),'MINIMUM_NOTIONAL')
 a.equal(frontier(4500n,4500n,550n,550n).pairs,9n)
 a.equal(frontier(1n,2n,0n,0n).pairs,null)
})
test('idle cost is funded before any fill, repeated complete turns pay the entire lot only once',()=>{
 a.equal(assess(sample(0)).reason,'NO_MATCH')
 a.equal(assess(sample(1)).net,-9060n)
 a.equal(assess(sample(10)).reason,'MODEL_SHORTFALL')
 const r=assess(sample(11))
 a.equal(r.net,340n)
 a.equal(r.fees,3080n)
 a.equal(r.stockDelta,0n)
 a.equal(r.lpCapitalUsed,0n)
 a.equal(r.executable,false)
 a.equal(r.liveCredit,0)
 a.equal(r.certified,0)
 const x=sample(11)
 x.cash=r.requiredCash
 a.equal(assess(x).net,r.net)
 x.cash--
 a.equal(assess(x).reason,'CASH')
})
test('neither LP deposits nor a full LP exit fund the sponsor or rescue a loss',()=>{
 const x=sample(10)
 for(const size of [100n,1000000n,1000000000000n]){
  x.lpAssets=x.lpDue=size
  a.equal(assess(x).net,-600n)
  x.lpAssets--
  a.equal(assess(x).reason,'RING_FENCE')
 }
 x.lpAssets=x.lpDue
 x.cash=1n
 a.equal(assess(x).reason,'IDLE_DEFICIT')
})
test('no averaging of mismatches, stale inputs, gaps, adverse cross basis, or missing costs',()=>{
 for(const [why,change] of [
  ['OFFLINE',x=>x.available=false],['OFFLINE',x=>x.fresh=false],
  ['UNCOVERED',x=>x.short++],['UNCOVERED',x=>x.sponsorOnly=false],
  ['MARGIN',x=>x.stressLoss=4500000n],['UNMATCHED',x=>x.pairs[0].atomic=false],
  ['UNMATCHED',x=>x.pairs[0].buy.size--],['UNMATCHED',x=>x.pairs[0].buy.owner='a'],
  ['DUPLICATE',x=>x.pairs[1]=x.pairs[0]],['VETO',x=>x.pairs[1].sell.bookOK=false],
  ['VETO',x=>x.pairs[0].buy.funded=false],['VETO',x=>x.pairs[1].buy.current=false],
  ['BOUND',x=>x.pairs[0].buy.cap++],['BOUND',x=>x.pairs[0].buy.bound=140679n],
  ['COST_DATA',x=>delete x.pairs[0].buy.costs.funding],['COST_DATA',x=>delete x.fixed.capital],
  ['NEGATIVE_LEG',x=>x.pairs[2].sell.costs.gas+=471n],
  ['CROSS_DEFICIT',x=>Object.assign(x.pairs[0].buy,{reference:139000n,consideration:139680n,cap:540n,bound:139695n})]
 ]){
  const x=sample(11)
  change(x)
  a.equal(assess(x).reason,why)
 }
})
