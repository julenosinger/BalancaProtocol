'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {allocation,finalizedPayment,resources}=require('./coverage-close.cjs')
const {cap,recycle,unwrap}=require('../../live2311/cost-policy.cjs')
const reserve=cap+recycle+unwrap
const word=n=>'0x'+String(n).padStart(64,'0')
test('only converted excess pays the coverage desk after cost and separate positive returns',()=>{
 const sides=[false,true]
 const inventory={covered:true,legs:sides.map(buy=>({buy,feesUSDC:3n,operatingUSDC:2n,
  fundingUSDC:-1n,realizedUSDC:9n,slippageUSDC:2n}))}
 const executor={covered:true,sides:sides.map(buy=>({buy,netWei:19n,settlements:1}))}
 const terms=sides.map(buy=>({buy,retainedWei:'6',returnUSDC:'4'}))
 const x=sides.map(buy=>({buy,paidWei:'11',soldWei:'11',gasWei:'2',externalUSDC:'1',
   conversionId:word(1+Number(buy)),grossUSDC:'14',conversionUSDC:'1'}))
 const run=()=>allocation(inventory,executor,terms,x,{amount:22n,gas:4n})
 a.equal(run()[1].stressSurplusUSDC,0n)
 for(const [obj,k,v] of [[inventory,'covered',false],[executor.sides[0],'netWei',18n],
  [x[0],'conversionId',word(2)],[terms[1],'retainedWei','0'],[terms[0],'returnUSDC','0'],
  [x[0],'grossUSDC','13'],[x[1],'soldWei','10'],[x[0],'gasWei','1'],
  [inventory.legs[0],'realizedUSDC',-1n],[x[1],'externalUSDC','2']]){
   const prev=obj[k];obj[k]=v;a.throws(run);obj[k]=prev
 }
})
test('terminal compensation must be finalized from executor excess with exact beneficiary deltas',async()=>{
 const c={executor:'payer',coverageBeneficiary:'desk',openingNative:reserve}
 const last={at:4000,height:4,block:word(4),native:reserve+14n,nonce:7n}
 const proof={hash:word(60),block:word(6)}
 const tx={hash:proof.hash,blockHash:proof.block,blockNumber:6,chainId:99901n,nonce:8,
  data:'0x',value:11n,from:c.executor,to:c.coverageBeneficiary}
 const rpc={getTransaction:async()=>tx,getTransactionReceipt:async()=>({...tx,status:1,fee:2n,logs:[]}),
  getBlock:async n=>({timestamp:6,number:n==='finalized'?7:n,hash:word(n)}),getCode:async()=>'0x',
  getBalance:async(addr,n)=>addr==='payer'?last.native-(n===6?13n:0n):n===6?11n:0n}
 const run=()=>finalizedPayment(rpc,c,last,proof)
 a.equal((await run()).amount,11n)
 tx.nonce++;await a.rejects(run,/PAYMENT_RECEIPT/);tx.nonce--
 tx.value++;await a.rejects(run,/PAYMENT_BALANCE/);tx.value--
 last.native-=2n;await a.rejects(run,/PAYMENT_BALANCE/)
})
test('operating reserve must cover gas before unwrap while hedge stress and LP capital stay separate',()=>{
 const f={sourceChain:999,asset:159,infoPosition:-100n,readPosition:-100n,openOrders:0n,marginBps:2000,
  costBps:1,volatilityBps:1,oracle:1000000n,freeInfo:100n,freeRead:100n,bidDepth:500n,askDepth:500n,hedgeDepth:500n,pricedSize:5n}
 const ticket={kind:'swap',s:{x:100n,y:100n},message:{size:5n,buy:false,executorFee:1n},q:{input:5n,output:2n},total:6n}
 const x=resources([{kind:'settle',cost:3n,dn:-3n},{kind:'unwrap',cost:4n,dn:40n,dw:-44n}],
  [{ticket,plan:{f}}],[{beforeUSDC:'90',afterUSDC:'87',operatingUSDC:'1'}])
 a.equal(x.executorWithBufferWei,reserve+7n)
 a.equal(x.stressedHedgeCashUSDC,4n)
 a.equal(x.lpWHYPE,100n)
})

