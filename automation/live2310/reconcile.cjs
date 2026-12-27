'use strict'
// Read-only reconciliation of the existing receipts. Never used to construct
// a quote or authorize a payout. All balances are expressed in token units.
const fs=require('node:fs'),a=require('node:assert/strict')
const root=process.argv[2]
const load=f=>JSON.parse(fs.readFileSync(root+'/'+f))
const {tx,executor,identity,chain,final}=load('onchain/check2310.json')
const e=load('evidence.json')
const h=e.historical
a.equal(chain,99901)
a.deepEqual(identity.codes,e.identities)
a.equal(tx.stage,'FINALIZED')
a.equal(tx.status,1);a.equal(tx.events.proofCount,4)
a(final.number>=tx.block.number)
a.equal(h.length,2)
a.equal(new Set(h.map(x=>x.hash).concat(tx.hash)).size,3)
a.equal(tx.hash,e.observed.PURCHASE.hash)
a.equal(tx.before.executor.native,e.previous.nativeWei)
a.equal(tx.before.executor.nonce,'2')
a.equal(tx.after.executor.nonce,'3')
a.deepEqual(tx.after.executor,executor.balance)
a.equal(BigInt(tx.ammNet)+BigInt(tx.poolFee)+BigInt(tx.executorFee),BigInt(tx.debit))
a.equal(BigInt(tx.signedLimit)-BigInt(tx.refund),BigInt(tx.debit))
const native=4000000000000000n,ceiling=1420000n*507000000n
const cost=h.reduce((n,x)=>n+BigInt(x.cost),BigInt(tx.feeWei))
a.equal(native-cost,BigInt(executor.balance.native))
a.equal(BigInt(h[0].executorFee),BigInt(executor.balance.whype))
a.equal(BigInt(h[1].executorFee)+BigInt(tx.executorFee),BigInt(executor.balance.usdc))
a.equal(BigInt(executor.balance.native)/ceiling,3n)
a.equal(tx.feeWei,String(BigInt(tx.gas)*BigInt(tx.gasPrice)))
const share=(n,d)=>(n*10000n+d/2n)/d
const ceil=(n,d)=>(n+d-1n)/d
const recycle={floorBase:3800000000000000n,gasCap:840000000000000n,threshold:320000n}
const netFloor=recycle.floorBase-recycle.gasCap
const coverage=gasWei=>ceil(gasWei*recycle.threshold,netFloor)
const estimate=BigInt(e.publicQuote.estimatedGasWei[1])
const output={unit:'wei / USDC6 / bps',hash:tx.hash,
 gasSpentWei:cost,nativeWei:native-cost,remainingWorstCaseSettlements:(native-cost)/ceiling,
 missingForBatch:recycle.threshold-BigInt(executor.balance.usdc),chargedUSDC6:tx.executorFee,
 percentageBps:share(BigInt(tx.executorFee),BigInt(tx.debit)),
 gasAtTradePriceUSDC6Ceil:tx.gasAtTradePriceUSDC6Ceil,
 currentIndicativeBuyGasWei:estimate,
 minimumBuyFeeAtBatchFloorUSDC6:coverage(estimate),
 retrospectiveFloorAtActualGasUSDC6:coverage(BigInt(tx.feeWei)),
 historicalLimit:tx.gasLimit,historicalUsed:tx.gas,gasUsageBps:share(BigInt(tx.gas),BigInt(tx.gasLimit)),
 caveat:'Batch floor requires future liquidity, approvals and safe conversion. The retrospective value is not an offer. Tokens are not native gas.'}
const text=JSON.stringify(output,(k,v)=>typeof v==='bigint'?v.toString():v,2)
fs.writeFileSync(root+'/economics.json',text+'\n')
console.log(text)
