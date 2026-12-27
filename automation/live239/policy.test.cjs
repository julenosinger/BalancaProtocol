'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const p=require('./policy.cjs')
const c=require('./release.json')
const E=require('../../vault/node_modules/ethers')
const v=require('../../vault/intent239.cjs')
const now=1798333080285
const levels=(price,size='10000000000000000')=>[{price,size}]
const tape={key:'mainnet',coin:'HYPE',chain:99901,index:159,started:now-500,book:{time:now,bids:levels('69390000000000000000'),asks:levels('69391000000000000000')},
 context:{received:now,mark:'69391000000000000000',oracle:'69402500000000000000'},
 external:{time:now-1000,index:159,chain:999,mark:'69391000000000000000',oracle:'69402500000000000000'}}
test('99901 isolated immutable release',()=>{
 for(const a of [c.router,c.executor,c.implementation,c.amm,c.mandate,c.proofs,...c.tokens])assert.equal(E.getAddress(a),a)
 assert.equal(c.implementation,E.getCreateAddress({from:c.router,nonce:1}))
 assert.equal(c.chain,99901)
 assert.equal(BigInt(c.gasCap)*BigInt(c.gasPriceCap),720000000000000n)
 assert.equal(p.gas(599000000n).maxFeePerGas,600000000n)
 assert.throws(()=>p.gas(599000001n))
 assert.throws(()=>p.gas(0n))
})
test('gas changes at source, no double counting unwrap or fixed tariff',()=>{
 const size=p.recycleSize(tape,now)
 assert(size>=p.FLOOR&&size<=BigInt(c.maxSize))
 assert(p.limit(tape,true,size,now).maximum<=p.BATCH)
 assert(p.limit(tape,false,2000000000000000n,now).minimum>120000n)
 for(const buy of [false,true]){
  const fee=(units,base)=>p.remuneration(buy,units,p.gas(base).maxFeePerGas,size)
  assert(fee(700000n,500000000n)<fee(750000n,500000000n))
  assert(fee(750000n,500000000n)<fee(750000n,510000000n))
  assert(fee(750000n,500000000n)<BigInt(c.executorFeeCaps[+buy]))
  assert.throws(()=>fee(1200001n,500000000n))
  assert.throws(()=>fee(0n,500000000n))
 }
 assert.throws(()=>p.remuneration(true,1200000n,600000000n,p.FLOOR-1n))
 assert.equal(p.remuneration(false,1200000n,600000000n,size),780000000000000n)
 const quote=p.schedule({base:500000000n,units:[750000n,750000n],tape,at:now})
 assert.equal(quote.until-quote.at,12000)
 console.log('FEE_MODEL_ONLY',JSON.stringify(quote))
})
test('no unverified or undercollateralized conversion',()=>{
 assert.throws(()=>p.recycleSize(tape,now+16000))
 assert.throws(()=>p.recycleSize({...tape,chain:99801},now))
 assert.throws(()=>p.recycleSize({...tape,external:null},now))
 assert.throws(()=>p.recycleSize({...tape,external:{...tape.external,mark:'71000000000000000000'}},now))
 assert.throws(()=>p.recycleSize({...tape,book:{...tape.book,asks:levels('69391000000000000000','1')}},now))
 const b={hash:'b',done:true,stage:'FINALIZED',executorFee:'35000',gasCost:'1',buy:true}
 const s={...b,hash:'s',executorFee:'500000000000000',buy:false}
 assert.deepEqual(p.ledger([b,s],[]),{usdc:35000n,whype:500000000000000n,overhead:2n})
 assert.throws(()=>p.ledger([b,b],[]))
 assert.throws(()=>p.ledger([{...s,stage:'INCLUDED'}],[]))
 assert.throws(()=>p.ledger([s],[{final:true,amount:'500000000000001',hash:'t',gasCost:'2'}]))
 assert.throws(()=>p.ledger([{...b,recycle:true,paid:'320000',received:String(p.FLOOR),executorFee:'0'}],[]))
})
test('fees are included once, signatures bind executor remuneration',()=>{
 const fee=p.schedule({base:500000000n,units:[750000n,750000n],tape,at:now}).executorFees
 const cfg={...c,executorFees:fee}
 for(const buy of [false,true]){
  const size=2000000000000000n,q=p.limit(tape,buy,size,now)
  const order=v.terms(cfg,E.Wallet.createRandom().address,{buy,size,budget:q.maximum+BigInt(fee[+buy]),minOut:q.minimum,maxPoolFee:q.maxPoolFee},{nonce:0,marketNonce:0,paused:false,timestamp:Math.floor(now/1000)})
  assert.equal(BigInt(order.maxIn)-BigInt(order.executorFee),q.maximum)
  assert.equal(order.executorFee,fee[+buy])
  const changed={...order,executorFee:String(BigInt(order.executorFee)+1n),maxIn:String(BigInt(order.maxIn)+1n)}
  assert.notEqual(v.encode(cfg,changed).digest,v.encode(cfg,order).digest)
 }
})
