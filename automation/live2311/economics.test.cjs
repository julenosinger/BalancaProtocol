'use strict'
// The prices and database events below are explicit fixtures. No wallet or network.
const test=require('node:test'),a=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const P=require('./cost-policy.cjs')
const {openModel,reservation,admitted}=require('./admission.cjs')
const c=require('../live239/release.json')
const history=require('../../reports/prommx-2310/evidence.json')
const now=1800000000000
const hex=n=>'0x'+String(n).padStart(64,'0')
function data(){
 const {market,risk,reserves}=history.observed.LEDGER
 const state={economicExposure:reserves[0].reserves,target:market.target,maxSize:market.maxSize,
  whype:reserves[0].available,usdc:reserves[1].available}
 const feed={time:String(now/1000),mark:'70000000',oracle:'70000000',depth:'1000000000000000000',
  slippage:'2',volatility:'3',spread:'1',funding:'0'}
 const quote={chain:99901,router:c.router,at:now,until:now+10000,executorFees:[...history.publicQuote.fees],
   gasEstimateWei:[...history.publicQuote.estimatedGasWei],frame:{chain:99901,market:c.amm,plan:c.planHash,
    height:5,hash:hex(1),at:now,until:now+11000,state,feed}}
 const p=history.observed.PURCHASE
 const rows=history.historical.map(t=>({hash:t.hash,buy:t.buyer,nonce:t.nonce,cost:t.cost,gas:t.gas,fee:t.executorFee,confirmed:true}))
 rows.push({hash:p.hash,buy:true,nonce:2,cost:p.feeWei,gas:p.gas,fee:p.executorFee,confirmed:true})
 return {quote,history:rows,balance:{...history.observed.EXECUTOR.balance},pending:'3',risk}
}
const ledger=s=>P.inventory(s.history,s.balance,s.pending)
const order={id:hex(3),chain:99901,buy:true,fee:'51913',size:'2000000000000000',nonce:'3'}
test('2311 cost model reconciles both directions and excludes pending receipts',()=>{
 const s=data(),l=ledger(s)
 a.equal(l.capacity,3n);a.equal(l.afterBatchReserve,2n)
 a.equal(l.total,1270250931000000n);a.equal(l.shortfall,211640n)
 s.history[0].confirmed=false;a.throws(()=>ledger(s),/HISTORY/)
})
test('2311 costs reject donations, a nonce gap and duplicate receipts',()=>{
 const s=data();s.balance.usdc='108361';a.throws(()=>ledger(s),/UNRECONCILED/)
 s.balance.usdc='108360';s.pending='4';a.throws(()=>ledger(s),/NONCE/)
 s.pending='3';s.history[2].hash=s.history[0].hash;a.throws(()=>ledger(s),/HISTORY/)
})
test('2311 conditional fee floor covers the full cap even with the conservative batch floor',()=>{
 const s=data(),l=ledger(s)
 const buy=P.scenario(l,s.quote,true,now),sell=P.scenario(l,s.quote,false,now)
 a.equal(buy.live,false);a.equal(buy.candidate,51913n);a.equal(buy.decrease,1987n)
 a.equal(sell.live,false);a.equal(sell.candidate,608285562360000n)
 a.equal(sell.calibrated,(l.slots[0].peak*l.slots[0].peakPrice*108n+99n)/100n)
 a.equal(l.slots[0].peakPrice,BigInt(s.history[0].cost)/BigInt(s.history[0].gas))
 a.equal((l.slots[0].peak*P.settleCaps.capPrice*108n+99n)/100n+P.unwrap,614851856520000n)
 a(sell.candidate<614851856520000n)
 a((l.slots[1].fees+buy.candidate)*P.net>=(l.slots[1].cost+P.cap)*P.batch)
 a((l.slots[1].fees+buy.candidate-1n)*P.net<(l.slots[1].cost+P.cap)*P.batch)
 a(l.slots[0].fees+sell.candidate>=l.slots[0].cost+P.cap+P.unwrap)
})
test('2311 no fee credit if a batch cannot be purchased, or if native gas is insufficient',()=>{
 const s=data(),l=ledger(s)
 s.quote.frame.state.whype='3799999999999999'
 a.equal(P.scenario(l,s.quote,true,now).candidate,null)
 a.throws(()=>P.scenario({...l,native:P.cap},s.quote,true,now),/NO_NATIVE_COVERAGE/)
 s.quote.frame.state.whype='5000000000000000'
 a.throws(()=>reservation(s,order,now),/RESERVE_FOR_RECYCLE/)
})
test('2311 rejects changing chain, fee cap, price age and absent gas evidence',()=>{
 const q=data().quote
 a.throws(()=>P.offer({...q,chain:99801},now),/IDENTITY/)
 a.throws(()=>P.offer({...q,executorFees:[q.executorFees[0],'80001']},now),/FEE_CAP/)
 a.throws(()=>P.offer(q,q.until-500),/OFFER_WINDOW/)
 a.throws(()=>P.offer({...q,gasEstimateWei:undefined},now),/INCOMPLETE/)
 a.throws(()=>P.offer({...q,gasEstimateWei:['0',q.gasEstimateWei[1]]},now),/ZERO/)
})
test('2311 matrix compares the same trade, rejects over-capacity budgets and keeps gas separate',()=>{
 const q=data().quote,fees=Array(3).fill(53900n)
 const {rows}=P.compare(q,5000000000000000n,now,fees,51913n)
 a.equal(rows.length,21)
 for(let i=0;i<rows.length;i+=3){
  const [a0,b,c]=rows.slice(i,i+3)
  a.equal(a0.debit,b.debit);a.equal(b.debit,c.debit)
  a.equal(a0.sizeRequested,c.sizeRequested)
  if(c.detail){
   a.equal(c.detail.net+c.detail.poolFee+c.fee,c.debit)
   a(c.debit<=c.detail.maximum&&c.detail.maximum<=c.budget)
   a.equal(c.debit-c.conditionalDebit,1987n)
  }
 }
 a.equal(rows[0].status,'BELOW_FEE_OR_DUST')
 a.equal(rows[3].status,'HIGH_FEE');a(rows[6].detail)
 a(rows.slice(9).every(x=>x.status==='EXCEEDS_CAPACITY'&&x.debit===null))
 a.throws(()=>P.compare(q,5000000000000000n,now,[53900n,53900n,51913n]),/UNACKNOWLEDGED_POLICY/)
})
test('2311 current fee admission model rejects the conditional fee and accepts only the exact live schedule',()=>{
 const q=data().quote
 a.equal(admitted(q,true,'53900',now),true)
 a.throws(()=>admitted(q,true,'51913',now),/FEE_SCHEDULE/)
 a.throws(()=>admitted(q,false,'614851856520000',now),/FEE_SCHEDULE/)
 a.throws(()=>admitted(q,false,'608285562360000',now),/FEE_SCHEDULE/)
 a.throws(()=>admitted(q,true,'53901',now),/FEE_SCHEDULE/)
})
function pair(overrides={}){
 const s=data(),v={id:order.id,buy:true,fee:order.fee,tx:hex(7),chain:99901,nonce:'3',nonceAfter:'4',
  blockHash:hex(6),cost:'400000000000000',nativeAfter:String(BigInt(s.balance.native)-400000000000000n),
  whypeAfter:s.balance.whype,usdcAfter:String(BigInt(s.balance.usdc)+51913n),success:true,finalized:false,...overrides}
 return [{provider:'fixture A',result:v},{provider:'fixture B',result:{...v}}]
}
test('2311 offline SQLite reservation survives reopening and rejects simultaneous double-use',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cost-model-')),file=path.join(root,'model.sqlite')
 let left=openModel(file),right=openModel(file)
 try{
  const s=data()
  a.equal(left.hold(s,order,now),'HELD')
  a.equal(right.hold(s,order,now),'HELD')
  a.throws(()=>right.hold(s,{...order,id:hex(4)},now),/RESERVED/)
  left.markUnknown(order.id,hex(7),now)
  left.close();left=openModel(file)
  a.equal(left.get(order.id).phase,'UNCERTAIN')
  a.throws(()=>right.markUnknown(order.id,hex(8),now),/AMBIGUOUS_OR_STALE/)
  const x=pair();x[1].result.fee='0'
  a.throws(()=>left.reconcile(order.id,...x),/DISAGREEMENT/)
  a.equal(left.reconcile(order.id,...pair()),'INCLUDED')
  a.throws(()=>right.hold(s,{...order,id:hex(4)},now),/RESERVED/)
  a.throws(()=>left.reconcile(order.id,...pair({blockHash:hex(9)})),/REORG/)
  a.equal(right.reconcile(order.id,...pair({finalized:true})),'FINAL')
  a.throws(()=>left.hold(s,{...order,id:hex(4)},now),/RESERVED/)
  a.throws(()=>right.reconcile(order.id,...pair({finalized:true})),/NOT_PENDING/)
 }finally{left.close();right.close();fs.rmSync(root,{recursive:true,force:true})}
})
test('2311 offline accounting halts on failed execution, shortfall or wrong fee',()=>{
 for(const delta of [{success:false},{usdcAfter:'0'},{fee:'51914'}]){
  const m=openModel(':memory:'),s=data()
  try{
   m.hold(s,order,now);m.markUnknown(order.id,hex(7),now)
   a.equal(m.reconcile(order.id,...pair(delta)),'HALT')
   a.throws(()=>m.hold(s,{...order,id:hex(8)},now),/RESERVED/)
  }finally{m.close()}
 }
})

