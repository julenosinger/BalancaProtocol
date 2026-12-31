'use strict'
const a=require('node:assert/strict'),test=require('node:test')
const money=require('./readers-price.cjs')
const {layout,scan}=require('./readers.cjs')
const {guard,readerSet}=require('./readers-route.cjs')
const {sha}=require('../audit/seal.cjs')
const E=require('../../../vault/node_modules/ethers')
const sample=require('../../../reports/prommx-2312/FINALIZED-SAMPLE.json')
test('the 12 public confirmations reproduce both historical Price2312A fees and costs',()=>{
 const rows=money.seed(),raw=money.archive(rows)
 a.equal(rows.length,12)
 a.deepEqual(money.verifyArchive(raw,sha(raw)),rows)
 const {table,reconcile}=new Function('E',money.source()+';return {table,reconcile}')(E)
 const ledger=reconcile(rows,sample.balance,sample.balance.nonce)
 a.deepEqual(table(ledger,rows,500000000n).map(r=>[r.fee,r.expected]),
   [[365802500000000n,341853500000000n],[40596n,375504000000000n]])
})
test('reject foreign fields, incorrect digests, missing nonces, duplicate receipts and tampered historical amounts',()=>{
 const rows=money.seed(),raw=money.archive(rows)
 a.throws(()=>money.verifyArchive(raw,'0'.repeat(64)),/ARCHIVE_PIN/)
 a.throws(()=>money.archive(rows.slice(1)),/ARCHIVE_COUNT/)
 const other=JSON.stringify(rows.map((r,j)=>j?r:{...r,foreign:1}))
 a.throws(()=>money.verifyArchive(other,sha(other)),/ARCHIVE_SHAPE/)
 a.throws(()=>money.archive(rows.map((r,j)=>j===1?{...r,hash:rows[0].hash}:r)),/ARCHIVE_ORDER/)
 a.throws(()=>money.archive(rows.map((r,j)=>j===1?{...r,nonce:6}:r)),/ARCHIVE_ORDER/)
 a.throws(()=>money.archive(rows.map((r,j)=>j?r:{...r,cost:String(BigInt(r.cost)*2n)})),/ARCHIVE_PREFIX/)
 a.throws(()=>scan('Review2312A signTransaction','Review2312A'),/READER_CAPABILITY/)
})
// Router fixtures exercise the Worker RPC contracts only. They never feed
// the market collector, ledger builder or reference/coverage attestations.
const items=layout()
const Reader=readerSet(class{constructor(env){this.env=env}},items)
const hash='0x'+'1'.repeat(64)
function fixture(p,now){
 const {id,chain,role,network:key,account:user}=p,main=key==='mainnet',index=main?159:135
 const state={contract:'VERIFIED_V5',signerHealth:'UNTESTED',paused:true,blockHash:hash,block:'0xa',marketId:p.marketId}
 const t={chain,key,index,coin:'HYPE',started:now,errors:{},orders:{at:now,user,all:0},fills:{user,complete:true},
  account:{time:now,user,position:'0',free:'0'},
  book:{time:now,bids:[{price:'1',size:'1'}],asks:[{price:'2',size:'1'}]},
  context:{index,szDecimals:2,received:now,mark:'1',oracle:'1'},
  external:{index,chain:main?999:998,time:now,account:user,position:'0',free:'0',hash,mark:'1',oracle:'1'}}
 const c={count:6,key,end:Math.floor(now/60000)*60000,rmsBps:'0'}
 const market={key,chain,writes:0,maySign:false,sample:{ready:true},started:now,dedicated:{complete:true,orders:0,at:now},
  prices:{hash,index,time:now,infoAt:now,agree:true,validSpread:true}}
 const v={scope:'READ_ONLY_02',chain:99901,writes:0,maySign:false,executable:false,certified:0,deploymentAllowed:false,
  blockNumber:32750802,feeSell:'1',feeBuy:'1',gasSell:'1',gasBuy:'1'}
 return {scope:'UNSIGNED',writes:0,maySign:false,certified:0,chain,...(id>=7?{role}:{id,executable:false}),
  value:id>=7?{t,c}:id===2?v:id===3||id===6?state:id===5?{market}:{tape:t}}
}
test('exactly 14 distinct read-only service grants, with four R0 roles per chain',async()=>{
 a.equal(new Set(items.map(p=>p.binding)).size,14)
 for(const chain of [99801,99901]){
  const roles=items.filter(p=>p.id>=7&&p.chain===chain).map(p=>p.role).sort()
  a.deepEqual(roles,['reconciler','reporter','verifier','witness'])
 }
 const env=Object.fromEntries(items.map(p=>[p.binding,{[p.method]:async()=>fixture(p,Date.now())}]))
 const svc=new Reader(env)
 for(const p of items){
  a.ok(E.isAddress(p.account)&&p.account!==E.ZeroAddress)
  const x=await svc.read(p.id)
  a.ok(x.id===p.id&&x.value&&!x.maySign&&!x.executable&&!x.writes&&!x.certified)
 }
 a.equal((await svc.market('mainnet')).id,1)
 a.equal((await svc.market('testnet')).id,4)
 a.equal((await svc.reviewCost()).id,2)
 a.equal((await svc.state('mainnet')).id,3)
 a.equal((await svc.state('testnet')).id,6)
 a.equal(svc.fetch().status,404)
 for(const f of [()=>svc.market(99801),()=>svc.state('other'),()=>svc.read('2'),()=>svc.read(0),
  ()=>svc.read(1,'account'),()=>svc.reviewCost({}),()=>svc.index(1),()=>svc.pages(Date.now())])await a.rejects(f,/SCOPE/)
})
test('differentiate unavailable book, invalid source, stale data, price divergence and budget pressure',async()=>{
 const p=items[0],now=Date.now()
 for(const [reason,patch] of [
  ['EMPTY_ASK',t=>{t.book.asks=[]}],['EMPTY_BID',t=>{t.book.bids=[]}],
  ['EMPTY_BOOK',t=>{t.book.asks=[];t.book.bids=[]}],['STALE',t=>t.book.time-=15000],
  ['ACCOUNT',t=>t.orders.all++],['SOURCE',t=>t.errors.book='TIMEOUT'],
  ['DIVERGENCE',t=>t.external.mark='2'],['HISTORY',t=>t.fills.complete=false]
 ]){
  const x=fixture(p,now)
  patch(x.value.tape)
  a.throws(()=>guard(p,x,now),new RegExp(reason))
 }
 const row=fixture(items[6],now)
 row.value.c.count=5
 a.throws(()=>guard(items[6],row,now),/INCOMPLETE_CANDLES/)
 row.role='other'
 a.throws(()=>guard(items[6],row,now),/IDENTITY/)
 const svc=new Reader({[p.binding]:{inspect:async()=>({error:'RPC_THROTTLED',retryMs:18000})}})
 const result=await svc.market('mainnet')
 a.ok(result.error==='RPC_THROTTLED'&&result.retryMs===18000&&!result.executable)
})