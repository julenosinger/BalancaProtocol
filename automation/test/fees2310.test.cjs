'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fees=require('../../vault/fees2310.cjs')
const E=require('../../vault/node_modules/ethers')
const client=require('../../vault/intent239-ui.cjs')
const codec=require('../../vault/intent239.cjs')
const c=require('../live239/release.json')
const buy={buy:true,size:83478132202480n,fee:53900n,reference:5875n,estimate:498570111000000n}

test('2310 fee percentage uses the debit after refunds without adding gas or pool fee twice',()=>{
 const r=fees.breakdown(buy)
 assert.equal(r.debit,59775n)
 assert.equal(r.bps,9017n)
 assert.equal(r.totalText,'0.059775 USDC')
 assert.equal(r.tradedText,'0.005875 USDC')
 assert.equal(r.feeText,'0.0539 USDC')
 assert.equal(r.gasText,'0.000498570111 HYPE')
 assert.equal(r.threshold,'0.2695 USDC')
 assert.match(r.warning,/90\.17%/)
 const pt=fees.breakdown(buy,true)
 assert.match(pt.warning,/90,17%/)
 assert.equal(pt.totalText,'0,059775 USDC')
 assert.equal(pt.gasText,'0,000498570111 HYPE')
})
test('2310 sales use raw WHYPE input, including all eighteen decimals',()=>{
 const r=fees.breakdown({buy:false,fee:686034474000000n,size:2000000000000001n,reference:138891n})
 assert.equal(r.tradedText,'0.002000000000000001 WHYPE')
 assert.equal(r.totalText,'0.002686034474000001 WHYPE')
 assert.equal(r.gasText,'Unavailable')
 assert.equal(r.debit,2686034474000001n)
 assert.equal(r.high,true)
})
test('2310 advisory comparison is exact at the 20% boundary and never edits the quote',()=>{
 const q=Object.freeze({...buy,reference:215600n})
 assert.equal(fees.breakdown(q).high,false)
 assert.equal(fees.breakdown(q).warning,'')
 assert.equal(fees.breakdown({...q,reference:q.reference-1n}).high,true)
 assert.equal(fees.breakdown({...q,reference:q.reference+1n}).high,false)
 assert.equal(q.fee,53900n)
 for(const patch of [{reference:0n},{fee:1.3},{size:0n},{buy:1},{fee:-1n},{estimate:719940000000001n}])
  assert.throws(()=>fees.breakdown({...buy,...patch}))
})
test('2310 gas estimates are optional, isolated, bounded integer strings',()=>{
 assert.equal(fees.estimates(),null)
 const a=fees.estimates(['719940000000000','498570111000000'])
 assert(Object.isFrozen(a))
 assert.equal(a[1],buy.estimate)
 for(const v of ['0','01','1.00','719940000000001','1e5',9,'-9',undefined])assert.throws(()=>fees.estimates(['1',v]))
 for(const v of [['1'],[],new Array(2),{},'9'])assert.throws(()=>fees.estimates(v))
 assert.match(fees.tooSmall(true,53900n,false),/0\.0539 USDC/)
 assert.match(fees.tooSmall(false,686034474000000n,true),/0,000686034474 WHYPE/)
})
test('2310 Activity separates the approval from actual swap costs',()=>{
 const row={block:112,blockTime:1778881111,id:'id',buy:true,gas:'376254507000000',executorFee:'53900',poolFee:'6'}
 const swap=fees.receiptText(row,false)
 assert.match(swap,/Block 112/)
 assert.match(swap,/Executor fee 0\.0539 USDC/)
 assert.match(swap,/Pool fee 0\.000006 USDC/)
 assert.match(swap,/Executor gas 0\.000376254507 HYPE/)
 const approval=fees.receiptText({...row,id:null},true)
 assert.match(approval,/Gas da aprovação/)
 assert.doesNotMatch(approval,/pool|executor/i)
})
test('2310 a provider disagreement on fee or inclusion timestamp cannot enter Activity',async()=>{
 const blockHash=E.id('anchor'),hash=E.id('tx')
 const rpc=(fee=12n,ts=1600000000)=>({
  send:async()=>E.toQuantity(c.chain),
  getBlock:async tag=>({hash:blockHash,transactions:[hash],timestamp:ts,number:tag==='finalized'?51:50}),
  getTransaction:async()=>({blockHash,chainId:99901n,data:'0x'}),
  getTransactionReceipt:async()=>({hash,blockHash,blockNumber:50,index:0,status:1,fee,gasUsed:2n,logs:[]})
 })
 const good=await client.finalReceipt(c,[rpc(),rpc()],hash)
 assert(good.final)
 assert.equal(good.blockTime,1600000000)
 for(const mismatch of [rpc(13n),rpc(12n,1600000001)])
  await assert.rejects(client.finalReceipt(c,[rpc(),mismatch],hash),/DISAGREEMENT/)
})
// Synthetic review only. Neither test requests a signature or a transaction.
for(const approval of [false,true])test('2310 presents all-in cost before '+(approval?'approval':'intent')+' consent',async()=>{
 const owner=E.getAddress('0x1111111111111111111111111111111111111111')
 const cfg={...c,canonicalInclusion:true,executorFees:['686034474000000','53900'],feeExpiry:Date.now()+240000,
  gasEstimateWei:fees.estimates(['624608283000000','498570111000000'])}
 const head={number:50,hash:E.id('head'),timestamp:Math.floor(Date.now()/1000),baseFeePerGas:500000000n}
 const provider={request:async({method})=>{
  if(method==='eth_chainId')return 99901
  assert.equal(method,'eth_accounts')
  return [owner]
 }}
 const rpc={
  getBlock:async()=>head,send:async()=>99901,
  estimateGas:async()=>50000n,call:async()=>codec.erc.encodeFunctionResult('approve',[true])
 }
 const quote={...buy,budget:60000n,minOut:buy.size,maxPoolFee:7n,poolFee:6n,slippageBps:50n,
  priceImpact:'+0.11%',book:5800n,difference:75n}
 const state={timestamp:head.timestamp,block:head.number,anchor:head.hash,nonce:0n,marketNonce:0n,paused:false,
  balance:90000n,allowance:approval?0n:90000n,gas:10n**18n,trader:codec.predict(c.router,c.implementation,owner)}
 const ctx={owner,c:cfg,providers:[rpc],provider,k:'review',valid:()=>true,records:()=>[],
  warm:{c:cfg,buy:true,owner,provider,read:Promise.resolve(state)}}
 let seen=0
 await client.perform(ctx,quote,{ask(args){
  seen++
  assert.match(args.notice,/90\.17%/)
  assert.equal(args.rows['Estimated total debit'],'0.059775 USDC')
  assert.equal(args.rows['Est. gas paid by executor'],'0.000498570111 HYPE')
  if(approval)assert.equal(args.rows.Approval,'0.06 USDC')
  else{
   assert.equal(args.rows['You pay at most'],'0.06 USDC')
   assert.equal(args.rows['Minimum received'],'0.00008347813220248 WHYPE')
   assert.equal(args.rows['Price impact vs V5 mid'],'+0.11%')
   assert.equal(args.data.message.executorFee,'53900')
   assert.equal(args.data.message.maxIn,'60000')
  }
  return false
 },handoff:()=>assert.fail('handoff after rejection')})
 assert.equal(seen,1)
})