// Stub only the dual-RPC quote boundary, never construct a signed transaction.
const {preflight,recycleCheck}=require('./admission.cjs')
const E=require('../../vault/node_modules/ethers')
function gasTrial(estimate=800000n,price=501000000n){
 const tx={from:c.executor,to:c.router,data:'0x01020304'}
 const limit=(estimate*115n+99n)/100n,maxFee=price+1000000n
 const gas={estimate:String(estimate),price:String(price),limit:String(limit),maxFee:String(maxFee),
  priority:'1000000',projected:String(estimate*price),ceiling:String(limit*maxFee),
  chain:99901,block:'5',hash:hex(1),legacy:false}
 return {state:data(),order:{...order,calldataHash:E.keccak256(tx.data)},tx,
  clock:()=>now,rpc:[async()=>{},async()=>{}],readGas:async args=>{
   a.equal(args.chain,99901);a.deepEqual(args.tx,tx);a(args.capPrice>0n&&args.capWei>0n)
   return gas
  }}
}
test('2311 live-shaped fixture pricing responds to gas with the exact signed fee unchanged',async()=>{
 const x=await preflight(gasTrial()),y=await preflight(gasTrial(800000n,480000000n))
 a.equal(x.live,false)
 a.equal(x.gas.projected,400800000000000n)
 a(x.coverage.required>y.coverage.required)
 a.equal(x.coverage.signed,51913n)
 a.equal(y.coverage.signed,x.coverage.signed)
 a.equal(x.coverage.projectedFee,(x.gas.projected*P.batch+P.net-1n)/P.net)
 a.equal(x.gas.ceiling,920000n*502000000n)
 await a.rejects(preflight(gasTrial(1000000n)),/NEW_CONSENT_REQUIRED/)
 await a.rejects(preflight(gasTrial(1300000n)),/GAS_CAP/)
 await a.rejects(preflight(gasTrial(800000n,507000000n)),/GAS_CAP/)
})
test('2311 exact preflight refuses stale, unpriced, reorged and mutated transactions',async()=>{
 const x=gasTrial()
 await a.rejects(preflight({...x,readGas:async()=>{throw Error('RPC_THROTTLED')}}),/RPC_THROTTLED/)
 await a.rejects(preflight({...x,readGas:async args=>({...await x.readGas(args),hash:hex(2)})}),/GAS_REORG/)
 await a.rejects(preflight({...x,rpc:[x.rpc[0],x.rpc[0]]}),/TWO_READS/)
 await a.rejects(preflight({...x,tx:{...x.tx,gasPrice:'0x1'}}),/GAS_SCOPE/)
 await a.rejects(preflight({...x,tx:{...x.tx,data:'0x55667788'}}),/CHANGED_TRANSACTION/)
 let tick=now
 await a.rejects(preflight({...x,clock:()=>tick,readGas:async args=>{
  tick+=10000;return x.readGas(args)
 }}),/OFFER_WINDOW/)
})
test('2311 recycling requires earned fees, amount-specific calldata and cumulative caps',async()=>{
 const x=gasTrial(45000n)
 x.kind='unwrap';x.tx.to=c.tokens[0]
 x.limit={amount:x.state.balance.whype}
 x.tx.data=new E.Interface(['function withdraw(uint256)']).encodeFunctionData('withdraw',[x.limit.amount])
 const unwrapped=await recycleCheck(x)
 a.equal(unwrapped.remaining,P.unwrap)
 a.equal(unwrapped.after,P.unwrap-unwrapped.gas.ceiling)
 x.kind='approve';x.tx.to=c.tokens[1];x.limit.amount=String(P.batch)
 await a.rejects(recycleCheck(x),/UNFUNDED_BATCH/)
 const s=x.state
 for(let n=3;n<=6;n++){
  s.history.push({buy:true,confirmed:true,nonce:n,hash:hex(20+n),gas:'100000',cost:'40000000000000',fee:'60000'})
  s.balance.native=String(BigInt(s.balance.native)-40000000000000n)
  s.balance.usdc=String(BigInt(s.balance.usdc)+60000n)
  s.pending=s.balance.nonce=String(n+1)
 }
 await a.rejects(recycleCheck(x),/APPROVAL/)
 x.tx.data=new E.Interface(['function approve(address,uint256)']).encodeFunctionData('approve',[c.amm,P.batch])
 const checked=await recycleCheck(x)
 a(checked.after>=P.cap+P.unwrap)
 x.kind='batchBuy'
 await a.rejects(recycleCheck(x),/RECYCLE_ORDER/)
})
