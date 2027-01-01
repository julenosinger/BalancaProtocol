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
  const keep=integer(t.retainedWei),reward=integer(t.returnUSDC)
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
 return {amount:tx.value,gas:r.fee,hash:tx.hash,block:r.blockHash}
}
// Fit the hedge order, never the customer's amount, to the venue lot.
// The residual stays on the operator's separately collateralized book.
// This is capital sizing only; no fill, credit or route is inferred.
function inventoryPlan(input){
 const {stepWHYPE,minNotionalUSDC,bidUSDC,askUSDC,inventoryWHYPE,depthWHYPE,
  volatilityBps,costBps,marginBps,takerPpm,fundingPpm,slippagePpm,
  conversionUSDC,operationsUSDC,returnUSDC,seedCashUSDC}=input
 const W=10n**18n
 ok([stepWHYPE,minNotionalUSDC,bidUSDC,askUSDC,inventoryWHYPE,depthWHYPE,marginBps,
  returnUSDC,seedCashUSDC].every(v=>typeof v==='bigint'&&v>0n)&&
  [volatilityBps,costBps,takerPpm,fundingPpm,slippagePpm,conversionUSDC,operationsUSDC]
   .every(v=>typeof v==='bigint'&&v>=0n)&&W%stepWHYPE===0n&&bidUSDC<=askUSDC&&
   marginBps<=10000n&&costBps+volatilityBps<39n&&takerPpm<1000000n,'PARAMETERS')
 const lot=up(minNotionalUSDC*W,bidUSDC*stepWHYPE)*stepWHYPE
 const units=max(lot,up(inventoryWHYPE,stepWHYPE)*stepWHYPE)
 const price=up(askUSDC*10050n,10000n)
 const principal=up(price*units,W)
 const margin=up(principal*(marginBps+costBps+volatilityBps),10000n)
 const fees=2n*up(principal*takerPpm,1000000n)
 const funding=up(principal*fundingPpm,1000000n)
 const execution=2n*up(principal*slippagePpm,1000000n)+up((askUSDC-bidUSDC)*units,W)
 const expenses=fees+funding+execution+conversionUSDC+operationsUSDC
 return {minimumHedgeWHYPE:lot,coveredLotWHYPE:units,extraInventoryWHYPE:units-inventoryWHYPE,
  lpBaseWHYPE:inventoryWHYPE,lpCashUSDC:seedCashUSDC,
  hedgeMarginUSDC:margin,openingAndClosingFeesUSDC:fees,adverseFundingUSDC:funding,
  executionStressUSDC:execution,operatorCashUSDC:margin+expenses,breakEvenWithReturnUSDC:expenses+returnUSDC,
  depthSufficient:units<=depthWHYPE,executable:false,previouslyCovered:false}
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
 exact(record,'chain market mandate closingAnchor beneficiary hash block allocations')
 ok(record.chain===99901&&record.market===c.market&&record.mandate===c.mandate&&
  record.closingAnchor===statement.closingAnchor&&record.beneficiary===who&&
  word(record.hash)&&word(record.block)&&!rows.some(x=>x.hash===record.hash),'PAYMENT_SCOPE')
 const last=rows.at(-1)
 ok(last.block===record.closingAnchor&&routes.length===2&&
  c.openingNative>=capital.executorWithBufferWei&&
  integer(statement.fills[0].beforeUSDC)>=capital.stressedHedgeCashUSDC,'CAPITAL')
 // A partial fill is not a separate order. Establish the venue lot
 // against each independently reconciled order, never the customer input.
 const step=integer(c.hedgeStepWHYPE),minimum=integer(c.hedgeMinimumUSDC)
 ok(step>0n&&10n**18n%step===0n&&minimum>0n,'LOT_POLICY')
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
 return {scope:'TERMINAL_EPOCH_ONLY',payment:a,
  sides:allocation(inventory,executor,c.coverageTerms,record.allocations,a),
  externallyAttestedConversion:true,independentlyPriced:false,authorization:false}
}
module.exports={inventoryPlan,resources,allocation,finalizedPayment,audit}