// Isolated browser consumer with a read-only public quote fixture.
test('2310 duplicate requests share a fee read and only the current view renders',async()=>{
 const path=require.resolve('../../vault/intent-route239.cjs')
 const baseRequire=require('node:module').createRequire(path)
 const source=require('node:fs').readFileSync(path,'utf8')
 const now=Date.now(),mark=69400000000000000000n,side=[{price:mark,size:10n**18n}]
 const frame={market:c.amm,plan:c.planHash,chain:c.chain,at:now,until:now+10000,hash:E.id('fixture'),height:833,
  state:{economicExposure:'10000000000000000',target:'20000000000000000',maxSize:c.maxSize,whype:'10000000000000000',usdc:'700000'},
  feed:{oracle:'69400000',mark:'69400000',time:String(Math.floor(now/1000)),depth:'2000000000000000000',volatility:'2',funding:'1',slippage:'5',spread:'2'}}
 const view={chain:c.chain,market:{address:c.amm,paused:false,fee:10n},atomic:true,started:now,stamp:now,mark,oracle:mark,
  freshInfo:true,book:{time:now,bids:side,asks:side}}
 const fixture={chain:c.chain,router:c.router,frame,at:now,until:frame.until,executorFees:['684608283000000','53900'],
  gasEstimateWei:['624608283000000','498570111000000']}
 const box={module:{exports:{}},require:baseRequire,PROMMX_LIVE239:true,location:{origin:c.origin},performance,AbortSignal}
 let reads=0,rendered=''
 box.fetch=async(url,options)=>{
  reads++
  assert.equal(url,c.origin+'/intent/fees')
  assert.equal(options.method,'GET')
  return {ok:true,status:200,json:async()=>fixture}
 }
 require('node:vm').runInNewContext(source,box)
 const api=box.module.exports
 assert.equal(api.available(99801),undefined)
 assert.equal(api.display(view,'0.06',true,()=>{rendered='obsolete'}).waiting,true)
 assert.equal(api.display(view,'0.06',true,()=>{rendered='current'}).waiting,true)
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(reads,1)
 assert.equal(rendered,'current')
 const a=api.display(view,'0.06',true,()=>{})
 const b=api.display(view,'0,06',true,()=>{},true)
 assert.equal(a.costs.debit,b.costs.debit)
 assert.equal(a.costs.gasText,'0.000498570111 HYPE')
 const q=client.estimate({...c,...fixture},{buy:true,budget:60000n},view)
 assert.equal(q.reference+53900n,a.costs.debit)
 assert.equal(q.size,a.size)
 assert(a.costs.debit<=q.budget)
 assert.match(api.display(view,'0.05',true,()=>{}).overBudget,/nothing to trade/)
 assert.equal(reads,1)
})
