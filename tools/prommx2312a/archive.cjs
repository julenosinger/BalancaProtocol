'use strict'
// Standalone provenance check. No substitution for the fixed Price2312A source pair.
// Only pre-existing public Mainnet receipts and the historical executor are eligible.
const a = require('node:assert/strict')
const {createHash} = require('node:crypto')
const {client,reason,origins} = require('./elysium.cjs')
const {executor} = require('../../automation/live239/release.json')
const {reference,auditRow} = require('../../automation/lab/read02.cjs')
const {continuation} = require('../../automation/lab/continuity02.cjs')
const {archive} = require('../../automation/dynamic2312a/shipping/readers-price.cjs')
const {records}=reference()
const qty=n=>typeof n==='number'?'0x'+n.toString(16):n
const pin='bbd5ba7a1bf6628f0eaec6e160f2e2697b1b6ae0f9b7887c53826fb33b20ed1c'
function source(url){
 const request=client(url),seen=new Set(),hashes=new Set(records.map(r=>r.hash))
 let reads=0
 async function send(method,params){
  if(++reads>160)throw Error('READ_CAP')
  if(method==='eth_getTransactionReceipt'||method==='eth_getTransactionByHash')a.ok(hashes.has(params[0]))
  const out=await request(method,params)
  if(method==='eth_getBlockByNumber'&&params[1]===true){
   for(const t of out.transactions)if(t.from?.toLowerCase()===executor.toLowerCase())hashes.add(t.hash)
  }
  return out
 }
 const block=async n=>{
  const b=await send('eth_getBlockByNumber',[qty(n),false])
  return {...b,number:Number(b.number)}
 }
 const nonce=async h=>Number(BigInt(await send('eth_getTransactionCount',[executor,qty(h)])))
 async function authenticate(){
  a.equal(BigInt(await send('eth_chainId',[])),99901n)
  a.ok((await block('finalized')).number>=records.at(-1).block)
  const proof=[]
  for(const row of records){
   const r=await send('eth_getTransactionReceipt',[row.hash])
   const t=await send('eth_getTransactionByHash',[row.hash])
   proof.push(auditRow(row,t,r,await block(row.block),seen))
  }
  a.equal(seen.size,30)
  return proof
 }
 return {send,block,nonce,seen,authenticate,stats:()=>({host:new URL(url).hostname,reads,events:seen.size})}
}
const peers=origins.slice(1).map(source)
async function reconcile(){
 const [u,v]=await Promise.all(peers.map(x=>x.authenticate()))
 a.deepEqual(u,v)
 const rows=records.concat(await continuation(peers,records.length))
 const raw=archive(rows)
 const digest=createHash('sha256').update(raw).digest('hex')
 a.equal(rows.length,15)
 a.ok(peers.every(p=>p.seen.size===3*rows.filter(r=>r.kind==='settle').length))
 if(digest!==pin)throw Error('LEDGER_CHANGED')
 console.log('ARCHIVE02 VERIFIED',rows.length,digest,'HISTORICAL_ONLY')
}
reconcile().catch(e=>{console.log('ARCHIVE02 STOP',reason(e));process.exitCode=1})
 .finally(()=>console.log('ARCHIVE02 SOURCES',JSON.stringify(peers.map(x=>x.stats()))))