test('a displayed lot scenario separates the initial exposure from the actual post-fill residual',()=>{
 const {bootstrap,envelope}=require('./economy-stress.cjs')
 const W=10n**18n,price=67n*W,n=W/500n
 const tape={external:{oracle:price},book:{bids:[{price,size:101n*W/100n}],asks:[{price,size:2n*W}]}}
 const sides=[false,true].map(buy=>({dynamic:envelope(tape,buy,n)}))
 const b=bootstrap(tape,n,sides)
 a.equal(b.lowUSDC,66665000n)
 a.equal(b.coveredLotTargetWHYPE,16n*W/100n)
 a.equal((b.coveredLotTargetWHYPE-b.displayedStepWHYPE)*b.lowUSDC/W,9999750n)
 a.ok(b.coveredLotTargetWHYPE*b.lowUSDC>=b.assumedMinimumUSDC*W)
 a.equal(b.lpBaseWHYPE,162n*W/1000n)
 a.equal(b.openingUnhedgedBackingUSDC,10908270n)
 a.equal(b.runningResidualBackingUSDC,269340n)
 a.equal(b.openingAndClosingTakerUSDC,9698n)
 a.equal(b.operatorTotalUSDC,null);a.equal(b.approved,false)
 a.equal(bootstrap(tape,n,[sides[0],{error:'NO_BOOK'}]).scope,'NO_BILATERAL_BOOK')
})
test('hedge lot rounding does not change user size, assume liquidity or credit new inventory',()=>{
 const {inventoryPlan}=require('./coverage-close.cjs')
 const args={stepWHYPE:10n**16n,minNotionalUSDC:10000000n,bidUSDC:67000000n,askUSDC:67000000n,
  inventoryWHYPE:10n**15n,depthWHYPE:10n**17n,marginBps:2000n,volatilityBps:2n,costBps:1n,
  takerPpm:450n,fundingPpm:10n,slippagePpm:20n,conversionUSDC:1n,operationsUSDC:2n,returnUSDC:1n,
  oracleUSDC:67000000n,buyRunWHYPE:10n**15n,sellRunWHYPE:10n**15n,seedCashUSDC:67000n}
 const x=inventoryPlan(args)
 a.equal(x.coveredLotWHYPE,16n*10n**16n)
 a.ok(x.coveredLotWHYPE*x.hedgeLotPriceUSDC>=args.minNotionalUSDC*10n**18n)
 a.ok((x.coveredLotWHYPE-args.stepWHYPE)*x.hedgeLotPriceUSDC<args.minNotionalUSDC*10n**18n)
 a.equal(x.extraInventoryWHYPE+args.inventoryWHYPE,x.lpBaseWHYPE)
 a.equal(x.lpBaseWHYPE-x.buyRunWHYPE,x.coveredLotWHYPE)
 a.equal(x.lpCashUSDC,10787000n)
 a.equal(x.seedShortfallUSDC,10720000n)
 a.equal(x.residualBackingUSDC,134670n)
 a.equal(x.depthSufficient,false)
 a.equal(x.executable,false)
 a.equal(x.runningProtectedUSDC,x.hedgeMarginUSDC+x.residualBackingUSDC)
 a.equal(x.entryProtectedUSDC,x.entryMarginUSDC+x.entryBackingUSDC)
 a.ok(x.entryProtectedUSDC>x.runningProtectedUSDC)
 a.equal(x.operatorCashUSDC,x.entryProtectedUSDC+x.breakEvenWithReturnUSDC-2n*args.returnUSDC)
 a.equal(x.operatingBudgetUSDC,2n*x.deskSetupPerSideUSDC+args.conversionUSDC+args.operationsUSDC)
 const empty=inventoryPlan({...args,inventoryWHYPE:0n,seedCashUSDC:0n})
 a.equal(empty.seedShortfallUSDC,empty.lpCashUSDC);a.equal(empty.extraInventoryWHYPE,empty.lpBaseWHYPE)
 const dust=inventoryPlan({...args,buyRunWHYPE:10n**12n,depthWHYPE:100n*10n**18n})
 a.equal(dust.buyMinimumScaleWHYPE,null)
 a.equal(dust.roundedBandFits,false);a.equal(dust.depthSufficient,false)
 a.equal(x.minimumDeskReturnUSDC,2n*args.returnUSDC)
 a.throws(()=>inventoryPlan({...args,takerPpm:undefined}),/PARAMETERS/)
 a.equal(inventoryPlan({...args,inventoryWHYPE:10n**18n+1n}).coveredLotWHYPE,101n*10n**16n)
})

