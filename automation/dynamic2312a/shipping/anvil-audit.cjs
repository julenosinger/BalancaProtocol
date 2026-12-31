'use strict'
// Verify finalized balances, not projected fills. This module is called
// only by the existing isolated signed EVM run. No RPC submission method.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const E=require('../../../vault/node_modules/ethers')
const {conservation}=require('./economy-ledger.cjs')
const {assess,burden}=require('./economy-margin.cjs')
const {requirement,snapshot}=require('../segregation.cjs')
const {coverage}=require('../mainnet.cjs')
const {unwrap,batch,net}=require('../../live2311/cost-policy.cjs')
async function verify(provider,c,inputs,dir){
 a.equal(new URL(provider._getConnection().url).origin,'http://127.0.0.1:18546')
 a.match(await provider.send('web3_clientVersion',[]),/anvil/i)
 a.equal(c.chain,99901)
 a.equal(c.mode,'SIGNED')
 const finalized=await provider.getBlock('finalized')
 const rows=[],seen=new Set()
 let initial,prior,failed=0n,paid=0n,sell=0n,buy=0n
 const credit=[0n,0n]
 for(const {ticket:t,plan,after,hash,comparison} of inputs){
  const r=await provider.getTransactionReceipt(hash)
  a.ok(!seen.has(hash)&&r.blockNumber<=finalized.number)
  seen.add(hash)
  a.equal((await provider.getBlock(r.blockNumber)).hash,r.blockHash)
  if(!t){
   a.equal(r.status,0)
   a.equal(r.from,c.executor)
   a.equal(r.logs.length,0)
   failed+=r.fee
   rows.push({kind:'reverted',costWei:r.fee,credit:0})
   continue
  }
  a.equal(r.status,1)
  const before=t.s
  const priorHeight=before.at.blockTag,nextHeight=after.at.blockTag
  a.ok(priorHeight<r.blockNumber&&nextHeight>=r.blockNumber)
  const [one,two]=await Promise.all([snapshot(provider,c,before),snapshot(provider,c,after)])
  a.deepEqual(one.hashes,two.hashes)
  a.ok([...one.lp,...two.lp].every(v=>v===0n))
  const move=conservation(t,plan,after,one.amounts,two.amounts)
  a.equal(r.from,t.kind==='swap'?c.executor:c.owner)
  initial??=one.native
  a.equal(one.native,initial-paid-failed)
  if(t.kind==='swap')paid+=r.fee
  a.equal(two.native,initial-paid-failed)
  for(const [i,value] of [move.executorW,move.executorU].entries()){
   a.equal(one.amounts[i][1],credit[i])
   credit[i]+=value
   a.equal(two.amounts[i][1],credit[i])
  }
  let risk=null
  if(t.kind!=='exit'){
   const independent=requirement(plan.f,t),canonical=coverage(plan.f,t)
   a.equal(independent.capacity,canonical.capacity)
   a.equal(independent.residual,canonical.residual)
   a.ok(independent.peak<=canonical.capacity&&independent.needed<=independent.margin)
   a.throws(()=>requirement({...plan.f,freeInfo:independent.needed-1n},t))
   a.throws(()=>requirement({...plan.f,askDepth:independent.peak-1n},t))
   prior={position:plan.f.infoPosition,capacity:canonical.capacity}
   risk={peak:independent.peak,margin:independent.margin,required:independent.needed,capacity:canonical.capacity}
  }else{
   // Pure bound on every proportional exit from the last covered book.
   // It does not refresh market evidence or gate the LP's right to withdraw.
   const abs=x=>x<0n?-x:x
   a.ok(after.x<=before.x&&after.y<=before.y)
   for(const x of [0n,before.x,after.x])a.ok(abs(x+prior.position)<=prior.capacity)
  }
  if(t.kind==='swap'){
   a.ok(comparison&&comparison.submissionEnabled===false&&r.fee<=comparison.ceiling)
   if(t.message.buy){
    a.ok(move.executorU*net>=comparison.ceiling*batch)
    buy+=r.fee
   }else{
    a.ok(move.executorW>=comparison.ceiling+unwrap)
    sell+=r.fee
   }
  }
  const economics=assess(t,plan)
  const conversion=t.kind==='swap'?burden(t.message.buy,BigInt(t.message.executorFee),r.fee):null
  if(conversion){
   a.ok(conversion.contingentSurplus>=0n&&economics.bookSurplusBps>=0n&&economics.bookHeadroomUSDC>=0n)
   a.ok(economics.minimumTradeReserve<=(t.message.buy?t.s.x:t.s.y))
   a.equal(economics.hedgeConfirmed,false)
  }
  rows.push({kind:move.kind,economics,conversion,gasPayer:t.kind==='swap'?'executor':'LP',costWei:r.fee,
   lp:move.lp,reserveBase:move.dx,reserveUSD:move.dy,poolFeeUSDC:move.poolFee,
   executorWHYPE:move.executorW,executorUSDC:move.executorU,risk})
 }
 a.deepEqual(rows.map(x=>x.kind),['join','sell','buy','reverted','exit','exit'])
 a.equal(rows[0].lp+rows[4].lp+rows[5].lp,0n)
 a.ok(paid===sell+buy&&sell>0n&&buy>0n&&failed>0n)
 // The existing fixture executes equal opposite sizes. Reconcile the
 // token round trip and all LP cash, without treating it as a hedge fill.
 const trades=rows.slice(1,3)
 const sum=key=>trades[0][key]+trades[1][key]
 a.equal(sum('reserveBase'),0n)
 for(const key of ['reserveBase','reserveUSD']){
  a.equal(rows[0][key]+sum(key)+rows[4][key]+rows[5][key],0n)
 }
 const cycle={baseChangeWHYPE:sum('reserveBase'),cashChangeUSDC:sum('reserveUSD'),
  retainedLPFeeUSDC:sum('poolFeeUSDC'),hedgeConfirmed:false,
  exFeeChangeUSDC:sum('reserveUSD')-sum('poolFeeUSDC'),
  shortfallSides:trades.filter(v=>v.economics.hedgedCushionExFeeUSDC<0n).map(v=>v.kind),
  unconvertedNativeDebitWei:paid+failed,liveCredit:0}
 a.ok(cycle.exFeeChangeUSDC>=0n)
 console.log('ANVIL_CYCLE_2312A '+JSON.stringify({sizeWHYPE:trades[0].reserveBase,cycle,
  trades:trades.map(({economics,conversion})=>({economics,conversion}))},(_,v)=>typeof v==='bigint'?v.toString():v))
 a.deepEqual(cycle.shortfallSides,[])
 const report={cycle,cycleCostsCovered:null,scope:'ANVIL_ONLY',submissionEnabled:false,liveCredit:0,independentProviders:false,rows,
  sold:{creditWHYPE:credit[0],costWei:sell,conversionReserve:unwrap,realized:false},
  bought:{creditUSDC:credit[1],costWei:buy,batchRequired:batch,realized:false},
  failedWei:failed,executorNativeSpent:paid+failed}
 fs.writeFileSync(path.join(dir,'signed-coverage.json'),JSON.stringify(report,(_,v)=>typeof v==='bigint'?String(v):v,2)+'\n',{flag:'wx'})
 console.log('SEGREGATED_SIGNED ANVIL=1 ENTRY=1 SELL=1 BUY=1 REVERT=1 PARTIAL=1 FULL=1 SHORTFALL_VETO=6 REALIZED_CONVERSION=0 LIVE_CREDIT=0')
}
module.exports={verify}
