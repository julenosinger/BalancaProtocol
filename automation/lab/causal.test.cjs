'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const fs=require('node:fs'),{AsyncLocalStorage}=require('node:async_hooks')
const {preview,observe,privateBuild}=require('../live2312a/trace.cjs')
const policy=require('../live2312a/reliability.cjs')
const base=fs.readFileSync(require.resolve('../../worker/parallel2312a.mjs'),'utf8')
const id=()=>crypto.randomUUID()+'.1'
const req=trace=>new Request('https://private.invalid/intent/fees',{
 headers:{'x-internal-2312a':'v1','x-quote-observation':trace}})
test('seal original build and reject unverified private modules',()=>{
 a.throws(()=>preview(base+' '),/DRIFT/)
 a.throws(()=>privateBuild('','',''),/PIN/)
 a.equal(preview(base).split('export default {')[1],base.split('export default {')[1])
})
test('quote to private meter, cause, status and local backoff without request values',async()=>{
 for(const [reason,http,code,hint,count,expect] of [
  ['RPC_THROTTLED',429,null,null,1,'PROVIDER_429'],['RPC_THROTTLED',200,-32005,null,1,'RPC_LIMIT'],
  ['TIMEOUT',null,null,null,3,'TIMEOUT'],['RPC_UNAVAILABLE',503,null,'9',1,'RETRY_AFTER']]){
  const rows=[],observer=observe(new AsyncLocalStorage(),x=>rows.push(x))
  const c=observer.meter(policy,'PUBLICNODE')
  const batch=[{id:42,method:'eth_call',params:['DO_NOT_EMIT']}]
  const log=x=>rows.push(JSON.parse(x))
  const src=preview(base).split('export default {')[0].replace("import app from './candidate.mjs'",'')
  const get=new Function('console','fetch',src+';return preferred')({log},()=>{throw Error('network')})
  let n=0
  const env={PRICE_2312A:{fetch:(url,opt)=>observer.bind(req(opt.headers['x-quote-observation']),async()=>{
   n++
   for(let i=0;i<count;i++)c.signal(batch,reason,http,code,hint,1,1)
   try{c.guard()}catch(e){return Response.json({error:e.message,extra:'DO_NOT_EMIT'},{status:409})}
   throw Error('unprotected')
  })}}
  const r=await get(env),later=await get(env)
  a.deepEqual([r.status,later.status,n],[409,429,1])
  const final=rows.find(x=>x.event==='p2312a.result'&&x.status===409)
  const event=rows.find(x=>x.stage==='circuit')
  a.equal(event.cause,expect)
  a.equal(event.trace,final.span+'.1')
  a.ok(rows.some(x=>x.stage==='rpc'&&x.trace===event.trace&&x.kind===expect))
  a.equal(rows.find(x=>x.event==='p2312a.upstream').span,final.span)
  a.doesNotMatch(JSON.stringify(rows)+JSON.stringify([...r.headers])+await r.text(),/DO_NOT_EMIT/)
  a.equal(r.headers.has('x-quote-observation'),false)
 }
})
test('overlapping fee requests use separate async contexts and never accept an arbitrary trace',async()=>{
 const rows=[],o=observe(new AsyncLocalStorage(),x=>rows.push(x))
 const ids=Array.from({length:16},id)
 await Promise.all([...ids,'DO_NOT_EMIT'].map((key,i)=>o.bind(req(key),async()=>{
  await new Promise(r=>setTimeout(r,(16-i)%5))
  return new Response(null,{status:400+i})
 })))
 a.equal(rows.length,ids.length)
 for(const row of rows)a.equal(row.trace,ids[row.http-400])
})
