'use strict'
// Post-period audit only. No signer, calldata generation or transaction submission.
// A completed executor epoch is terminal: a payment changes its nonce and
// cannot be inserted into an open Price2312A history.
const {cap,recycle,unwrap}=require('../../live2311/cost-policy.cjs')
const {evidence}=require('./economy-settlement.cjs')
const {requirement}=require('../segregation.cjs')
const {isDeepStrictEqual:same}=require('node:util')
const ok=(v,c)=>{if(!v)throw Error(c)}
const integer=s=>{
 ok(typeof s==='string'&&/^(0|[1-9][0-9]{0,76})$/.test(s),'UNITS')
 return BigInt(s)
}
const max=(a,b)=>a>b?a:b
const up=(n,d)=>(n+d-1n)/d
const word=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/.test(x)&&BigInt(x)>0n
const exact=(x,s)=>ok(x&&same(Object.keys(x).sort(),s.split(' ').sort()),'STATEMENT')
const reserve=cap+recycle+unwrap
// Minimum opening resources to replay this *observed* sequence, including
// gas before the first recycle, no LP credit and full redemption exposure.
function resources(rows,trades,fills){
 ok(rows.length&&trades.length&&trades.length===fills.length,'PERIOD')
 let debit=0n,peak=0n,margin=0n,loss=0n,expense=0n
 for(const r of rows){
  ok(r.cost>0n&&r.dn===(r.kind==='unwrap'?-r.dw:0n)-r.cost,'GAS')
  peak=max(peak,debit+r.cost)
  debit-=r.dn
 }
 for(const [i,{ticket:t,plan:p}] of trades.entries()){
  const f=p.f,j=fills[i],r=requirement(f,t)
  const after=t.s.x+(t.message.buy?-f.pricedSize:f.pricedSize)
  const post=up(after*up(f.oracle*10050n,10000n)*
   (BigInt(f.marginBps)+BigInt(f.costBps)+BigInt(f.volatilityBps)),10n**22n)
  const before=integer(j.beforeUSDC),end=integer(j.afterUSDC)
  // Do not use any favorable cash changes to finance a later loss.
  loss+=max(0n,before-end)
  margin=max(margin,max(post,r.needed)+loss)
  expense+=integer(j.operatingUSDC)
 }
 return {lpWHYPE:trades[0].ticket.s.x,lpUSDC:trades[0].ticket.s.y,
  stressedHedgeCashUSDC:margin,externalOperationsUSDC:expense,
  executorFloorWei:reserve,executorWithBufferWei:reserve+peak}
}
// Conservative separation: each side funds its own realized conversion,
// payout gas and protected executor return. No dollar valuation of HYPE.
function allocation(inventory,executor,terms,actual,payment){
 ok(inventory.covered&&executor.covered&&executor.sides.length===2,'UNCOVERED')
 ok([terms,actual].every(x=>Array.isArray(x)&&x.length===2),'SIDES')
 let total=0n,gas=0n
 const legs=executor.sides.map((s,i)=>{
  const a=actual[i],t=terms[i]
  exact(t,'buy retainedWei returnUSDC')
  exact(a,'buy paidWei gasWei soldWei grossUSDC conversionUSDC externalUSDC conversionId')
  ok(a.buy===!!i&&s.buy===a.buy&&t.buy===a.buy&&word(a.conversionId),'SIDE')
  const keep=integer(t.retainedWei)*BigInt(s.settlements),reward=integer(t.returnUSDC)
  const paid=integer(a.paidWei),fee=integer(a.gasWei)
  ok(keep>0n&&reward>0n&&fee>0n&&paid>0n&&s.netWei>=keep+paid+fee,'EXECUTOR_FLOOR')
  ok(integer(a.soldWei)===paid,'UNCONVERTED')
  total+=paid;gas+=fee
  const trades=inventory.legs.filter(v=>v.buy===s.buy)
  ok(trades.length===s.settlements&&trades.length>0,'TRADES')
  // Never count the pool's spread as hedge income. Ignore profitable
  // basis and funding. Slippage is already in settled P&L; additionally
  // reserve adverse slippage as a conservative stress, not a cash fee.
  let debit=integer(a.externalUSDC)+integer(a.conversionUSDC),stress=0n
  for(const v of trades){
   debit+=v.feesUSDC+v.operatingUSDC+max(0n,-v.fundingUSDC)+max(0n,-v.realizedUSDC)
   stress+=max(0n,v.slippageUSDC)
  }
  const net=integer(a.grossUSDC)-debit
  ok(net>=reward+stress,'HEDGE_FLOOR')
  return {buy:a.buy,retainedWei:s.netWei-paid-fee,paidWei:paid,gasWei:fee,
   conservativeReturnUSDC:net,stressSurplusUSDC:net-stress-reward}
 })
 ok(actual[0].conversionId!==actual[1].conversionId&&payment.amount===total&&payment.gas===gas,'PAYMENT')
 return legs
}
async function finalizedPayment(rpc,c,last,proof){
 const [tx,r,final]=await Promise.all([rpc.getTransaction(proof.hash),rpc.getTransactionReceipt(proof.hash),rpc.getBlock('finalized')])
 ok(r.status===1&&tx.chainId===99901n&&tx.hash===proof.hash&&r.hash===tx.hash&&
  r.blockHash===proof.block&&tx.blockHash===r.blockHash&&tx.blockNumber===r.blockNumber&&
  r.blockNumber<=final.number&&r.blockNumber>last.height&&tx.from===c.executor&&r.from===tx.from&&
  tx.to===c.coverageBeneficiary&&r.to===tx.to&&tx.data==='0x'&&tx.value>0n&&r.fee>0n&&
  BigInt(tx.nonce)===last.nonce+1n&&r.logs.length===0,'PAYMENT_RECEIPT')
 const h=r.blockNumber
 const block=await rpc.getBlock(h)
 ok(block.hash===r.blockHash&&block.number===h,'PAYMENT_BLOCK')
 const balances=async a=>Promise.all([h-1,h].map(n=>rpc.getBalance(a,n)))
 const [payer,payee]=await Promise.all([balances(tx.from),balances(tx.to)])
 ok(payer[0]===last.native&&payer[0]-payer[1]===tx.value+r.fee&&payee[1]-payee[0]===tx.value&&
  payer[1]>=max(c.openingNative,reserve)&&await rpc.getCode(tx.to,h-1)==='0x'&&await rpc.getCode(tx.to,h)==='0x'&&
  (await rpc.getBlock(h)).hash===block.hash&&(await rpc.getBlock(last.height)).hash===last.block,'PAYMENT_BALANCE')
 ok(Number.isSafeInteger(block.timestamp)&&block.timestamp>0&&block.timestamp*1000>=last.at,'PAYMENT_TIME')
 return {amount:tx.value,gas:r.fee,hash:tx.hash,block:r.blockHash,at:block.timestamp*1000}
}
// Fit the hedge order, never the customer's amount, to the venue lot.
// The residual stays on the operator's separately collateralized book.
// This is capital sizing only; no fill, credit or route is inferred.
// Exact inversion of Inventory.quote at a specified size and VWAP.
// A negative rounding budget cannot be fixed with additional capital.
function bookScale(n,p,buy,risk){
 const W=10n**18n,D=10000n
 const value=n*p,nominal=buy?up(value,W):value/W
 if(!nominal)return null
 const bound=buy?value*10050n/(W*D):up(value*9950n,W*D)
 const slack=(buy?bound-nominal:nominal-bound)-up(nominal,1000n)
 if(slack<=0n)return null
 const rounded=slack*D/nominal,headroom=(rounded<39n?rounded:39n)-risk
 if(headroom<=0n)return null
 return up(100n*n,headroom)
}
function inventoryPlan(input){
 const {stepWHYPE,minNotionalUSDC,bidUSDC,askUSDC,inventoryWHYPE,depthWHYPE,
  volatilityBps,costBps,marginBps,takerPpm,fundingPpm,slippagePpm,
  conversionUSDC,operationsUSDC,returnUSDC,seedCashUSDC}=input
 const W=10n**18n
 ok([stepWHYPE,minNotionalUSDC,bidUSDC,askUSDC,depthWHYPE,marginBps,
  returnUSDC].every(v=>typeof v==='bigint'&&v>0n)&&
  [volatilityBps,costBps,takerPpm,fundingPpm,slippagePpm,conversionUSDC,operationsUSDC,inventoryWHYPE,seedCashUSDC]
   .every(v=>typeof v==='bigint'&&v>=0n)&&W%stepWHYPE===0n&&bidUSDC<=askUSDC&&
   marginBps<=10000n&&costBps>0n&&costBps+volatilityBps<39n&&takerPpm<1000000n,'PARAMETERS')
 const {oracleUSDC,buyRunWHYPE,sellRunWHYPE}=input
 ok([oracleUSDC,buyRunWHYPE,sellRunWHYPE].every(v=>typeof v==='bigint'&&v>0n)&&
  bidUSDC*10000n>=oracleUSDC*9950n&&askUSDC*10000n<=oracleUSDC*10050n&&
  /^10*$/.test(stepWHYPE.toString()),'ENVELOPE')
 // Size at the lowest whole micro-USDC price in the approved band.
 // A lot barely valid at the current bid can fail before placement.
 const lotPrice=up(oracleUSDC*9950n,10000n)
 const lot=up(minNotionalUSDC*W,lotPrice*stepWHYPE)*stepWHYPE
 // Plan against a full unilateral run, in either direction. The operator
 // hedges a whole lot. Only liquid spot above that lot supports buys.
 const units=max(lot,up(inventoryWHYPE,stepWHYPE)*stepWHYPE)
 const risk=costBps+volatilityBps
 const sale=bookScale(sellRunWHYPE,bidUSDC,false,risk)
 const purchase=bookScale(buyRunWHYPE,askUSDC,true,risk)
 // An impossible side has no finite required scale. Preserve the seed
 // envelope for the other side but never report bilateral sufficiency.
 const minBase=max(units+buyRunWHYPE,purchase??0n)
 const minCash=max(up((sale??0n)*bidUSDC,W),up(sellRunWHYPE*bidUSDC,W)+1n)
 let base=max(minBase,up(minCash*W,oracleUSDC))
 let cash=up(base*oracleUSDC,W)
 // Round-up of seed USDC can produce adverse buy skew. At equal
 // notional or above, a new seed never produces adverse sell skew.
 const tilt=()=>up((cash*W-base*oracleUSDC)*10000n/(cash*W+base*oracleUSDC)*20n,10000n)
 if(tilt()>0n&&purchase){
  const protectedScale=bookScale(buyRunWHYPE,askUSDC,true,risk+tilt())
  if(protectedScale!==null)base=max(base,protectedScale)
  else base=max(base,up(10000n*W,oracleUSDC))
  cash=up(base*oracleUSDC,W)
 }
 const buy=bookScale(buyRunWHYPE,askUSDC,true,risk+tilt())
 const both=buy!==null&&sale!==null&&base>=buy&&cash*W/bidUSDC>=sale
 const peak=base+sellRunWHYPE
 const price=up(oracleUSDC*10050n,10000n)
 const principal=up(price*units,W)
 const residual=up((peak-units)*price,W)
 const margin=up(peak*price*(marginBps+costBps+volatilityBps),W*10000n)
 const fees=2n*up(principal*takerPpm,1000000n)
 const funding=up(principal*fundingPpm,1000000n)
 const execution=2n*up(principal*slippagePpm,1000000n)+up((askUSDC-bidUSDC)*units,W)
 const perSide=up(fees+funding+execution,2n)
 const expenses=2n*perSide+conversionUSDC+operationsUSDC
 // The first deposit cannot assume a short already exists. Reserve the
 // unhedged notional separately until a filled hedge is independently seen.
 const entryMargin=up(base*price*(marginBps+risk),W*10000n)
 const entryBacking=up(base*price,W)
 const entry=entryMargin+entryBacking,live=margin+residual
 // Seed rounding, realized costs and side-specific book/impact still
 // require an actual signed review. This is a capital envelope only.
 return {hedgeLotPriceUSDC:lotPrice,minimumHedgeWHYPE:lot,coveredLotWHYPE:units,extraInventoryWHYPE:base-inventoryWHYPE,
  lpBaseWHYPE:base,lpCashUSDC:cash,seedShortfallUSDC:max(0n,cash-seedCashUSDC),
  buyRunWHYPE,sellRunWHYPE,peakSpotWHYPE:peak,residualBackingUSDC:residual,
  hedgeMarginUSDC:margin,openingAndClosingFeesUSDC:fees,adverseFundingUSDC:funding,
  executionStressUSDC:execution,deskSetupPerSideUSDC:perSide,operatingBudgetUSDC:expenses,
  entryMarginUSDC:entryMargin,entryBackingUSDC:entryBacking,entryProtectedUSDC:entry,
  runningProtectedUSDC:live,operatorCashUSDC:max(entry,live)+expenses,
  buyMinimumScaleWHYPE:buy,sellMinimumScaleWHYPE:sale,roundedBandFits:both,
  minimumDeskReturnUSDC:2n*returnUSDC,breakEvenWithReturnUSDC:expenses+2n*returnUSDC,
  depthSufficient:both&&max(peak,max(buy,sale))<=depthWHYPE,
  seedRepresentable:cash*W*10000n<=base*oracleUSDC*10050n&&peak<2n**128n&&cash<2n**128n,
  executorContinuityWei:reserve,executable:false,previouslyCovered:false}
}
// Both independent accounting journals must include matching final cash
// movements. A native transfer is not proof of its subsequent conversion.
function cashEvidence(c,statement,record,paidAt,inventory){
 const proof=record.desk
 exact(proof,'account openingUSDC spentUSDC closingUSDC orders receipts reimbursements hedgeRestorations')
 ok(proof.account===c.operationsAccount&&integer(proof.openingUSDC)===integer(c.coverageOperationsUSDC)&&
  integer(proof.openingUSDC)===integer(proof.closingUSDC)+integer(proof.spentUSDC),'DESK')
 const seen=new Set([statement.closingAnchor,record.hash,...statement.receipts.map(x=>x.hash)])
 for(const j of statement.fills){
  seen.add(j.anchor);seen.add(j.digest);seen.add(j.hash)
  for(const f of j.fills)seen.add(f.id)
 }
 function once(id){ok(word(id)&&!seen.has(id),'DUPLICATE');seen.add(id)}
 const groups=statement.fills.filter(j=>j.fills.length)
 ok(proof.orders.length===groups.length&&proof.receipts.length===2&&record.allocations.length===2,'RECORDS')
 for(const [i,j] of groups.entries()){
  const row=proof.orders[i]
  exact(row,'orderId hash fills')
  once(row.orderId)
  ok(row.hash===j.hash&&same(row.fills,j.fills.map(x=>x.id)),'ORDER_LINK')
 }
 let spent=statement.fills.reduce((n,j)=>n+integer(j.operatingUSDC),0n)
 for(const [i,p] of proof.receipts.entries()){
  exact(p,'buy beneficiary conversionId paidWei grossUSDC conversionUSDC beforeUSDC afterUSDC anchor at finalized')
  const x=record.allocations[i]
  once(p.anchor);once(p.conversionId)
  ok(Number.isSafeInteger(p.at)&&p.at>=paidAt&&p.finalized===true&&p.buy===!!i&&
   p.beneficiary===record.beneficiary&&p.buy===x.buy&&p.conversionId===x.conversionId&&p.paidWei===x.paidWei&&
   p.grossUSDC===x.grossUSDC&&p.conversionUSDC===x.conversionUSDC&&
   integer(p.afterUSDC)>integer(p.beforeUSDC)&&
   integer(p.afterUSDC)-integer(p.beforeUSDC)===integer(p.grossUSDC)-integer(p.conversionUSDC),'RECEIVED')
  if(i)ok(p.at>proof.receipts[0].at&&p.beforeUSDC===proof.receipts[0].afterUSDC,'CASH_GAP')
  spent+=integer(x.externalUSDC)
 }
 ok(spent===integer(proof.spentUSDC),'OPERATING_COSTS')
 // Converting the payout does not replenish an independent operating account.
 // Prove every debit was repaid before reporting a self-financed cycle.
 const paid=proof.reimbursements,legs=inventory.legs
 ok(Array.isArray(paid)&&paid.length===2&&legs.length===statement.fills.length&&
  legs.every((l,i)=>typeof l.buy==='boolean'&&l.operatingUSDC===integer(statement.fills[i].operatingUSDC)),'REIMBURSEMENTS')
 const initial=integer(proof.receipts[0].beforeUSDC),received=integer(proof.receipts[1].afterUSDC)
 let receiver=received,desk=integer(proof.closingUSDC),at=proof.receipts[1].at
 const fees=[],retained=[]
 for(const [i,v] of paid.entries()){
  const x=record.allocations[i]
  const debit=legs.filter(l=>l.buy===!!i).reduce((n,l)=>n+l.operatingUSDC,integer(x.externalUSDC))
  const gross=integer(x.grossUSDC)-integer(x.conversionUSDC)
  if(!debit){
   ok(v===null,'UNEXPECTED_TRANSFER')
   fees.push(0n);retained.push(gross)
   continue
  }
  ok(v&&typeof v==='object','REIMBURSEMENT')
  exact(v,'buy id conversionId payer payee amountUSDC feeUSDC payerBeforeUSDC payerAfterUSDC payeeBeforeUSDC payeeAfterUSDC at finalized')
  once(v.id)
  const fee=integer(v.feeUSDC)
  ok(v.finalized===true&&Number.isSafeInteger(v.at)&&v.at>at&&v.buy===!!i&&
   v.conversionId===x.conversionId&&v.payer===record.beneficiary&&v.payee===proof.account&&
   v.payer!==v.payee&&integer(v.amountUSDC)===debit&&gross>debit+fee&&
   integer(v.payerBeforeUSDC)===receiver&&integer(v.payeeBeforeUSDC)===desk,'REIMBURSEMENT')
  receiver-=debit+fee;desk+=debit;at=v.at
  fees.push(fee);retained.push(gross-debit-fee)
  ok(integer(v.payerAfterUSDC)===receiver&&integer(v.payeeAfterUSDC)===desk,'REIMBURSEMENT_BALANCE')
 }
 // Restore actual hedge debits in a separate account, without relying on
 // positive carry or the next customer's flow. Do not debit realized losses
 // twice: allocation already charges them; only the transfer fee is new.
 const restore=proof.hedgeRestorations
 const start=integer(statement.fills[0].beforeUSDC)
 let hedge=integer(statement.fills.at(-1).afterUSDC)
 ok(hedge-start===inventory.hedgeCashChangeUSDC&&Array.isArray(restore)&&restore.length===2,'HEDGE_CLOSE')
 for(const [i,v] of restore.entries()){
  const debit=legs.filter(l=>l.buy===!!i).reduce((n,l)=>n+l.feesUSDC+
   max(0n,-l.fundingUSDC)+max(0n,-l.realizedUSDC),0n)
  if(!debit){ok(v===null,'UNEXPECTED_RESTORATION');continue}
  ok(v&&typeof v==='object','HEDGE_RESTORATION')
  exact(v,'buy id conversionId payer payee amountUSDC feeUSDC payerBeforeUSDC payerAfterUSDC payeeBeforeUSDC payeeAfterUSDC at finalized')
  once(v.id)
  const fee=integer(v.feeUSDC)
  ok(v.finalized===true&&Number.isSafeInteger(v.at)&&v.at>at&&v.buy===!!i&&
   v.conversionId===record.allocations[i].conversionId&&v.payer===record.beneficiary&&
   v.payee===c.hedge&&v.payer!==v.payee&&v.payee!==proof.account&&integer(v.amountUSDC)===debit&&
   retained[i]>debit+fee&&integer(v.payerBeforeUSDC)===receiver&&integer(v.payeeBeforeUSDC)===hedge,
   'HEDGE_RESTORATION')
  receiver-=debit+fee;hedge+=debit;at=v.at
  fees[i]+=fee;retained[i]-=debit+fee
  ok(integer(v.payerAfterUSDC)===receiver&&integer(v.payeeAfterUSDC)===hedge,'HEDGE_RESTORATION_BALANCE')
 }
 ok(hedge>=start,'HEDGE_PRINCIPAL')
 ok(desk===integer(proof.openingUSDC)&&receiver-initial===retained[0]+retained[1]&&
  receiver>initial,'OPERATING_CONTINUITY')
 return {spentUSDC:spent,remainingUSDC:desk,proceedsUSDC:received-initial,
  restoredHedgeUSDC:hedge,beneficiaryChangeUSDC:receiver-initial,reimbursementFeesUSDC:fees,retainedAfterReimbursementUSDC:retained}
}
// Alternative, separately contracted source. No credit for forecast
// funding, LP returns, unrealized gains or a later customer order.
function earnedCarry(c,statement,inventory,executor,record,capital){
 exact(record,'chain market mandate closingAnchor beneficiary entitlement paidAt beforeUSDC afterUSDC operationsAccount openingDeskUSDC closingDeskUSDC openingBeneficiaryUSDC closingBeneficiaryUSDC funding transfers')
 ok(record.chain===99901&&record.market===c.market&&record.mandate===c.mandate&&
  record.closingAnchor===statement.closingAnchor&&record.beneficiary===c.coverageBeneficiary&&
  record.operationsAccount===c.operationsAccount&&record.operationsAccount!==record.beneficiary&&
  word(c.carryEntitlement)&&record.entitlement===c.carryEntitlement&&
  inventory.method==='PREFUNDED_CLOSED_INVENTORY'&&inventory.covered&&executor.covered&&
  inventory.legs.every(l=>l.actualExternalFills===0&&l.realizedUSDC===0n)&&
  executor.sides.length===2&&record.transfers.length===2&&c.coverageTerms.length===2,'CARRY_SCOPE')
 const last=statement.fills.at(-1),before=integer(record.beforeUSDC),after=integer(record.afterUSDC)
 const start=integer(statement.fills[0].beforeUSDC)
 ok(Number.isSafeInteger(record.paidAt)&&record.paidAt>last.at&&before===integer(last.afterUSDC)&&
  before===start+inventory.hedgeCashChangeUSDC&&after>=max(start,capital.stressedHedgeCashUSDC),'PROTECTED_CASH')
 let total=0n,desk=0n,spent=0n
 const ids=new Set([record.entitlement,statement.closingAnchor,...statement.fills.flatMap(x=>[x.anchor,x.hash,x.digest]),
  ...statement.receipts.map(x=>x.hash)])
 ok(record.funding.length===inventory.legs.length&&inventory.legs.length===statement.fills.length,'CARRY_ROWS')
 for(const [i,r] of record.funding.entries()){
  const row=statement.fills[i],value=inventory.legs[i].fundingUSDC
  if(value===0n){ok(r===null,'ZERO_FUNDING');continue}
  exact(r,'id hedge swap at amountUSDC finalized')
  ok(word(r.id)&&!ids.has(r.id)&&r.hedge===c.hedge&&r.swap===row.hash&&r.finalized===true&&
   Number.isSafeInteger(r.at)&&r.at>0&&r.at<=row.at&&(!i||r.at>statement.fills[i-1].at)&&
   r.amountUSDC===String(value)&&BigInt(row.fundingUSDC)===value,'FUNDING_RECEIPT')
  ids.add(r.id)
 }
 const sides=record.transfers.map((t,i)=>{
  exact(t,'buy id payer payee finalized amountUSDC feeUSDC externalUSDC costAccount costId reimbursedUSDC')
  const e=executor.sides[i],term=c.coverageTerms[i]
  exact(term,'buy retainedWei returnUSDC')
  const legs=inventory.legs.filter(x=>x.buy===!!i)
  const keep=integer(term.retainedWei)*BigInt(e.settlements),reward=integer(term.returnUSDC)
  ok(t.buy===!!i&&e.buy===t.buy&&term.buy===t.buy&&keep>0n&&reward>0n&&e.netWei>=keep&&
   legs.length>0&&legs.length===e.settlements&&word(t.id)&&!ids.has(t.id)&&t.finalized===true,'CARRY_LEG')
  ids.add(t.id)
  ok(word(t.costId)&&!ids.has(t.costId)&&t.payer===c.hedge&&t.payee===record.beneficiary&&
   t.costAccount===c.operationsAccount,'CARRY_ACCOUNTS')
  ids.add(t.costId)
  const earned=legs.reduce((n,x)=>n+x.fundingUSDC,0n)
  const costs=legs.reduce((n,x)=>n+x.operatingUSDC,integer(t.externalUSDC))
  const paid=integer(t.amountUSDC),fee=integer(t.feeUSDC)
  ok(integer(t.externalUSDC)>=inventory.deskCostPerSideUSDC&&earned>=paid+fee+costs&&
    integer(t.reimbursedUSDC)===costs&&paid>=reward,'CARRY_DEFICIT')
  total+=paid+fee+costs;desk+=paid;spent+=costs
  return {buy:t.buy,retainedWei:e.netWei,netFundingUSDC:earned,paidUSDC:paid,deskNetUSDC:paid,reimbursedUSDC:costs}
 })
 ok(before-after===total&&integer(record.openingDeskUSDC)===integer(c.coverageOperationsUSDC)&&
  integer(record.openingDeskUSDC)>=spent&&integer(record.closingDeskUSDC)===integer(record.openingDeskUSDC)&&
  integer(record.closingBeneficiaryUSDC)===integer(record.openingBeneficiaryUSDC)+desk,'CARRY_PAYMENT')
 return {scope:'REALIZED_FUNDING_ONLY',sides,externallyAttested:true,authorization:false}
}
async function audit(c,routes,rows,statement,inventory,executor,raw,capital){
 const E=require('../../../vault/node_modules/ethers')
 const legacy=require('../../live239/release.json')
 const who=E.getAddress(c.coverageBeneficiary)
 ok(who===c.coverageBeneficiary&&![E.ZeroAddress,c.executor,c.pool,c.owner,c.hedge,c.guardian,
  c.base,c.usd,c.conversionTarget,...c.observers,...c.excluded,legacy.executor,legacy.amm,
  legacy.router,legacy.proofs,legacy.implementation,legacy.mandate].map(E.getAddress).includes(who),'BENEFICIARY')
 ok(Array.isArray(c.coveragePins)&&c.coveragePins.every(x=>!c.cyclePins.includes(x)),'SOURCE_REUSE')
 const record=evidence(c.coveragePins,raw)
 const last=rows.at(-1)
 ok(last.block===record.closingAnchor&&routes.length===2&&
  c.openingNative>=capital.executorWithBufferWei&&
  integer(statement.fills[0].beforeUSDC)>=capital.stressedHedgeCashUSDC,'CAPITAL')
 const account=E.getAddress(c.operationsAccount)
 ok(account===c.operationsAccount&&![who,E.ZeroAddress,c.executor,c.pool,c.owner,c.hedge,c.guardian,
  c.base,c.usd,c.conversionTarget,...c.observers,...c.excluded,legacy.executor,legacy.amm,
  legacy.router,legacy.proofs,legacy.implementation,legacy.mandate].map(E.getAddress).includes(account),'OPERATIONS')
 if(c.coverageSource==='REALIZED_FUNDING_ONLY'){
  const settlements=rows.filter(x=>x.kind==='settle')
  ok(record.paidAt>last.at&&record.funding.length===settlements.length&&
   record.funding.every((r,i)=>r===null||r.at>=settlements[i].at),'CARRY_TIMING')
  return earnedCarry(c,statement,inventory,executor,record,capital)
 }
 ok(c.coverageSource==='CONVERTED_EXECUTOR_SURPLUS','COVERAGE_SOURCE')
 exact(record,'chain market mandate closingAnchor beneficiary hash block allocations desk')
 ok(record.chain===99901&&record.market===c.market&&record.mandate===c.mandate&&
  record.closingAnchor===statement.closingAnchor&&record.beneficiary===who&&
  word(record.hash)&&word(record.block)&&!rows.some(x=>x.hash===record.hash),'PAYMENT_SCOPE')
 // A partial fill is not a separate order. Establish the venue lot
 // against each independently reconciled order, never the customer input.
 const step=integer(c.hedgeStepWHYPE),minimum=integer(c.hedgeMinimumUSDC)
 ok(step>0n&&/^10*$/.test(String(step))&&10n**18n%step===0n&&minimum>0n,'LOT_POLICY')
 if(inventory.method==='PREFUNDED_CLOSED_INVENTORY'){
  ok(statement.fills.every(x=>x.fills.length===0)&&record.allocations.every(x=>
    integer(x.externalUSDC)>=inventory.deskCostPerSideUSDC),'INVENTORY_COST')
 }else for(const leg of statement.fills){
  let notional=0n
  for(const fill of leg.fills){
   const size=BigInt(fill.qty)
   ok(size!==0n&&size%step===0n,'LOT_PRECISION')
   notional+=(size<0n?-size:size)*integer(fill.price)
  }
  ok(notional>=minimum*10n**18n,'AGGREGATED_ORDER_UNPROVEN')
 }
 const totalCosts=record.allocations.reduce((v,x)=>v+integer(x.externalUSDC),0n)
 ok(integer(c.coverageOperationsUSDC)>=capital.externalOperationsUSDC+totalCosts,'OPERATING_CAPITAL')
 const [a,b]=await Promise.all(routes.map(({rpc})=>finalizedPayment(rpc,c,last,record)))
 ok(same(a,b),'PAYMENT_CONFLICT')
 const cash=cashEvidence(c,statement,record,a.at,inventory)
 // The beneficiary, not the LP or executor reserve, bears the transfer fee.
 const costs=record.allocations.map((x,i)=>({...x,
  externalUSDC:String(integer(x.externalUSDC)+cash.reimbursementFeesUSDC[i])}))
 return {scope:'TERMINAL_EPOCH_ONLY',payment:a,cash,
  sides:allocation(inventory,executor,c.coverageTerms,costs,a),
  externallyAttestedConversion:true,independentlyPriced:false,authorization:false}
}
module.exports={cashEvidence,earnedCarry,inventoryPlan,resources,allocation,finalizedPayment,audit}
