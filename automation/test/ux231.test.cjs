'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const P=require('../../vault/projection231.cjs'),O=require('../../vault/operations.cjs'),L=require('../../vault/operation-log.cjs')
const {postRotation:pin}=require('../config.cjs')
const {model}=require('../../vault/live-model.cjs')
const data=require('../evidence/live18.json').testnet
const stamp=data.tape.completed
const x=model(data,require('../../multi/registry.js').get('testnet'),stamp)
const Q=10n**18n,U=10n**6n
const pool={target:Q,base:{reserves:4n*Q/1000n,available:3n*Q/1000n,committed:Q/1000n,hedge:0n},quote:{reserves:5n*U,available:3n*U,committed:U,hedge:U}}
const inputs={position:0n,price:65n*Q}
test('231 small nonzero gaps stay visible, including the Mainnet sample and the exact guard',()=>{
 const {priceGap}=require('../../vault/risk231.cjs')
 assert.equal(priceGap(651580n,651625n),'0.006905%')
 assert.equal(priceGap(Q,Q),'0%')
 assert.equal(priceGap(Q+1n,Q),'<0.000001%')
 assert.equal(priceGap(Q*101n/100n,Q),'1%')
 assert.equal(priceGap(Q*101n/100n+1n,Q),'>1%')
 assert.equal(priceGap(1n,0n),'—')
})
test('231 selected chain mark with a gap is informative, never a quote',()=>{
 const o=P.observation(x,99801,stamp)
 assert.equal(o.price,x.mark);assert.match(o.quality,/oracle/);assert.equal(o.position,0n)
 assert.equal(o.maySign,undefined)
})
test('231 rejects stale values and cross-chain valuation',()=>{
 for(const o of [P.observation(x,99901,stamp),P.observation(x,99801,x.started+15000)]){
  assert.equal(o.price,undefined);assert.equal(o.position,undefined)
 }
})
test('231 L1 mark fallback needs a fresh independent timestamp',()=>{
 const o={...x,freshInfo:false,freshL1:true,external:{time:stamp},lmark:10n*Q}
 assert.equal(P.observation(o,99801,stamp).price,10n*Q)
 assert.equal(P.observation({...o,external:{time:stamp-15000}},99801,stamp).price,null)
})
test('231 WHYPE and USDC equivalents keep 18 and 6 decimals separate',()=>{
 assert.equal(P.equivalent(Q,'base',65n*Q),65n*U)
 assert.equal(P.equivalent(U,'quote',65n*Q),Q/65n)
 assert.equal(P.equivalent(1n,'base',65n*Q),0n)
 assert.equal(P.equivalent(U,'quote',0n),null)
})
test('231 invalid decimal precision cannot be rounded into a transfer',()=>{
 assert.throws(()=>O.amount('1.0000001',6));assert.throws(()=>O.amount('0.0000000000000000001',18))
 assert.equal(O.amount('0,004',18),pool.base.reserves)
})
test('231 WHYPE deposit preserves quote reserves, commitments and observed flat hedge',()=>{
 const p=P.preview(pool,'base','deposit',Q/1000n,inputs)
 assert.equal(p.net,Q/200n);assert.equal(p.deviation,p.net-Q)
 assert.equal(p.value,5325000n);assert.equal(p.base.available,4n*Q/1000n)
 assert.deepEqual(p.quote,pool.quote);assert.equal(pool.base.reserves,4n*Q/1000n)
})
test('231 USDC removal never affects hedge or inventory, blocks unavailable funds',()=>{
 const p=P.preview(pool,'quote','withdraw',3n*U,inputs)
 assert.equal(p.quote.available,0n);assert.equal(p.quote.hedge,U);assert.deepEqual(p.base,pool.base)
 assert.equal(P.preview(pool,'quote','withdraw',3n*U+1n,inputs),null)
})
test('231 unknown mark and position stay unknown, even with a known ledger',()=>{
 const p=P.preview(pool,'quote','deposit',U,{})
 assert.equal(p.value,null);assert.equal(p.net,null);assert.equal(p.quote.reserves,6n*U)
 assert.equal(P.preview(null,'base','deposit',1n,inputs),null)
})
test('231 target is an inventory gap rather than an equal-weight allocation',()=>{
 assert.equal(P.target(pool),996n*Q/1000n);assert.equal(P.target({...pool,target:1n}),0n);assert.equal(P.target(null),null)
})
test('231 MAX factors in the inventory ceiling, user balance and commitments',()=>{
 const v={...pool,maxGrossExposure:Q,maxInventory:Q,minInventory:0n}
 assert.equal(O.maximum(v,'base','deposit',Q),P.target(pool))
 assert.equal(O.maximum(v,'base','deposit',1n),1n)
 assert.equal(O.maximum(v,'quote','withdraw',1n),pool.quote.available)
})
test('231 full hedge is flat across the six signed scenarios',()=>{
 const z={...inputs,margin:U,inventory:Q}
 for(const d of [-20,-10,-5,5,10,20]){
  assert.equal(P.scenario(z,d,100).impact,0n)
  assert.equal(P.scenario(z,d,null).impact,65n*Q*BigInt(d)/100n)
 }
})
test('231 partial hedge and changes in margin and inventory are independent',()=>{
 const s=P.scenario({...inputs,inventory:Q,margin:U},10,50,Q,9n*U)
 assert.equal(s.gross,3n*Q);assert.equal(s.margin,10n*U);assert.equal(s.net,Q)
 assert.equal(P.scenario({...inputs,inventory:0n},10,null,-1n),null)
 assert.equal(P.scenario({inventory:Q},10,null).net,null)
})
test('231 limit headroom uses a signed distance and a floor has no fake utilization',()=>{
 assert.deepEqual(P.utilization(5n,0n,true),{distance:5n,bps:null})
 assert.equal(P.utilization(2n,1n).distance,-1n)
 assert.equal(P.utilization(1n,10n,true).bps,1000n);assert.equal(P.utilization(null,10n),null)
})
test('231 current samples allow at most 30s and one older source can leave seven',()=>{
 assert.equal(O.cutoff({time:100000},100,100),130)
 assert.equal(O.cutoff({time:100000},100,77),107)
 assert.throws(()=>O.cutoff({time:107000},100,77))
})
test('231 a fresh review cannot silently extend a prior swap deadline',()=>{
 assert.equal(O.cutoff({time:105000},104,104,112),112)
 assert.throws(()=>O.cutoff({time:113000},113,113,112))
 assert.throws(()=>O.cutoff({time:105000},undefined,105))
})
test('231 unwrap requires the exact burn from the Treasury, not a transfer or mint',()=>{
 const hash='0x'+'ab'.repeat(32),blockHash='0x'+'cb'.repeat(32)
 const tx={from:pin.treasury,to:pin.base,data:O.wrapper.encodeFunctionData('withdraw',[10n])}
 const check=(a,b,n)=>L.event({tx,hash,kind:'unwrap'},{blockHash,logs:[{transactionHash:hash,address:tx.to,blockHash,
  ...O.wrapper.encodeEventLog('Transfer',[a,b,n])}]})
 const zero='0x'+'00'.repeat(20)
 assert(check(tx.from,zero,10n));assert(!check(tx.from,zero,9n));assert(!check(zero,tx.from,10n));assert(!check(tx.from,pin.amm,10n))
})
test('231 uncertain transaction persists across restart and never crosses networks',()=>{
 const rows=new Map(),storage={getItem:k=>rows.get(k),setItem:(k,v)=>rows.set(k,v)}
 const book=chain=>L.journal(storage,chain,pin.treasury)
 const p={tx:{from:pin.treasury},amm:pin.amm,kind:'swap',nonce:'0x5'}
 book(99801).reserve(p);assert(book(99801).pending());assert(!book(99901).pending())
 assert.throws(()=>book(99801).reserve(p),/pending/)
})
