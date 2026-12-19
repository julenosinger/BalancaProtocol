const test=require('node:test'),assert=require('node:assert/strict')
const R=require('./vault/recovery.cjs'),H=require('./vault/hypercore.cjs')
const E=require('./vault/node_modules/ethers')
const Q=10n**18n,cloid='0x'+'bb'.repeat(16)
const trade=(tid,sz)=>({tid,sz,coin:'HYPE',oid:42,side:'A',time:10001+tid,fee:'0.05',feeToken:'USDC'})
const a=trade(4,'1'),b=trade(7,'0.5')
const market={orders:[],position:-Q,rows:[a,a],coin:'HYPE',bid:100n*Q,ask:101n*Q,oracle:100n*Q,mark:100n*Q,lot:Q/100n,margin:10n*Q}
function status(state='canceled',sz='1'){
 return {status:'order',order:{status:state,order:{cloid,oid:42,coin:'HYPE',side:'A',timestamp:10000,origSz:'2',sz}}}
}
const reconcile=opt=>R.reconcile({core:market,result:status(),position:0n,pending:-2n*Q,proposedAt:10n,dp:18,cloid,...opt})
test('terminal IOC accounts for filled portion only and deduplicates execution costs',()=>{
 const x=reconcile()
 assert.equal(x.fill,-Q);assert.equal(x.fees,50000n);assert.equal(x.remaining,Q)
 const core={...market,position:-Q-Q/2n,rows:[b,a,b]}
 const next=reconcile({core,pending:-Q,position:-Q,result:status('canceled','0.5')})
 assert.equal(next.fill,-Q/2n);assert.equal(next.fees,50000n);assert.deepEqual(next.ids,['7'])
 assert.throws(()=>reconcile({pending:-Q/2n}),/earlier/)
 assert.throws(()=>reconcile({core:{...market,rows:[a,{...a,sz:'2'}]}}),/Conflicting/)
})
test('official rejection and zero liquidity yield no credit, unknown and interrupted responses stay open',async()=>{
 for(const reason of ['rejected','marketOrderNoLiquidityRejected','iocCancelRejected','perpMarginRejected']){
  const r=reconcile({core:{...market,rows:[],position:0n},result:status(reason,'2')})
  assert.equal(r.fill,0n);assert.equal(r.fees,0n)
 }
 for(const result of [null,{status:'unknownOid'},status('open'),status('filled'),status('rejected')])assert.throws(()=>reconcile({result}))
 assert.throws(()=>reconcile({position:1n}),/differs/)
 assert.throws(()=>reconcile({proposedAt:11n}),/predates/)
 assert.throws(()=>reconcile({cloid:'unrelated'}),/matching/)
 assert.throws(()=>reconcile({core:{...market,orders:[{oid:42}]}}),/Conflicting/)
 assert.throws(()=>reconcile({core:{...market,rows:[]}}),/Incomplete/)
})
test('progressive residual, inventory reversal, daily limit, legacy cap and deficit direction',()=>{
 for(const delta of [-101n,-100n,0n,100n,101n])assert.equal(H.withinBand(10000n,10000n+delta),delta>=-100n&&delta<=100n)
 assert.equal(H.withinBand(0n,0n),false)
 const guard={minMargin:1n,maxPosition:20n*Q,maxResidual:Q,day:0n,dailyLimit:5n*Q,dailyUsed:2n*Q,marginDeficit:false,riskBreach:true}
 const decide=opt=>R.decision({base:12n*Q,qty:2n*Q,core:market,reported:{position:-Q},limit:3n*Q,time:1000,progressive:true,proposing:true,guard,...opt})
 assert.equal(decide(),-2n*Q)
 assert.throws(()=>decide({progressive:false}),/Legacy/)
 assert.throws(()=>decide({base:2n*Q}),/lots/)
 assert.throws(()=>decide({guard:{...guard,dailyUsed:4n*Q}}),/Daily/)
 assert.throws(()=>decide({guard:{...guard,marginDeficit:true}}),/margin/)
 assert.equal(decide({guard:{...guard,marginDeficit:true},base:0n,qty:Q,core:{...market,margin:0n}}),Q)
 assert.throws(()=>decide({core:{...market,bid:null}}),/liquidity/)
})
test('empty bid permits evidence reads, blocks new sell orders, disconnect never yields a flat position',async()=>{
 const post=async(_,x)=>({metaAndAssetCtxs:[{universe:[{name:'HYPE',szDecimals:2}]},[{oraclePx:'100',markPx:'100'}]],
  l2Book:{coin:'HYPE',time:Date.now(),levels:[[],[{px:'101'}]]},clearinghouseState:{time:Date.now(),assetPositions:[],
  marginSummary:{accountValue:'100',totalMarginUsed:'2'}},openOrders:[],userFills:[]})[x.type]
 const core=await H.observe({},post,'account','HYPE')
 assert.equal(core.bid,null)
 assert.throws(()=>H.decision(core,2n*Q,Q,1n),/liquidity/)
 await assert.rejects(H.observe({},async()=>{throw Error('disconnect')},'account','HYPE'),/disconnect/)
})
test('lost writer response recovered using canonical nonce with no replay on reorg, stale evidence or transport failure',async()=>{
 const hash=E.id('writer'),anchor=E.id('anchor'),blockHash=E.id('included')
 const attempt={nonce:'0x3',chain:998,height:'0x8',anchor,from:'user',to:'writer',data:'0xdead'}
 const tx={hash,from:'user',to:'writer',nonce:'0x3',value:'0x0',chainId:998,input:'0xdead',blockHash,blockNumber:'0x9'}
 const r={...tx,transactionHash:hash,status:'0x1'}
 let orphan=false
 const call=async(method,[x])=>{
  if(method==='eth_getBlockByNumber')return x==='0x8'?{number:x,hash:anchor}:{number:'0x9',hash:orphan?anchor:blockHash,transactions:[tx]}
  if(method==='eth_getTransactionCount')return '0x4'
  if(method==='eth_getTransactionByHash')return tx
  if(method==='eth_getTransactionReceipt')return r
  throw Error('Unexpected '+method)
 }
 await assert.rejects(R.recoverWriter(async()=>{throw Error('offline')},attempt),/offline/)
 assert.equal((await R.recoverWriter(call,attempt)).failed,false)
 r.status='0x0';assert.equal((await R.recoverWriter(call,attempt,hash)).failed,true)
 orphan=true;await assert.rejects(R.recoverWriter(call,attempt),/finality/)
 tx.nonce='0x2';await assert.rejects(R.recoverWriter(call,attempt,hash),/Wrong/)
})

