'use strict'
// Closed-form counterfactual for lab use only. No adapter, order builder,
// persistent state or authority. Integer units: 10^-18 base, 10^-6 cash.
// The sponsor has its own funded spot/short lot. Opposite flows clear
// together or neither counts. LP capital is unavailable for any shortfall.
const unit=10n**18n
const minimum=10000000n
const ceil=(n,d)=>(n+d-1n)/d
const valid=x=>typeof x==='bigint'&&x>=0n
const positive=x=>valid(x)&&x>0n
const result=(reason,data={})=>Object.freeze({...data,reason,executable:false,certified:0,liveCredit:0})
function lot(size,price,decimals){
 if(!positive(size)||!positive(price)||!Number.isInteger(decimals)||decimals<0||decimals>6)return 'MISSING_TERMS'
 if(size%(10n**BigInt(18-decimals)))return 'SIZE_PRECISION'
 const digits=price.toString().replace(/0+$/,'').length
 if(price%1000000n&&(price%(10n**BigInt(decimals))||digits>5))return 'PRICE_PRECISION'
 if(size*price<minimum*unit)return 'MINIMUM_NOTIONAL'
 return 'LOT_ONLY'
}
// Maximum revenue after LP expense, never an observed fee or realized profit.
function frontier(open,close,sell,buy){
 if(![open,close].every(positive)||![sell,buy].every(valid))return result('UNKNOWN')
 const gross=sell+buy
 return result(gross?'LOWER_BOUND_ONLY':'NO_EDGE',{pairs:gross?ceil(open+close,gross):null})
}
const recurring=['conversion','gas','slippage','remuneration','operations','hedge','funding','basis']
const fixed=['entry','exit','idle','carry','closeSlippage','capital','replenishment']
function costs(table,names){
 if(!table||!names.every(k=>Object.hasOwn(table,k)&&valid(table[k]))||
    Object.keys(table).length!==names.length)return null
 return names.reduce((s,k)=>s+table[k],0n)
}
function assess(x){
 if(!x||!Array.isArray(x.pairs)||x.pairs.length>10000)return result('INPUT')
 const {stock,short,openPrice,closePrice,decimals}=x
 for(const price of [openPrice,closePrice]){
  const why=lot(stock,price,decimals)
  if(why!=='LOT_ONLY')return result(why)
 }
 if(short!==stock||x.unencumbered!==true||x.sponsorOnly!==true||x.reconciled!==true)return result('UNCOVERED')
 if(![x.collateral,x.stressLoss,x.maintenance,x.buffer,x.cash,x.lpAssets,x.lpDue].every(positive)||
    x.lpAssets<x.lpDue)return result('RING_FENCE')
 if(x.collateral<=x.stressLoss+x.maintenance+x.buffer)return result('MARGIN')
 const provision=costs(x.fixed,fixed)
 if(provision===null||fixed.some(k=>x.fixed[k]===0n))return result('COST_DATA')
 if(x.cash<provision)return result('IDLE_DEFICIT')
 if(x.available!==true||x.fresh!==true)return result('OFFLINE')
 if(!x.pairs.length)return result('NO_MATCH',{idleReserve:provision})
 let realized=0n,fees=0n,worst=0n,volume=0n
 const ids=new Set()
 for(const pair of x.pairs){
  const {sell,buy}=pair||{}
  if(!sell||!buy||pair.atomic!==true||sell.owner===buy.owner||
     !positive(sell.size)||sell.size!==buy.size||sell.size>stock)return result('UNMATCHED')
  // Each leg bears its own costs. No credits for projected flow,
  // positive funding, executor receipts or LP reserves.
  let pairCost=0n,pairEdge=0n
  for(const leg of [sell,buy]){
   if(typeof leg.id!=='string'||!leg.id||ids.has(leg.id))return result('DUPLICATE')
   ids.add(leg.id)
   if(typeof leg.owner!=='string'||!leg.owner||leg.independent!==true||leg.funded!==true||
      leg.current!==true||leg.bookOK!==true||leg.riskOK!==true)return result('VETO')
   const expense=costs(leg.costs,recurring)
   if(expense===null||!positive(leg.lp)||!positive(leg.reference)||!positive(leg.consideration)||
      !valid(leg.cap)||!positive(leg.bound)||!positive(leg.costs.gas)||!positive(leg.costs.remuneration)||
      !positive(leg.costs.operations))return result('COST_DATA')
   const out=leg===sell
   const room=out?leg.reference-leg.consideration:leg.consideration-leg.reference
   if(room*10000n>leg.reference*50n||leg.lp*10000n<leg.reference*10n||
      (out?leg.consideration<leg.bound:leg.consideration>leg.bound)||room<leg.lp||
      room-leg.lp>leg.cap||leg.cap>leg.reference*39n/10000n)return result('BOUND')
   const earned=room-leg.lp
   if(earned<expense)return result('NEGATIVE_LEG')
   pairCost+=expense
   pairEdge+=earned
   fees+=leg.lp
  }
  const cash=buy.consideration-sell.consideration-buy.lp-sell.lp
  const edge=cash<pairEdge?cash:pairEdge
  if(edge<pairCost)return result('CROSS_DEFICIT')
  // No netting of a prefunding need against an unreceived inflow.
  const need=sell.consideration+sell.lp+buy.lp+pairCost
  if(need>worst)worst=need
  if(x.cash<provision+need)return result('CASH')
  volume+=sell.size
  realized+=edge-pairCost
 }
 const net=realized-provision
 return result(net>0n?'MODEL_SURPLUS':'MODEL_SHORTFALL',{net,volume,fees,stockDelta:0n,
   requiredCash:provision+worst,lpCapitalUsed:0n})
}
module.exports={lot,frontier,assess}
