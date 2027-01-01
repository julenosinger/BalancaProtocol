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
 const last={height:4,block:word(4),native:reserve+14n,nonce:7n}
 const proof={hash:word(60),block:word(6)}
 const tx={hash:proof.hash,blockHash:proof.block,blockNumber:6,chainId:99901n,nonce:8,
  data:'0x',value:11n,from:c.executor,to:c.coverageBeneficiary}
 const rpc={getTransaction:async()=>tx,getTransactionReceipt:async()=>({...tx,status:1,fee:2n,logs:[]}),
  getBlock:async n=>({number:n==='finalized'?7:n,hash:word(n)}),getCode:async()=>'0x',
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

test('hedge lot rounding does not change user size, assume liquidity or credit new inventory',()=>{
 const {inventoryPlan}=require('./coverage-close.cjs')
 const args={stepWHYPE:10n**16n,minNotionalUSDC:10000000n,bidUSDC:67000000n,askUSDC:67000000n,
  inventoryWHYPE:10n**15n,depthWHYPE:10n**17n,marginBps:2000n,volatilityBps:2n,costBps:1n,
  takerPpm:450n,fundingPpm:10n,slippagePpm:20n,conversionUSDC:1n,operationsUSDC:2n,returnUSDC:1n,
  seedCashUSDC:67000n}
 const x=inventoryPlan(args)
 a.equal(x.coveredLotWHYPE,15n*10n**16n)
 a.equal(x.extraInventoryWHYPE+x.lpBaseWHYPE,x.coveredLotWHYPE)
 a.equal(x.depthSufficient,false)
 a.equal(x.executable,false)
 a.equal(x.operatorCashUSDC,x.hedgeMarginUSDC+x.breakEvenWithReturnUSDC-1n)
 a.throws(()=>inventoryPlan({...args,takerPpm:undefined}),/PARAMETERS/)
 a.equal(inventoryPlan({...args,inventoryWHYPE:10n**18n+1n}).coveredLotWHYPE,101n*10n**16n)
})