test('zero-fill recovery needs a paused market, matching failed IOC, flat delta and canonical finality',async()=>{
 const account='0x'+'12'.repeat(20),hash=E.id('failed call')
 const p={order:-2n*Q,position:0n,index:7,lot:Q/100n,limit:100n*Q,fillPrice:100n*Q}
 const t=require('./execution/orders.js').preview('HyperEVM',p,cloid)
 const input=new E.Interface(['function sendRawAction(bytes)']).encodeFunctionData('sendRawAction',[t.sendRawAction])
 const tx={from:account,to:t.target,hash,blockNumber:'0x9',blockHash:E.id('b9'),chainId:998,value:'0x0',input}
 const r={...tx,transactionHash:hash,status:'0x0'}
 const call=async(m,[k])=>{
  if(m==='eth_getTransactionByHash')return tx
  if(m==='eth_getTransactionReceipt')return r
  assert.equal(m,'eth_getBlockByNumber')
  return {number:'0x9',hash:tx.blockHash,timestamp:'0x42'}
 }
 const recover=opt=>R.revertedIOC({call,chain:998,account,cloid,hash,proposedAt:54n,core:{...market,index:7},reported:-Q,pending:-2n*Q,
  paused:true,exchangeStatus:'unknownOid',...opt})
 assert.equal((await recover()).fill,0n)
 for(const opt of [{paused:false},{reported:0n},{exchangeStatus:'order'},{proposedAt:1000n},{pending:-Q},{cloid:'0x01'},{hash:E.id('stale')}])
  await assert.rejects(recover(opt))
 r.status='0x1';await assert.rejects(recover(),/matching/)
})
