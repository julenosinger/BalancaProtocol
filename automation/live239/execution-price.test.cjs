'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const q=require('./execution-price.cjs'), c=require('./release.json')
const now=1798333080285,n=2000000000000000n
const frame={market:c.amm,plan:c.planHash,chain:c.chain,at:now,until:now+10000,hash:E.id('example'),height:888,
 state:{economicExposure:'10000000000000000',target:'20000000000000000',maxSize:c.maxSize,whype:'10000000000000000',usdc:'700000'},
 feed:{oracle:'69400000',mark:'69400000',time:String(Math.floor(now/1000)),depth:'2000000000000000000',volatility:'2',funding:'1',slippage:'5',spread:'2'}}
test('the verified pool price drives the buy limit while showing the comparable external book',()=>{
 const buy=q.quote(frame,true,n,now)
 const book={value:138939n,maximum:139633n,minimum:n,maxPoolFee:140n}
 const out=q.protect(buy,book,true)
 assert(out.value>book.maximum)
 assert.equal(out.external,book.value)
 assert(out.fee<=out.maxPoolFee)
 assert(out.maximum*10000n<=out.value*10050n&&(out.maximum+1n)*10000n>out.value*10050n)
 const observed={value:139533n,fee:140n,minimum:n,maximum:140230n,maxPoolFee:141n}
 const comparison=q.protect(observed,{value:137994n,minimum:n,maximum:138684n,maxPoolFee:139n},true)
 assert(139552n<=comparison.maximum&&140n<=comparison.maxPoolFee)
 assert.equal(comparison.value-comparison.external,1539n)
})
test('sales preserve the stronger floor and tighter fee cap',()=>{
 const sale=q.quote(frame,false,n,now)
 const checked=q.protect(sale,{value:sale.value,minimum:sale.minimum+1n,maximum:n,maxPoolFee:sale.fee},false)
 assert(checked.minimum*10000n>=sale.value*9950n)
 assert.equal(checked.minimum,sale.minimum+1n)
 assert.equal(checked.maxPoolFee,sale.fee)
 assert.throws(()=>q.protect(sale,{value:sale.value+1n,minimum:sale.value+1n,maximum:n,maxPoolFee:sale.fee},false),/V5_BOOK_LIMIT/)
})
test('block stale or invalid quotes before wallet review',()=>{
 for(const bad of [{height:0},{market:c.router},{chain:99801},{hash:E.ZeroHash},{plan:E.ZeroHash},{until:now},{feed:{...frame.feed,time:'1'}},
  {state:{...frame.state,whype:'1999999999999999'}},{state:{...frame.state,maxSize:'9'}}])
  assert.throws(()=>q.quote({...frame,...bad},true,n,now))
})
test('largest quote that fits the USDC budget after fee and 50 bps',()=>{
 const size=q.fundedSize(frame,320000n,3800000000000000n,now)
 assert(size>=3800000000000000n&&q.quote(frame,true,size,now).maximum<=320000n)
 assert(size===BigInt(c.maxSize)||q.quote(frame,true,size+1n,now).maximum>320000n)
 assert.throws(()=>q.fundedSize({...frame,state:{...frame.state,whype:'3799999999999999'}},320000n,3800000000000000n,now))
})

test('sale requires liquidity for both net proceeds and the pool fee',()=>{
 const q0=q.quote(frame,false,n,now)
 const sell=usdc=>q.quote({...frame,state:{...frame.state,usdc:String(usdc)}},false,n,now)
 assert.throws(()=>sell(q0.value),/NO_LIQUIDITY/)
 assert.throws(()=>sell(q0.gross-1n),/NO_LIQUIDITY/)
 assert.deepEqual(sell(q0.gross),q0)
})
