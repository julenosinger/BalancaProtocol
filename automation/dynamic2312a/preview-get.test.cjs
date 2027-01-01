'use strict'
const {test}=require('node:test')
const a=require('node:assert/strict')
const {compileFunction}=require('node:vm')
const {change,reproduce}=require('./preview-get.cjs')
const [,cool,backoff,reason,reply,retry,ok]=change.edits.map(p=>p[1])
// Compile only the literal snippets checked into this test's companion file.
// No Worker source or server responses are evaluated.
const read=compileFunction([
 'const attempts=1,deadline=6000,now=()=>0,delay=250',
 'const retryHint=r=>Number(r.headers.get("Retry-After"))*1000||0',
 'const faultKind=()=>category',
 'const denied=(error,status,until)=>({error,status,until})',
 'let cooled',
 'function rejectQuote(status,error,until){',cool,
 ' return {status,until,headers:new Map()}}',
 ok,reason,
 ' const error="blocked"',
 retry,' return "retry"',' }',reply,
 ' function again(){',backoff,',"backoff",0)}',
 ' return {reply,again:again()}','}',
 'return "ok"'
].join('\n'),['r','body','retry','category'])
function run(status,error,seconds,retry=false){
 const headers=new Map(seconds===undefined?[]:[['Retry-After',String(seconds)]])
 return read({status,ok:status===200,headers},{error},retry,'fixture')
}
test('99901 GET change refuses any unrecognized Worker input',()=>{
 a.deepEqual([change.chain,change.method,change.path],[99901,'GET','/intent/fees'])
 a.throws(()=>reproduce(''),/PREVIEW_BASE/)
 a.throws(()=>reproduce(change.after.sha256),/PREVIEW_BASE/)
 a.equal(change.edits.length,7)
 a.ok(!change.edits[0][1].includes('CANDLE'))
})
test('GET retains HTTP status and limits reason disclosures',()=>{
 for(const code of [409,429,503]){
  for(const reason of ['CANDLES_UNAVAILABLE','GAS_REVIEW','V5_BOOK_LIMIT','REDUCTION_ONLY','ECONOMIC_AUTHORIZATION_REQUIRED']){
   const {reply,again}=run(code,reason,7)
   a.equal(reply.status,code)
   a.equal(again.status,code)
   a.equal(again.until,7000)
   a.equal(reply.headers.get('X-Quote-Reason'),reason)
  }
  for(const err of ['DO_NOT_FORWARD',{},['GAS_REVIEW']])a.equal(run(code,err).reply.headers.size,0)
 }
 a.equal(run(409,'CANDLES_UNAVAILABLE').reply.until,2500)
 a.equal(run(503,'CANDLE_UNAVAILABLE',1).reply.until,2500)
})
test('GET handles Retry-After including zero, preserving a normal 200',()=>{
 a.equal(run(200),'ok')
 a.equal(run(200,null,5).status,503)
 a.equal(run(503,'RPC_UNAVAILABLE',0,true).reply.status,503)
 a.equal(run(409,'STATE_CHANGED',10,true).reply.until,10000)
 a.equal(run(409,'STATE_CHANGED',undefined,true),'retry')
})
