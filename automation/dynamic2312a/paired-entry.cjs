'use strict'
// One bounded public replay of the unsigned 02 entry. The original live
// service and price issuance endpoint are never contacted. Only the
// existing two public RPC hosts can receive requests. No stored captures.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {createRequire}=require('node:module')
const {setTimeout:pause}=require('node:timers/promises')
const {reference,price}=require('../lab/read02.cjs')
const {continuation}=require('../lab/continuity02.cjs')
const {bind02}=require('../live2312a/read-entry.cjs')
const {bounded}=require('../lab/r0-public.cjs')
const {providers}=require('./audit/meter.cjs')
const {rpc}=require('./private-reference.cjs')
const {executor,tokens}=require('../live239/release.json')
const hash=b=>createHash('sha256').update(b).digest('hex')
const origins=['PUBLICNODE','DRPC']
const host=k=>new URL(providers[k]).href
const methods=new Set(['eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount','eth_blockNumber',
 'eth_getBlockByNumber','eth_chainId','eth_getCode','eth_call','eth_getBalance','eth_getStorageAt','eth_gasPrice'])
function archiveReaders(wire){
 const name=require.resolve('../lab/paired02.cjs')
 const s=fs.readFileSync(name,'utf8')
 a.equal(hash(s),'06672e9fb8bd53542f872725646b82cdf19c2f3e3a39ebd7797803af29ea357b')
 // Import only the two fixed-origin client constructors. Their existing
 // allowlist permits additional receipts only after locating an exact
 // executor transaction in a mutually agreed historical block.
 const src=s.split('async function run(){')[0]
 return new Function('require','fetch',src+';return origins.map(client)')(createRequire(name),wire)
}
function independent(data){
 // Recompute the common block from both heads without using the answer
 // produced by the handler under test.
 const blockNumber=Math.min(...origins.map(k=>{
  const calls=data[k].filter(x=>x.method==='eth_blockNumber')
  a.equal(calls.length,1)
  const h=Number(BigInt(calls[0].result))
  a.ok(Number.isSafeInteger(h)&&h>0&&'0x'+h.toString(16)===calls[0].result)
  return h
 }))
 const list=origins.map(k=>{
  const rows=data[k],tag='0x'+blockNumber.toString(16)
  function one(m,match=()=>true){
   const values=rows.filter(v=>v.method===m&&match(v.params))
   a.equal(values.length,1)
   return values[0].result
  }
  const blocks=rows.filter(v=>v.method==='eth_getBlockByNumber'&&v.params[0]===tag)
  a.ok(blocks.length>=3)
  const h=blocks[0].result
  a.ok(/^0x[0-9a-f]{64}$/i.test(h.hash)&&BigInt(h.hash)>0n)
  a.ok(blocks.every(({result:b,params})=>params[1]===false&&b.number===tag&&b.hash===h.hash&&b.timestamp===h.timestamp&&b.baseFeePerGas===h.baseFeePerGas))
  a.equal(h.number,tag)
  a.equal(BigInt(one('eth_chainId')),99901n)
  const addr=executor.toLowerCase()
  const token=t=>String(BigInt(one('eth_call',([q,n])=>q.to.toLowerCase()===t.toLowerCase()&&
    q.data==='0x70a08231'+addr.slice(2).padStart(64,'0')&&n===tag)))
  const nonce=t=>String(BigInt(one('eth_getTransactionCount',([x,n])=>x.toLowerCase()===addr&&n===t)))
  a.equal(nonce('latest'),nonce('pending'))
  a.equal(nonce(tag),nonce('latest'))
  const balance={native:String(BigInt(one('eth_getBalance',([x,n])=>x.toLowerCase()===addr&&n===tag))),
   whype:token(tokens[0]),usdc:token(tokens[1]),nonce:nonce(tag)}
  return {block:{hash:h.hash,number:blockNumber,time:Number(h.timestamp),base:BigInt(h.baseFeePerGas)},balance,pending:nonce('pending')}
 })
 a.deepEqual(list[0],list[1])
 const prices=origins.map(k=>{
  const v=data[k].filter(t=>t.method==='eth_gasPrice')
  a.equal(v.length,1)
  return BigInt(v[0].result)
 })
 return {...list[0],providers:origins,prices,now:Date.now()}
}
async function run(dir){
 const {pipeline}=await import('../infra2312a/pipeline.mjs')
 const root=fs.realpathSync(dir),{capacity,close}=await require('../lab/integrated-native.cjs').start(root,fs.mkdtempSync(path.join(root,'fees-')))
 const open=new Map(),seen=new Set(),data={PUBLICNODE:[],DRPC:[]}
 let reason='CHECK'
 let stage='ARCHIVE',critical=false,started=0,sent=0,closed=0,id=0,stop=false,group
 const deadline=AbortSignal.timeout(160000)
 const meter={async fetch(u,opt){
  const x=JSON.parse(opt.body)
  a.ok(origins.includes(x.source)&&u==='https://capacity.invalid/read')
  if(x.op==='start'){
   a.ok(!stop&&x.weight===1&&!seen.has(x.id)&&seen.size<380)
   if(critical)a.equal(x.rank,0)
   else x.rank=2 // Archive lookups can never spend critical priority.
   seen.add(x.id)
  }else a.ok(x.op==='release'&&open.get(x.id)?.source===x.source)
  const r=await capacity.fetch(u,{...opt,body:JSON.stringify(x)})
  a.equal(r.status,200)
  const y=await r.clone().json()
  if(x.op==='start'){
   if(!y.admit)reason='CAPACITY'
   a.ok(y.admit);open.set(x.id,x);started++
  }else{
   a.ok(y.closed&&open.get(x.id).used&&open.delete(x.id));closed++
  }
  return r
 }}
 const send=async(url,opt)=>{
  const k=origins.find(k=>host(k)===new URL(url).href),q=JSON.parse(opt.body)
  a.ok(!stop&&k&&opt.method==='POST'&&opt.redirect==='manual'&&methods.has(q.method)&&q.jsonrpc==='2.0')
  const grants=[...open.values()].filter(v=>v.source===k&&!v.used)
  a.equal(grants.length,1)
  grants[0].used=true;sent++
  const signal=AbortSignal.any([deadline,opt.signal,AbortSignal.timeout(5500)])
  const r=await fetch(host(k),{method:'POST',headers:{'content-type':'application/json'},
   credentials:'omit',redirect:'manual',body:opt.body,signal})
  if(r.status!==200||r.headers.has('retry-after')){
   reason="HTTP_"+r.status;stop=true
   await r.body?.cancel()
   return new Response(null,{status:r.ok?503:r.status,headers:r.headers.has('retry-after')?{'Retry-After':r.headers.get('retry-after')}:{}})
  }
  const {data:json,response}=await bounded(r,5242880,signal)
  if(json.error){reason='RPC';stop=true;return response}
  const [pair]=rpc(q,json)
  if(critical)data[k].push(pair)
  return response
 }
 const pipe=role=>pipeline({network:'mainnet',role,capacity:meter,send})
 try{
  const archive=pipe('public')
  group=archiveReaders((url,opt)=>archive.read(url,opt))
  const proof=await Promise.all(group.map(x=>x.evidence()))
  a.equal(proof[0],proof[1])
  stage='CONTINUITY'
  const {records}=reference(),extra=await continuation(group,records.length)
  const verified=records.concat(extra)
  a.ok(group.every(x=>x.seen.size===3*verified.filter(r=>r.kind==='settle').length))
  a.ok(!stop&&!open.size&&closed===sent&&sent===started)
  const prior=sent
  await pause(1050)
  critical=true;stage='ENTRY'
  const fee=pipe('executor'),last={}
  // The two RPCs each admit at most eight starts in a sliding second.
  // Serial per-origin pacing is part of the handler's original deadline.
  const read=async(k,method,params,signal)=>{
   a.ok(origins.includes(k))
   await pause(Math.max(0,(last[k]||0)+150-Date.now()),undefined,{signal})
   last[k]=Date.now()
   const q={method,params,id:++id,jsonrpc:'2.0'}
   const r=await fee.read(host(k),{method:'POST',signal,body:JSON.stringify(q)})
   a.equal(r.status,200)
   return rpc(q,await r.json())[0].result
  }
  const entry=bind02(verified,'0x'+hash(JSON.stringify(verified)),read,x=>{stage=x.stage;if(reason==='CHECK')reason=x.code})
  const r=await entry(new Request('https://private.invalid/intent/fees',{credentials:'omit'}))
  a.equal(r.status,200)
  const result=await r.json()
  stage='RECONCILE'
  a.ok(!stop&&sent===started&&closed===sent&&!open.size&&id===sent-prior)
  a.deepEqual(result,price(independent(data),extra))
  a.ok(result.writes===0&&!result.maySign&&!result.executable&&result.certified===0)
  console.log('PUBLIC_02 MATCH SOURCES=2 RECEIPTS='+verified.length,'HISTORY='+prior,'R0='+id,'ACK='+closed,'PRIVATE=0 OFFERS=0')
 }catch{
  console.log('PUBLIC_02 STOP',stage,reason,'START='+started,'SENT='+sent,'ACK='+closed)
  process.exitCode=1
 }finally{
  stop=true
  if(group)await Promise.allSettled(group.map(x=>x.drain()))
  await close()
 }
}
if(require.main===module)run(process.argv[2]).catch(()=>{console.log('PUBLIC_02 STOP SETUP');process.exitCode=1})
module.exports={independent,archiveReaders}
