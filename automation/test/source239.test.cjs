'use strict'
const a=require('node:assert/strict'),test=require('node:test')
const {observe}=require('../live.cjs'),{profiles}=require('../networks.cjs')
const {sourceIssue}=require('../v5/source239.cjs')
const {failure}=require('../v5/failure235.cjs')
const {inspectTape}=require('../activation21/guards.cjs')
const {gather}=require('../v5/operations232.cjs')
const spec=profiles.mainnet,external=async()=>({chain:999,index:159,hash:'0x'+'1'.repeat(64)})
function ctx(i=159,d=2){
 const universe=Array.from({length:i},(_,n)=>({name:'x'+n})).concat({name:'HYPE',szDecimals:d})
 return Response.json([{universe},universe.map(()=>({markPx:'1',oraclePx:'1',funding:'0'}))])
}
const run=reply=>observe('mainnet',async(_,o)=>JSON.parse(o.body).type==='metaAndAssetCtxs'?reply():Response.json({coin:'HYPE',time:Date.now(),levels:[[],[]]}),external)
for(const [title,reply,expected] of [
 ['valid context',()=>ctx(),null],
 ['rate limit',()=>new Response('',{status:429}),'RPC_THROTTLED'],
 ['rate limit and delay',()=>new Response('',{status:429,headers:{'Retry-After':'2'}}),'RPC_THROTTLED'],
 ['service down',()=>new Response('',{status:503}),'CONTEXT_UNAVAILABLE'],
 ['timeout',()=>{throw Error('timed out')},'TIMEOUT'],
 ['offline',()=>{throw TypeError('fetch failed')},'CONTEXT_UNAVAILABLE'],
 ['malformed',()=>Response.json([]),'INVALID_CONTEXT'],
 ['wrong index',()=>ctx(135),'SOURCE_IDENTITY'],
 ['wrong precision',()=>ctx(159,3),'SOURCE_IDENTITY']
])test('239 context '+title,async()=>{
 const t=await run(reply)
 a.equal(sourceIssue(t,spec),expected)
 if(expected){
  a.throws(()=>inspectTape(t,spec),/SOURCE_IDENTITY/)
  a.deepEqual(failure(Error(expected),'witness','evidence'),{error:expected,role:'witness',stage:'evidence'})
 }
})
test('239 identity faults override transport errors and stale fallback',async()=>{
 const t=await run(()=>ctx())
 t.errors.context='TIMEOUT'
 a.equal(sourceIssue(t,spec),'TIMEOUT')
 a.equal(sourceIssue({...t,chain:99801},spec),'SOURCE_IDENTITY')
 a.equal(sourceIssue({...t,external:{...t.external,chain:998}},spec),'SOURCE_IDENTITY')
 a.equal(sourceIssue({...t,external:{...t.external,account:'X'}},spec,'Y'),'UNVERIFIED_ACCOUNT')
 a.equal(sourceIssue({...t,external:undefined,errors:{external:'REORG'}},spec),'REORG')
 a.equal(sourceIssue(null,spec),'SOURCE_UNAVAILABLE')
})
test('239 drains all evidence requests before the lease can close',async()=>{
 const lanes=['witness','reconciler','reporter','verifier'],done=[],samples={}
 const mock=Object.fromEntries(lanes.map(k=>[k,{async observe(){
  if(k!=='witness')await new Promise(f=>setTimeout(f,5))
  done.push(k)
  if(k==='witness')throw Error('RPC_THROTTLED')
  if(k==='verifier')throw Error('SOURCE_IDENTITY')
  return {}
 }}]))
 await a.rejects(gather(lanes,mock,{},samples,async()=>{}),e=>e.role==='verifier'&&e.stage==='evidence'&&e.error==='SOURCE_IDENTITY')
 a.deepEqual(done.sort(),[...lanes].sort())
 a.deepEqual(samples,{})
})
test('239 omit only historical fills from atomic round',async()=>{
 for(const atomic of [true,false]){
  const names=[]
  const request=async(_,o)=>{const {type}=JSON.parse(o.body);names.push(type);return type==='metaAndAssetCtxs'?ctx():Response.json([])}
  await observe('mainnet',request,external,{schema:'balanca.atomic/5',chain:99901,network:'mainnet',roles:{account:'A'},source:{chain:999,asset:159}},{atomic})
  a.deepEqual(names.sort(),['clearinghouseState','l2Book','metaAndAssetCtxs','openOrders',...atomic?[]:['userFillsByTime']].sort())
 }
})
