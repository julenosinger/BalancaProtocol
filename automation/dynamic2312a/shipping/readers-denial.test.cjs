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