'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {handoff,pressure}=require('./reservation.cjs')
const {history,replay}=require('./fee-history.cjs')
const {table,rate}=require('../live2312a/policy.cjs')
const {reconcile}=require('../live2311/ledger2311a.cjs')
test('02 public Price2312A projections and 143 archived attempts, never an order',()=>{
 const result=replay()
 a.deepEqual(result,{result:'HISTORICAL_POLICY_ONLY',receipts:12,quoteChecks:3,pairs:10,
   attempts:143,errors:76,matchedReads:67,executable:false,certified:0,deploymentAllowed:false})
 console.log('ARCHIVE',JSON.stringify(result))
})
test('no invented initialization, no reused receipt, no waiver of conversion',()=>{
 const {records,ledger}=history()
 const f=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
 a.throws(()=>table(ledger,[],500000000n),/HISTORY/)
 a.throws(()=>rate(ledger,records.filter(x=>x.kind!=='unwrap'),false,500000000n),/UNWRAP_HISTORY/)
 a.throws(()=>reconcile([...records,records[0]],f.balance,f.balance.nonce))
 a.throws(()=>reconcile(records,f.balance,f.balance.nonce+1))
 for(const buy of [true,false]){
   const records2=structuredClone(records)
   const rows=records2.filter(r=>r.kind==='settle'&&r.buy===buy)
   rows.at(-1).hash=rows.at(-2).hash
   a.throws(()=>rate(ledger,records2,buy,500000000n),/HISTORY/)
   a.throws(()=>rate(ledger,records,buy,507000001n),/GAS_PRICE/)
 }
})
test('02 original engine fails in a fresh offline DB before provider use; no credential generated',()=>{
 const {DatabaseSync}=require('node:sqlite')
 const db=new DatabaseSync(':memory:')
 const sql={exec:(q,...p)=>({toArray:()=>db.prepare(q).all(...p)})}
 // Only initialization DDL is expected, and only in the transient DB.
 const storage={exec(q,...args){if(q.startsWith('CREATE TABLE')){db.exec(q);return {toArray:()=>[]}}return sql.exec(q,...args)}}
 const original=require('../live239/engine.cjs')
 let calls=0
 const rpc=()=>new Proxy({},{get(){calls++;throw Error('UNEXPECTED_RPC')}})
 try{
   a.throws(()=>original.make(storage,Object.freeze({}),[rpc(),rpc()]),e=>
     /privateKey|private key|invalid BytesLike|invalid.*key|invalid.*wallet/i.test(e.message))
   a.equal(calls,0)
   for(const name of ['journal','offers'])a.equal(db.prepare('SELECT count(*) AS n FROM '+name).get().n,0)
 }finally{db.close()}
})
const request=()=>({op:'start',source:'HYPER_INFO_TEST',id:randomUUID(),units:2,rank:3,weight:1,candle:false})
async function run(mode){
 const start=request(),log=[],ctrl=new AbortController()
 let done=false,t=0
 if(mode==='pre')ctrl.abort()
 const result=await handoff({start,signal:ctrl.signal,ended:()=>done,clock:()=>t,call:async x=>{
  log.push(x)
  if(mode==='ambiguous')throw Error()
  if(x.op==='release'){
    a.equal(x.id,start.id);a.equal(x.source,start.source);a.equal(x.inconclusive,true)
    if(mode==='lost-release')throw Error()
    return {closed:mode!=='expired'}
  }
  if(mode==='aborted')ctrl.abort()
  if(mode==='deadline')t=2400
  if(['returned','lost-release','expired'].includes(mode))done=true
  if(mode==='denied')return {why:'BUSY',wait:1000}
  return {admit:true}
 }})
 ctrl.abort()
 return [result.state,log.map(v=>v.op)]
}
for(const [mode,state,n] of [['pre','BEFORE_START',0],['ambiguous','UNKNOWN',1],['denied','DENIED',1],
 ['ok','HANDOFF',1],['deadline','ABANDONED',2],['aborted','ABANDONED',2],['returned','ABANDONED',2],
 ['lost-release','UNCONFIRMED',2],['expired','UNCONFIRMED',2]])
 test('lease handoff '+mode,async()=>a.deepEqual(await run(mode),[state,['start','release'].slice(0,n)]))
test('no sender, unsupported provider, release or bad identity at admission',async()=>{
 for(const p of [{op:'release'},{op:'submit'},{source:'UNLISTED'},{id:'wrong'},{weight:-1},{rank:4}]){
   let n=0
   await a.rejects(handoff({start:{...request(),...p},ended:()=>false,call:async()=>n++}),/LEASE_INPUT/)
   a.equal(n,0)
 }
})
test('all supplied counter sets reconcile independently without financial credit',()=>{
 const all=require('./observations.json')
 for(const run of all){
  a.equal(run.rows.length,14)
  const sum=run.rows.reduce((s,r)=>r.map((v,i)=>v+(s[i]||0)),[])
  a.deepEqual(sum,run.total)
  for(const r of run.rows){
   a.equal(r[0],r[1]+r[2]+r[6])
   a.ok(r[1]>=r[3]&&r[1]>=r[4])
  }
 }
 const obs=all[2]
 a.deepEqual(obs.rows.map((r,i)=>r[1]!==r[4]?i+1:0).filter(Boolean),[10])
 a.equal(obs.rows.reduce((s,r)=>s+r[7],0),39)
 a.equal(obs.rows.reduce((s,r)=>s+r[8],0),10)
 for(const r of obs.rows)a.equal(r[2],r[7]+r[8])
})
