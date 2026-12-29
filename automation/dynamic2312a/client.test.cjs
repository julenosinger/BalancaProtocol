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
 const r={digest,hash,gas:1n,cost:5n,block:hash,revision:3n,kind:'swap'}
 for(const diff of [{gas:2n},{digest:hash},{block:digest},{revision:2n},{cost:6n},{hash:digest}])
   a.throws(()=>reconcile(store,key,r,{...r,...diff}))
 reconcile(store,key,r,{...r})
 a.equal(map.size,0)
})
test('journal failure prevents delivery',async()=>{
 let sent=false
 await a.rejects(deliver({store:{getItem:()=>null,setItem:()=>{throw Error('storage')}},key,digest,send:()=>{sent=true}}))
 a.equal(sent,false)
})