test('operator protection is committed independently before a join, including a zero-short first deposit',()=>{
 const {protectedJoin}=require('./inventory-cycle.cjs')
 const c={pool:'new',market:word(1),mandate:word(2),hedge:'segregated',protectionCommitment:word(3)}
 const W=10n**18n
 const f={sourceChain:999,asset:159,observed:10n,validUntil:14n,infoPosition:0n,readPosition:0n,
  bidDepth:W,askDepth:W,hedgeDepth:W,oracle:67000000n,openOrders:0n,marginBps:2000n,costBps:1n,
  volatilityBps:2n,freeInfo:100000000n,freeRead:100000000n,pricedSize:0n}
 const t={kind:'join',s:{supply:0n,x:0n,y:0n},a:W,b:67000000n}
 const v={chain:99901,pool:c.pool,market:c.market,mandate:c.mandate,hedge:c.hedge,protection:c.protectionCommitment,
  at:9000,until:14000,committedUSDC:'67335000',finalized:true}
 function run(change={}){
  const raw=['alpha','beta'].map((origin,i)=>JSON.stringify({origin,sourceRoot:word(i+5),statement:{...v,...change}}))
  c.protectionPins=raw.map(s=>require('node:crypto').createHash('sha256').update(s).digest('hex'))
  return protectedJoin(c,f,t,raw)
 }
 const x=run()
 a.equal(x.backing,67335000n)
 a.equal(x.needed,x.margin+x.backing)
 for(const patch of [{at:10001},{until:13999},{pool:'v5'},{finalized:false},{protection:word(8)},{committedUSDC:'67334999'}])a.throws(()=>run(patch))
 f.freeRead=x.needed-1n;a.throws(()=>run(),/ENTRY_BACKING/)
 f.freeRead=x.needed
 f.infoPosition=f.readPosition=-W/2n;a.throws(()=>run(),/JOIN/)
 t.s={x:W/2n,y:33500000n,supply:W/2n};t.a=W/2n;t.b=33500000n
 a.equal(run().backing,33667500n)
})
test('pre-existing short with fully collateralized sub-lot residual and explicit replenishment',()=>{
 const {bridge}=require('./inventory-cycle.cjs')
 const W=10n**18n
 const c={hedgeStepWHYPE:String(W/100n),hedgeMinimumUSDC:'10000000',buyBufferWHYPE:String(W/100n)}
 const f={bid:67000000n,ask:67000000n,oracle:67000000n,openOrders:0n,marginBps:2000n,costBps:1n,volatilityBps:2n,
  infoPosition:-W,readPosition:-W,hedgeDepth:2n*W,bidDepth:2n*W,askDepth:2n*W,freeInfo:100000000n,freeRead:100000000n}
 const before=W+W/100n,little=W/1000n
 const b=bridge(c,f,before,before-little)
 a.equal(b.spotToReplenishWHYPE,little)
 a.equal(b.additionalShortForReviewWHYPE,0n)
 a.equal(bridge(c,f,before,before+little).additionalShortForReviewWHYPE,0n)
 a.equal(bridge(c,f,before,before+15n*W/100n).additionalShortForReviewWHYPE,0n)
 a.equal(bridge(c,f,before,before+16n*W/100n).additionalShortForReviewWHYPE,16n*W/100n)
 a.equal(bridge(c,f,before,before+W/5n+little).additionalShortForReviewWHYPE,W/5n)
 a.throws(()=>bridge(c,f,before,W-1n),/REPLENISH_FIRST/)
 a.throws(()=>bridge(c,{...f,freeInfo:b.requiredUSDC-1n},before,before-little),/SEPARATE_BACKING/)
})
test('converted surplus requires separate cash account and exact finalized receipts for both directions',()=>{
 const {cashEvidence}=require('./coverage-close.cjs')
 const c={operationsAccount:'separate',coverageOperationsUSDC:'8',hedge:'isolated'}
 const statement={closingAnchor:word(9),receipts:[],fills:[{fills:[{id:word(30)}],hash:word(11),operatingUSDC:'2',beforeUSDC:'100',afterUSDC:'100'}]}
 const allocations=[false,true].map((buy,i)=>({buy,conversionId:word(2+i),paidWei:'12',grossUSDC:'10',conversionUSDC:'1',externalUSDC:'2'}))
 const receipts=allocations.map(({externalUSDC,...v},i)=>({...v,beforeUSDC:String(i*9),afterUSDC:String((i+1)*9),
  beneficiary:'desk',anchor:word(5+i),at:11+i,finalized:true}))
 const desk={account:'separate',openingUSDC:'8',spentUSDC:'6',closingUSDC:'2',
  orders:[{orderId:word(29),hash:word(11),fills:[word(30)]}],receipts}
 const inventory={hedgeCashChangeUSDC:0n,legs:[{buy:false,operatingUSDC:2n,feesUSDC:0n,fundingUSDC:0n,realizedUSDC:0n}]}
 desk.hedgeRestorations=[null,null]
 const run=()=>cashEvidence(c,statement,{desk,allocations,beneficiary:'desk',hash:word(10)},10,inventory)
 a.throws(run)
 desk.reimbursements=allocations.map(({buy,conversionId},i)=>({buy,id:word(41+i),conversionId,
  payer:'desk',payee:'separate',amountUSDC:i?'2':'4',feeUSDC:'1',at:13+i,finalized:true,
  payerBeforeUSDC:i?'13':'18',payerAfterUSDC:i?'10':'13',payeeBeforeUSDC:i?'6':'2',payeeAfterUSDC:i?'8':'6'}))
 const cash=run()
 a.equal(cash.proceedsUSDC,18n)
 a.equal(cash.remainingUSDC,8n)
 a.equal(cash.beneficiaryChangeUSDC,10n)
 a.deepEqual(cash.retainedAfterReimbursementUSDC,[4n,6n])
 for(const patch of [{payeeAfterUSDC:'7'},{feeUSDC:'2'},{finalized:false},{amountUSDC:'1'},
   {payer:'lp'},{at:13},{conversionId:word(2)},{id:word(41)},{id:word(30)}]){
  const original=desk.reimbursements[1]
  desk.reimbursements[1]={...original,...patch}
  a.throws(run,/REIMBURSEMENT|DUPLICATE/)
  desk.reimbursements[1]=original
 }
 statement.fills[0].afterUSDC='98'
 inventory.hedgeCashChangeUSDC=inventory.legs[0].fundingUSDC=-2n
 a.throws(run,/HEDGE_RESTORATION/)
 desk.hedgeRestorations[0]={...desk.reimbursements[0],id:word(70),amountUSDC:'2',at:15,payee:'isolated',
  payerBeforeUSDC:'10',payerAfterUSDC:'7',payeeBeforeUSDC:'98',payeeAfterUSDC:'100'}
 a.equal(run().restoredHedgeUSDC,100n)
 a.equal(run().beneficiaryChangeUSDC,7n)
 a.deepEqual(run().reimbursementFeesUSDC,[2n,1n])
 desk.hedgeRestorations[0].payee='pool'
 a.throws(run,/HEDGE_RESTORATION/)
 desk.hedgeRestorations[0].payee='isolated'
 receipts[0].afterUSDC='10';a.throws(run,/RECEIVED/);receipts[0].afterUSDC='9'
 desk.orders[0].fills=[];a.throws(run,/ORDER_LINK/);desk.orders[0].fills=[word(30)]
 desk.openingUSDC='9';a.throws(run,/DESK/)
})
test('carry-only compensation preserves paid operating costs, full principal and executor floors',()=>{
 const {earnedCarry}=require('./coverage-close.cjs')
 const sides=[false,true]
 const c={market:'m',mandate:'p',hedge:'h',operationsAccount:'o',coverageBeneficiary:'b',carryEntitlement:word(55),coverageOperationsUSDC:'9',
  coverageTerms:sides.map(buy=>({buy,retainedWei:'2',returnUSDC:'1'}))}
 const statement={closingAnchor:word(6),receipts:[{hash:word(60)}],fills:[{hash:word(40),fundingUSDC:'7',beforeUSDC:'100',afterUSDC:'107',at:4},
  {hash:word(41),fundingUSDC:'7',beforeUSDC:'107',afterUSDC:'114',at:6}]}
 const inventory={covered:true,method:'PREFUNDED_CLOSED_INVENTORY',hedgeCashChangeUSDC:14n,deskCostPerSideUSDC:1n,
  legs:sides.map(buy=>({buy,fundingUSDC:7n,actualExternalFills:0,realizedUSDC:0n,operatingUSDC:2n}))}
 const executor={covered:true,sides:sides.map(buy=>({buy,settlements:1,netWei:2n}))}
 const record={chain:99901,market:'m',mandate:'p',beneficiary:'b',closingAnchor:word(6),entitlement:word(55),paidAt:8,
  beforeUSDC:'114',afterUSDC:'102',operationsAccount:'o',openingDeskUSDC:'9',closingDeskUSDC:'9',
  openingBeneficiaryUSDC:'0',closingBeneficiaryUSDC:'2',
  funding:sides.map((_,i)=>({id:word(50+i),hedge:'h',swap:word(40+i),at:4+i*2,amountUSDC:'7',finalized:true})),
  transfers:sides.map((buy,i)=>({buy,id:word(2+i),payer:'h',payee:'b',amountUSDC:'1',costAccount:'o',costId:word(70+i),reimbursedUSDC:'4',externalUSDC:'2',feeUSDC:'1',finalized:true}))}
 const run=()=>earnedCarry(c,statement,inventory,executor,record,{stressedHedgeCashUSDC:99n})
 a.equal(run().sides[1].deskNetUSDC,1n)
 record.afterUSDC='99';a.throws(run,/PROTECTED_CASH/);record.afterUSDC='102'
 executor.sides[0].netWei=1n;a.throws(run,/CARRY_LEG/);executor.sides[0].netWei=2n
 record.funding[1].id=word(60);a.throws(run,/FUNDING_RECEIPT/);record.funding[1].id=word(51)
 record.transfers[0].payee='other';a.throws(run,/CARRY_ACCOUNTS/);record.transfers[0].payee='b'
 record.transfers[1].feeUSDC='3';a.throws(run,/CARRY_DEFICIT/)
})

