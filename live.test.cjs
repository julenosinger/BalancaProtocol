const test=require('node:test'),assert=require('node:assert/strict')
const H=require('./vault/hypercore.cjs'),C=require('./multi/registry.js')
const preview=require('./execution/orders.js').preview
const {Interface}=require('./vault/node_modules/ethers')
const user='0x'+'aa'.repeat(20),id='0x'+'02'.repeat(32),Q=10n**18n
function post(stale=false){
 return async (url,x)=>{
  assert.equal(url,C.get('hyperevm-testnet').infoURL)
  const time=Date.now()-(stale?90000:0)
  if(x.user)assert.equal(x.user,user)
  return {metaAndAssetCtxs:[{universe:[{name:'HYPE',szDecimals:2}]},[{oraclePx:'100',markPx:'100.01',funding:'0.0001'}]],
   l2Book:{coin:'HYPE',time,levels:[[{px:'100',sz:'4'}],[{px:'100.02',sz:'5'}]]},
   clearinghouseState:{time,assetPositions:[{position:{coin:'HYPE',szi:'-4',unrealizedPnl:'0.33'}}],
    marginSummary:{accountValue:'120',totalMarginUsed:'55'}},openOrders:[],userFills:[],historicalOrders:[],userFunding:[]}[x.type]
 }
}
const read=stale=>H.observe(C.get('hyperevm-testnet'),post(stale),user,'HYPE')
test('mapping binds asset identity and precision on all six networks',()=>{
 for(const c of Object.values(C.chains)){
  const a=c.wrapped||'0x'+'55'.repeat(20)
  assert.equal(H.coinFor(c,a,Q),c.family==='Arc'?null:'HYPE')
  assert.equal(H.coinFor(c,user,Q),null)
  assert.equal(H.coinFor(c,a,10n**6n),null)
 }
})
test('actual base exposure and exchange position disregard a requested hedge and a reported one',async()=>{
 const market=await read(false)
 assert.deepEqual(H.exposure(10n*Q,market.position),{absolute:10n*Q,residual:6n*Q,ratio:'40.00%'})
 const order=H.decision(market,10n*Q,2n*Q,1n)
 assert.equal(order,-2n*Q)
 const t=H.ticket(market,order,100n*Q,user,id,998,preview)
 const iface=new Interface(['function sendRawAction(bytes)'])
 assert.match(iface.decodeFunctionData('sendRawAction',t.data)[0],/^0x01000001/)
 assert.equal(t.exchange.orders[0].c,H.orderId(998,user,id))
 assert.notEqual(t.cloid,H.orderId(999,user,id))
 assert.equal(H.exposure(10n*Q,market.position).residual,6n*Q)
})
test('order preparation rejects stale data, excess risk, wrong lots, pending orders and depleted margin',async()=>{
 await assert.rejects(read(true),/Stale/)
 const m=await read(false)
 for(const [fields,qty] of [[{},7n*Q],[{},1n],[{orders:[{}]},Q],[{mark:103n*Q},Q],[{margin:0n},Q]])assert.throws(()=>H.decision({...m,...fields},10n*Q,qty,1n))
 assert.throws(()=>H.ticket(m,-Q,80n*Q,user,id,998,preview))
})
test('partial IOC fills deduplicate by trade, ignore unrelated rows and reject conflicts',()=>{
 const f={oid:51,tid:1,coin:'HYPE',side:'A',sz:'0.5',fee:'0.01',feeToken:'USDC'}
 const order={oid:51,side:'A',origSz:'1.5'}
 const match=rows=>H.reconcileFills(rows,order,'HYPE')
 assert.equal(match([]).status,'No confirmed fills')
 assert.equal(match([f,f,{...f,oid:52}]).observed,'0.5')
 assert.equal(match([f]).status,'Partial')
 assert.equal(match([f,{...f,tid:2,sz:'1'}]).status,'Filled')
 assert.throws(()=>match([f,{...f,sz:'1'}]),/Conflicting/)
 assert.throws(()=>match([{...f,sz:'2'}]),/Excess/)
})
