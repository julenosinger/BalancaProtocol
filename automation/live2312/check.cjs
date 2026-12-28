'use strict'
const a=require('node:assert/strict'),{pathToFileURL}=require('node:url')
const M=require('../../vault/lp2311-model.cjs')
async function main(){
 const origin='https://prommx-2312-preview.julenosinger.workers.dev'
 a.equal(M.C.origin,origin)
 a.equal(M.enabled(),false)
 let cached,calls=0
 globalThis.caches={default:{match:async()=>cached?.clone(),put:async(k,r)=>{a(k.startsWith(origin+'/__fee_cooldown/'));cached=r}}}
 const waits=[],ctx={waitUntil:p=>waits.push(p)},env={EXECUTOR:{fetch:async(u,o)=>{
  a.equal(u,'https://private.invalid/intent/fees')
  a.equal(o.method,'GET')
  calls++
  return Response.json({error:'RPC_THROTTLED'},{status:409,headers:{'Retry-After':'4'}})
 }}}
 const run=async n=>(await import(pathToFileURL(process.argv[2])+'?isolate='+n)).default
 const get=app=>app.fetch(new Request(origin+'/intent/fees'),env,ctx)
 const first=await get(await run(1))
 a.equal(first.status,409)
 a.equal(first.headers.get('X-Quote-Class'),'rpc')
 await Promise.all(waits)
 const second=await run(2)
 const batch=await Promise.all(Array.from({length:32},()=>get(second)))
 a.equal(calls,1)
 a(batch.every(v=>v.status===429&&Number(v.headers.get('Retry-After'))>0))
 cached=new Response('rate',{headers:{'X-Fee-Scope':'2312','X-Fee-Retry':'1'}})
 a.equal((await get(await run(3))).status,409)
 a.equal(calls,2)
 // Read-only recovery is bounded, deduplicated and never applied to a veto.
 cached=undefined
 for(const [error,attempts,kind,after] of [
   ['RPC_UNAVAILABLE',2,'transport'],['CANDLE_ROLLOVER',2,'candles'],
   ['CONTEXT_UNAVAILABLE',2,'context'],['SOURCE_UNAVAILABLE',1,'source','7'],
   ['NONCE_OR_FUNDS',1,'other'],['WRONG_CHAIN',1,'other'],['INVALID_SIGNATURE',1,'other']
 ]){
  const app=await run(error)
  calls=0
  env.EXECUTOR.fetch=async(u,opts)=>{
   a.equal(opts.method,'GET')
   a.equal(u,'https://private.invalid/intent/fees')
   calls++
   return Response.json({error,privateMarker:1},{status:409,headers:after?{'Retry-After':after}:{}})
  }
  const replies=await Promise.all(Array.from({length:8},()=>get(app)))
  a.equal(calls,attempts)
  a.equal(replies[0].headers.get('X-Quote-Class'),kind)
  a.equal(Number(replies[0].headers.get('X-Quote-Attempts')),attempts)
  if(after)a(Number(replies[0].headers.get('Retry-After'))>=Number(after))
  for(const res of replies){
   a([409,429].includes(res.status))
   a.deepEqual(Object.keys(await res.json()),['error'])
  }
 }
 // Exercise the integrated browser journal with its actual 2311C recovery path.
 const profile=require('../live239/release.json')
 const {predict,encode}=require('../../vault/intent239.cjs')
 const owner='0x0000000000000000000000000000000000000001'
 const intent={owner,trader:predict(profile.router,profile.implementation,owner),receiver:owner,market:profile.amm,
  tokenIn:profile.tokens[0],tokenOut:profile.tokens[1],buy:false,size:'1',maxIn:'2',minOut:'1',maxPoolFee:'1',
  executorFee:'1',nonce:'7',marketNonce:'3',validAfter:'1',expires:'301'}
 const id=encode(profile,intent).digest
 const app=await run('refusal')
 let remoteReason='PROOF_REFUSED',stage='REFUSED',hash=null
 const status=async()=>{
  const reply=await app.fetch(new Request(origin+'/intent/'+id),{EXECUTOR:{fetch:async(u,options)=>{
   a.equal(u,'https://private.invalid/intent/'+id)
   a.equal(options,undefined)
   return Response.json({id,router:profile.router,chain:profile.chain,stage,hash,reason:remoteReason,timings:[234],privateMarker:1})
  }}})
  const v=await reply.json()
  a.equal(v.privateMarker,undefined);a.equal(v.timings,undefined)
  return v
 }
 a.equal((await status()).reason,'PROOF_REFUSED')
 remoteReason='sensitive unclassified data'
 a.equal((await status()).reason,'UNCLASSIFIED')
 stage='UNCERTAIN';a.equal((await status()).reason,undefined)
 stage='REFUSED';hash=id;a.equal((await status()).reason,undefined)
 hash=null;remoteReason='RPC_THROTTLED'
 const RPC=require('../../vault/rpc2311c.cjs'),prior=RPC.archive
 const ui=require('../../vault/intent239-ui.cjs')
 const row={id,stage:'AUTHORIZED',intent,startBlock:300}
 let writes=0,scans=0
 const ctxLocal={c:profile,owner,valid:()=>true,save:r=>{a.equal(r.id,id);writes++},remote:{status}}
 try{
  RPC.archive=async(ctx,r,scan)=>{
   scans++
   const providers=[1,2].map(()=>({send:async()=>profile.chain,getBlock:async()=>({number:299})}))
   return scan({...ctx,providers},r)
  }
  await ui.track(ctxLocal,row)
  await ui.track(ctxLocal,row)
  a.equal(writes,1);a.equal(scans,2);a.equal(row.stage,'AUTHORIZED')
  a.equal(row.reason,'REFUSED');a.equal(row.refusalCode,'RPC_THROTTLED');a(ui.pending(row))
  await a.rejects(ui.track({...ctxLocal,owner:profile.amm},row),/OWNER/)
  a.equal(writes,1)
 }finally{RPC.archive=prior}
 console.log('REFUSAL2312 PASS sanitized reason, no release before finality, no signature or delivery')
 const priority=require('../../vault/priority2312.cjs')
 const route=require('../../vault/intent-route239.cjs')
 priority.start(id)
 a(route.nextRead()>0)
 priority.observe({id,stage:'PENDING',hash:id})
 a.equal(route.nextRead(),0)
 console.log('PRIORITY2312 PASS automatic renewal yields after delivery until a transaction exists')
 const seen=new Map()
 globalThis.fetch=async(url,opt)=>{
  const {id,method}=JSON.parse(opt.body)
  a.equal(method,'eth_getStorageAt')
  seen.set(url,(seen.get(url)||0)+1)
  return Response.json({jsonrpc:'2.0',id,result:'0x'+'0'.repeat(64)})
 }
 for(const r of M.readers()){
  await r('eth_getStorageAt',[])
  await a.rejects(r('eth_sendRawTransaction',[]),/RPC_SCOPE/)
 }
 a.equal(seen.size,2)
 a.deepEqual([...seen.values()],[1,1])
 console.log('EDGE2312 PASS independent instances, 32 overlapping requests, expiration, no wallet or send RPC')
}
main().catch(e=>{console.error(e);process.exitCode=1})