test('a pretrade coverage review binds the acquired lot to independent archives and the guaranteed interval',()=>{
 const {reviewedBridge}=require('./inventory-cycle.cjs')
 const W=10n**18n
 const c={market:word(10),mandate:word(11),hedge:'isolated',protectionCommitment:word(12),
  hedgeStepWHYPE:String(W/100n),hedgeMinimumUSDC:'10000000',buyBufferWHYPE:String(W/100n)}
 const f={observed:600n,validUntil:610n,bid:67000000n,ask:67000000n,oracle:67000000n,openOrders:0n,
  marginBps:2000n,costBps:1n,volatilityBps:2n,infoPosition:-W,readPosition:-W,
  hedgeDepth:2n*W,bidDepth:2n*W,askDepth:2n*W,freeInfo:100000000n,freeRead:100000000n}
 c.pool='new'
 const cover={chain:99901,pool:c.pool,market:c.market,mandate:c.mandate,hedge:c.hedge,
  protection:c.protectionCommitment,at:590000,until:610000,committedUSDC:'673350',finalized:true}
 const statement={chain:99901,hedgeChain:999,asset:159,mandate:c.mandate,market:c.market,hedge:c.hedge,
  finalized:true,fillId:word(4),anchor:word(5),protection:c.protectionCommitment,at:590000,until:610000,
  priceUSDC:'67000000',baseWHYPE:String(W),openFeeUSDC:'3',closeReserveUSDC:'3',carryAndSlippageUSDC:'1',
  separateOperationsUSDC:'7'}
 const run=(after=W+W/200n)=>{
  const raw=['one','two'].map((origin,i)=>JSON.stringify({origin,sourceRoot:word(i+1),statement}))
  c.openingPins=raw.map(s=>require('node:crypto').createHash('sha256').update(s).digest('hex'))
  const {sameOpening}=require('./inventory-cycle.cjs')
  const closed={...statement,closingAnchor:word(30)}
  a.deepEqual(sameOpening(c,raw,closed),statement)
  a.throws(()=>sameOpening(c,raw,{...closed,openFeeUSDC:'99'}),/OPENING_CHANGED/)
  const p=['left','right'].map((origin,i)=>JSON.stringify({origin,sourceRoot:word(55+i),statement:cover}))
  c.protectionPins=p.map(x=>require('node:crypto').createHash('sha256').update(x).digest('hex'))
  return reviewedBridge(c,f,W+W/100n,after,raw,p)
 }
 a.equal(run().spotToReplenishWHYPE,W/200n)
 a.throws(()=>run(W+W/100n+1n),/RESIDUAL_INDEMNITY/)
 cover.committedUSDC='673349';a.throws(run,/RESIDUAL_INDEMNITY/);cover.committedUSDC='673350'
 cover.until--;a.throws(run,/PROTECTION_SCOPE/);cover.until++
 statement.until--;a.throws(run,/OPENING_BINDING/);statement.until++
 statement.separateOperationsUSDC='6';a.throws(run,/OPENING_COST/)
})
