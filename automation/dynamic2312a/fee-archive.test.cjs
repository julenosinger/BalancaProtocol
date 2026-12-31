'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {batch,checkpoint,explorer}=require('./fee-archive.cjs')
const archive=require('../v5/testnet-history233.json')
const {receiptURL}=require('../../worker/explorer234.cjs')
const tag=n=>'0x'+BigInt(n).toString(16)
function receipt(i){
 const row=archive.history[i]
 return {result:{transactionHash:row.tx,blockHash:row.hash,blockNumber:tag(row.height),
  transactionIndex:tag(row.idx),gasUsed:tag(row.bill.used),effectiveGasPrice:tag(row.bill.effectiveWei),status:'0x1'}}
}
test('only the fixed API may supply evidence for an exact member of the eight finalizations',async()=>{
 let calls=0
 const read=async(url,opt)=>{
  a.equal(url,receiptURL('testnet',archive.hashes[calls]))
  a.equal(opt.redirect,'manual')
  a.equal(opt.credentials,'omit')
  return Response.json(receipt(calls++))
 }
 for(let i=0;i<8;i++)a.equal((await explorer(i,read)).kind,'MATCH')
 for(const i of [-1,8,'1'])await a.rejects(explorer(i,read),/INDEX/)
 a.equal(calls,8)
})
test('conflicting, missing and throttled receipts cannot masquerade as offline evidence',async()=>{
 for(const key of Object.keys(receipt(0).result)){
  const v=receipt(0)
  v.result[key]='0x0'
  await a.rejects(explorer(0,async()=>Response.json(v)),/CONFLICT/)
 }
 for(const [status,headers] of [[308,{location:'https://invalid.invalid'}],[429,{}],[503,{'retry-after':'20'}],[403,{}]]){
  let calls=0
  await a.rejects(explorer(0,async()=>{calls++;return new Response(null,{status,headers})}),/HTTP_|THROTTLED/)
  a.equal(calls,1)
 }
 await a.rejects(explorer(0,async()=>Response.json({error:{code:-32005}})),/THROTTLED/)
 await a.rejects(explorer(0,async()=>Response.json({result:null})),/CONFLICT/)
 a.deepEqual(await explorer(0,async()=>new Response(null,{status:503})),{kind:'UNAVAILABLE',status:503})
})
test('a separate historical checkpoint must be read-only and span every inclusion',()=>{
 const block={number:tag(archive.finalized.height),hash:archive.finalized.hash,timestamp:'0x1000'}
 const c={block,finalized:block,source:'Alchemy',scope:'HISTORICAL_ONLY',chain:99801,maySign:false,writes:0}
 const doc={key:'testnet',chain:99801,maySign:false,writes:0,authenticatedCheckpoint:c}
 a.equal(checkpoint(doc),c)
 for(const bad of [{source:'Wallet'},{scope:'LIVE'},{maySign:true},{writes:1},{chain:99901},
  {finalized:{...block,number:'0x1'}},{finalized:{...block,hash:archive.history[2].hash}}]){
  a.throws(()=>checkpoint({...doc,authenticatedCheckpoint:{...c,...bad}}),/CHECKPOINT/)
 }
})
test('RPC evidence cannot borrow an ID, retry a throttle or hide contradictory fields',()=>{
 const row=id=>({jsonrpc:'2.0',id,result:2*id}),asks=[{id:1},{id:2}]
 a.deepEqual(batch([row(2),row(1)],asks),[2,4])
 for(const bad of [[row(1),row(1)],[row(1),row(3)],[row(1)],[row(1),{...row(2),error:null}]])
  a.throws(()=>batch(bad,asks))
 a.throws(()=>batch([row(1),{...row(2),error:{code:-32017}}],asks),/THROTTLED/)
})
