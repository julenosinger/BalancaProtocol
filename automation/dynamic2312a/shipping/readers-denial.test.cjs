'use strict'
const {compiler,classify}=require('./readers-denial.cjs')
const test=require('node:test'),a=require('node:assert/strict')
test('a valid partial response and a paused retry preserve the veto and remaining cooldown',()=>{
 a.equal(typeof compiler(),'function')
 const now=100000
 const t={started:now,context:{received:now},book:{time:now,bids:[{}],asks:[]},
  account:{time:now},orders:{at:now},external:{time:now},errors:{}}
 const short={source:'HYPER_INFO_TEST',methods:['candleSnapshot'],http:200,reason:'INCOMPLETE_CANDLES'}
 const pause={...short,http:0,reason:'CANDLE_PAUSE',until:now+10250}
 a.deepEqual(classify(t,[short,pause],now),{error:'EMPTY_ASK',retryMs:10250})
 a.equal(classify(t,[pause],now).error,'CANDLES_UNAVAILABLE')
 a.equal(classify(t,[short],now+15000).error,'STALE')
 a.equal(classify(t,[short,{...short,http:503,reason:'TRANSPORT'}],now).error,'SOURCE')
 a.equal(classify(t,[short,{...short,http:429,reason:'LIMIT'}],now).error,'RPC_THROTTLED')
 a.equal(classify(t,[short,{...short,reason:'LEASE_EXPIRY'}],now).error,'LEASE_UNCONFIRMED')
 a.equal(classify(t,[short,{...short,reason:'BAD_CANDLES'}],now).error,'BAD_CANDLES')
 t.book.asks.push({})
 a.equal(classify(t,[short,pause],now).error,'INCOMPLETE_CANDLES')
})
test('empty Testnet book avoids candles without inferring that a transport pause was a quote',async()=>{
 const {ifLiquid,gateBook}=require('./readers-denial.cjs')
 const {contents}=gateBook(require.resolve('../../v5/state23.cjs'))
 a.ok(contents.includes('async function ifLiquid'))
 let count=0
 const read=async()=>{count++;return 'complete'}
 const t={started:10,book:{time:10,bids:[{}],asks:[]},orders:{at:10},context:{received:10},external:{time:10},account:{time:10}}
 const event={source:'HYPER_INFO_TEST',methods:['l2Book'],http:200,reason:'OK'}
 a.equal(await ifLiquid(t,read),null)
 a.deepEqual(classify(t,[event],10),{error:'EMPTY_ASK',retryMs:0})
 a.equal(classify(t,[{...event,http:503,reason:'TRANSPORT'}],10).error,'SOURCE')
 a.equal(classify(t,[event],15010).error,'STALE')
 a.equal(count,0)
 t.book.asks.push({})
 a.equal(await ifLiquid(t,read),'complete')
 a.equal(count,1)
 a.equal(classify(t,[event],10).error,'UNVERIFIED')
})