'use strict'
const fs=require('node:fs'),a=require('node:assert/strict')
const {table}=require('./policy.cjs')
const {reconcile}=require('../live2311/ledger2311a.cjs')
const {cap,recycle,unwrap}=require('../live2311/cost-policy.cjs')
const r=JSON.parse(fs.readFileSync('final-ledger.json','utf8'))
const owners=JSON.parse(fs.readFileSync('owner-receipt.json','utf8'))
const rows=r.changes.filter(x=>x.confirmed)
const ledger=reconcile(rows,r.finalized.balance,r.finalized.balance.nonce)
const num=BigInt
a(r.complete)
const projected=table(ledger,rows,r.gasPrices.map(num).reduce((x,y)=>x>y?x:y))
const reconstructed=[false,true].map(buy=>{
 const group=rows.filter(x=>x.kind==='settle'&&x.buy===buy)
 const ceiling=(a,b)=>(a+b-1n)/b
 const historical=group.map(v=>{
  const estimate=num(v.limit)*100n/115n
  a.equal(ceiling(estimate*115n,100n),num(v.limit))
  const metered=ceiling(estimate*10025n,10000n),charge=ceiling(num(v.gas)*108n,100n)
  return {hash:v.hash,gasUsed:v.gas,gasLimit:v.limit,inferredEstimate:estimate,projection:metered>charge?metered:charge}
 })
 return historical.reduce((prev,v)=>prev.projection>=v.projection?prev:v)
})
a.equal(reconstructed[0].projection,1231969n)
a.equal(reconstructed[1].projection,983373n)
const comparison=owners.map(({status,rows:sources})=>{
 const [x,y]=sources
 a.equal(status,'FINALIZED')
 a.deepEqual(x.result,y.result)
 const v=x.result,h=rows.find(z=>z.hash===v.hash)
 a.equal(v.costWei,h.cost)
 a.equal(v.executorFee,h.fee)
 a.equal(h.price,v.effectiveGasPrice)
 a.equal(v.txNonce,h.nonce)
 const fee=num(h.fee),price=num(h.price),cost=num(h.cost)
 const rate=projected[+v.buy]
 const out={hash:h.hash,buy:v.buy,spent:h.spent,received:h.received,poolFee:h.poolFee,executorFee:fee,
   settlementGasWei:cost,feeShareBps:(fee*10000n+num(h.spent)/2n)/num(h.spent),comparisonFee:rate.fee}
 if(!v.buy){
  const proxy=1231969n,priceOnly=proxy*(507000000n-price),unitsOnly=(proxy-num(h.gas))*price
  a.equal(priceOnly+unitsOnly+unwrap,fee-cost)
  out.deltaWei={priceOnly,unitsOnly,unwrapReserve:unwrap}
 }
 return out
})
const budgets=[['0.001',10n**15n],['0.002',2n*10n**15n],['0.005',5n*10n**15n],
 ['0.07',70000n],['0.1',100000n],['0.25',250000n]].map(([amount,n],i)=>{
 const buy=i>=3,fee=num(comparison[+buy].executorFee),next=projected[+buy].fee
 return {amount,token:buy?'USDC':'WHYPE',historicalFee:fee,conditionalFee:next,delta:fee-next,
  beforeBps:(fee*10000n+n/2n)/n,afterBps:(next*10000n+n/2n)/n,budgetAfterFee:n-next}
})
const report={scope:'UNAUTHORIZED_FOR_SPEND_2312A',active:false,authorizedSpend:null,verifiedQueue:false,ledgerComplete:r.complete,
 providers:r.providers,prices:r.gasPrices,finalized:r.finalized,limitWei:cap,gasReserveWei:cap+recycle+unwrap,
 reconstructed,projected,comparison,budgets}
const json=JSON.stringify(report,(_,v)=>typeof v==='bigint'?String(v):v,2)
console.log('ECONOMICS_2312A',json)
fs.writeFileSync('economicsA.json',json)
