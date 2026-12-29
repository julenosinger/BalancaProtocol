'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {identity,deliver,reconcile,checkFrame}=require('./client.cjs')
const pool='0x'+'11'.repeat(20),owner='0x'+'22'.repeat(20),market='0x'+'33'.repeat(32)
const cfg={chain:99801,pool,owner,market}
const map=new Map()
const store={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}
const hash='0x'+'01'.repeat(32),digest='0x'+'02'.repeat(32),key=identity(cfg)
test('no fallback across a chain, market, contract or account',()=>{
 for(const other of [{chain:99901},{market:hash},{pool:owner},{owner:pool}])a.notEqual(key,identity({...cfg,...other}))
 a.throws(()=>identity({...cfg,chain:999}))
})
for(const delay of [5,12,16,35,60,120,180]) test('wallet delay '+delay+'s',()=>{
 const read=()=>checkFrame({observed:10,validUntil:25},BigInt(10+delay))
 if(delay>15) a.throws(read,/Expired/)
 else a.doesNotThrow(read)
})
test('timeout never retransmits and requires agreement on intent, receipt and block',async()=>{
 let calls=0
 const send=async()=>{calls++;throw Error('lost response')}
 await a.rejects(deliver({store,key,digest,send}),/lost response/)
 await a.rejects(deliver({store,key,digest,send}),/Reconcile/)
 a.equal(calls,1)
 const r={source:'first',digest,hash,gas:1n,cost:5n,block:hash,revision:3n,kind:'swap'}
 for(const diff of [{gas:2n},{digest:hash},{block:digest},{revision:2n},{cost:6n},{hash:digest}])
   a.throws(()=>reconcile(store,key,r,{...r,source:'second',...diff}))
 a.throws(()=>reconcile(store,key,r,{...r}))
 reconcile(store,key,r,{...r,source:'second'})
 a.equal(map.size,0)
})
test('journal failure prevents delivery',async()=>{
 let sent=false
 await a.rejects(deliver({store:{getItem:()=>null,setItem:()=>{throw Error('storage')}},key,digest,send:()=>{sent=true}}))
 a.equal(sent,false)
})

const {observe}=require('./observation.cjs')
const end=600000
const rows=Array.from({length:6},(_,i)=>({s:'HYPE',i:'1m',c:'67',t:end-360000+i*60000,T:end-300001+i*60000}))
const source={pages:[rows],observed:end+1000,now:end+2100,sourceChain:998,asset:135,readBlock:hash,
 bids:[[67000000n,100n],[66900000n,200n],[60000000n,400n]],asks:[[67010000n,100n]],oracle:67000000n}
test('two complementary reads of the same closed interval, with bounded external depth',()=>{
 const today=observe(source)
 a.deepEqual(observe({...source,pages:[rows.slice(0,4),rows.slice(3)]}),today)
 a.equal(today.bidDepth,300n)
 a.equal(today.bid,66900000n)
 a.equal(today.askDepth,100n)
 a.equal(today.volatilityBps,0n)
})
test('freshness, conflicts, missing rows and minute turnover stop pricing',()=>{
 a.throws(()=>observe({...source,pages:[rows.slice(1)]}),/INCOMPLETE/)
 a.throws(()=>observe({...source,pages:[rows,[{...rows[0],c:'69'}]]}),/CONFLICT/)
 a.throws(()=>observe({...source,observed:end-1}),/Expired/)
 a.throws(()=>observe({...source,now:end+16000}),/Expired/)
 a.equal(observe({...source,observed:end+55000,now:end+56000}).validUntil,659n)
})
test('no mixed chains, empty books, crossed or unordered depth',()=>{
 for(const diff of [{asset:159},{asks:[]},{asks:[[66999999n,1n]]},{bids:[...source.bids].reverse()},{readBlock:'0x'}])
  a.throws(()=>observe({...source,...diff}))
})

test('book price uses only executable levels, depth remains independent of order size',()=>{
 const book={...source,bids:[[67000000n,50n],[66665000n,50n]],asks:[[67000000n,50n],[67335000n,50n]]}
 for(const buy of [false,true]){
  const tiny=observe({...book,size:1n,buy})
  const all=observe({...book,size:100n,buy})
  a.equal(tiny.bid,67000000n);a.equal(tiny.ask,67000000n)
  a.equal(tiny.book,all.book)
  a.equal(tiny.bidDepth,100n);a.equal(tiny.askDepth,100n)
  a.equal(buy?all.ask:all.bid,buy?67167500n:66832500n)
  a.throws(()=>observe({...book,size:101n,buy}),/depth/)
 }
})
test('a valid time interval cannot straddle the next candle',()=>{
 a.throws(()=>checkFrame({observed:55,validUntil:62},56n),/Expired/)
})
