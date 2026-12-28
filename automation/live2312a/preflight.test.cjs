'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {covered,fees}=require('../../vault/preflight2312a.cjs')
const c=require('../live239/release.json'),{snapshot,request,classify}=readCandidate()
function readCandidate(){
 const fs=require('node:fs'),file=require.resolve('../../vault/rpc2311c.cjs')
 let src=fs.readFileSync(file,'utf8')
 if(src.includes('const joined=new Map()'))return require(file)
 // The stock Node suite runs in the untouched checkout. Load the very
 // same 12A transforms for this module without modifying a protected file.
 require('./overlay.cjs')((name,from,to)=>{
  if(name!=='rpc2311c.cjs')return
  a.equal(src.split(from).length,2)
  src=src.replace(from,()=>to)
 })
 const moduleA={exports:{}}
 require('node:vm').compileFunction(src,['module','require'],{filename:file})(moduleA,require('node:module').createRequire(file))
 return moduleA.exports
}
test('same-block executor balance must agree before coverage',async()=>{
 const h={number:22,hash:'0x'+'23'.repeat(32),timestamp:Math.floor(Date.now()/1000)}
 const providers=['https://elysium.drpc.org',c.rpc[0]].map(source=>({source,send:async()=>c.chain,getBlock:async()=>h}))
 const state={block:h.number,anchor:h.hash,nonce:7n,marketNonce:4n,executorNative:BigInt(c.gasCap)*BigInt(c.gasPriceCap)}
 covered(c,state)
 for(const executorNative of [undefined,state.executorNative-1n])a.throws(()=>covered(c,{...state,executorNative}),/QUOTE_COVERAGE/)
 await a.rejects(snapshot({c,providers},true,p=>({...state,executorNative:p===providers[0]?2n:3n})),/RPC_DIVERGENCE/)
})
test('discount requires prior adapter before requesting approval',()=>{
 const s={nonce:0n,executorNative:1800000000000000n,adapter:'0x'}
 a.throws(()=>covered({...c,policy:'2312A'},s),/NO_PRIOR_TRADER/)
 covered(c,s)
})
function fixture(reason='THROTTLED',left=3000){
 const seen=[]
 let ok=true
 return {seen,detach:()=>{ok=false},opts:{
  valid:()=>ok,cooldown:()=>left,stage:()=>seen.push('stage'),
  sleep:async ms=>{a(ms>=left);seen.push(ms);left=0},
  read:async force=>{seen.push(force);if(force)throw Error('QUOTE_'+reason);return 'renewed'}
 }}
}
test('one read-only recovery after cooldown joins refreshed frame',async()=>{
 const f=fixture()
 a.equal(await fees(f.opts),'renewed')
 a.deepEqual(f.seen,[true,'stage',3025,false])
})
test('no retry for budget, integrity, unknown veto or a long cooldown',async()=>{
 for(const args of [['COVERAGE'],['INCONSISTENT'],['UNAVAILABLE'],['BUSY',8000]]){
  const f=fixture(...args)
  await a.rejects(fees(f.opts),/QUOTE_/);a.deepEqual(f.seen,[true])
 }
})
test('wallet or network changed during cooldown',async()=>{
 const f=fixture()
 await a.rejects(fees({...f.opts,sleep:f.detach}),/OBSOLETE/)
 a.deepEqual(f.seen,[true,'stage'])
})
test('two 409 responses end the precheck',async()=>{
 const f=fixture()
 let calls=0
 await a.rejects(fees({...f.opts,read:async()=>{calls++;throw Error('QUOTE_THROTTLED')}}),/QUOTE_THROTTLED/)
 a.equal(calls,2)
})
test('one inflight per source and pinned read, separate response ids, no sequential reuse',async t=>{
 let calls=0
 t.mock.method(global,'fetch',async(u,o)=>{calls++;return Response.json({id:JSON.parse(o.body).id,jsonrpc:'2.0',result:'0x1'})})
 const go=(id,url=c.rpc[0])=>request(url,{id,jsonrpc:'2.0',method:'eth_getBalance',params:[c.executor,'0x11']})
 const result=await Promise.all([go(1),go(2),go(3,'https://elysium.drpc.org')])
 a.deepEqual(result.map(x=>x.id),[1,2,3]);a.equal(calls,2)
 await go(4);a.equal(calls,3)
 a.equal(classify(200,{code:-32017}),'THROTTLED')
})
