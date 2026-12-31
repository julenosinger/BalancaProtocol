'use strict'
// Public code paths only. 01/04/05 retain the underlying market reader,
// 03/06 use state() without signer health, 02 uses the no-wallet fee reader,
// 07..14 use separate unsigned observations. No sealed module or reference
// tape is read here. A refusal test is never a positive business result.
const path=require('node:path'),fs=require('node:fs')
const {check}=require('./audit/seal.cjs')
const {providers,scope}=require('./audit/meter.cjs')
const {gate14}=require('./audit/exercise.cjs')
const {route,compile,negative02}=require('./private-readers.cjs')
const {rpc,reconstruct,compare}=require('./private-reference.cjs')
const log=(...x)=>process.stdout.write(x.join(' ')+'\n')
const safe=new Set(('BUILD_SCOPE BUILD_DRIFT CONFIG SCOPE CHAIN UNVERIFIED ORIGINS HEAD DOMAIN PARENT ARBSYS ABI MULTI MULTI_HEADER TARGET BYTECODE CHECKPOINT FORK FIELDS BLOCK_TAG FRESHNESS PROJECTION STALE_BLOCK BATCH IDENTITY DUPLICATE METER NETWORK TRANSPORT SOURCE DENIAL EXECUTOR EGRESS INVALID TIMEOUT GENESIS_REORG ARBSYS_FORK BYTECODE_MISMATCH LIMIT_CHANGED').split(' '))
const code=e=>safe.has(e?.message)?e.message:'INVALID'
async function add(workers,i,meter,outboundService,publicRun=false){
 const name='subject'+i,bridge='invoke'+i
 const opts={compatibilityDate:publicRun?'2026-12-26':'2026-07-15',compatibilityFlags:['nodejs_als']}
 workers.push({...opts,name,modules:[{type:'ESModule',path:name+'.mjs',contents:await compile(i)}],
  serviceBindings:{RPC_CAPACITY:meter},outboundService})
 const method=i>=6?'observe':'inspect'
 const contents="export default {async fetch(req,env){try{const x=await env.READER."+method+"();return Response.json(x)}catch{return Response.json({error:'UNVERIFIED'})}}}"
 workers.push({...opts,name:bridge,modules:[{type:'ESModule',path:bridge+'.mjs',contents}],
  serviceBindings:{READER:{name,entrypoint:i>=6?'Observation2312A':'Review2312A'}},
  outboundService:()=>{throw Error('EGRESS')}})
}
const options=(sdk,workers)=>({host:'127.0.0.1',port:0,unsafeLocalExplorer:false,logRequests:false,log:new sdk.Log(sdk.LogLevel.NONE),workers})
async function deny(){
 const sdk=require('miniflare'),workers=[],seen=new Set(),barrier=gate14()
 const cases=Array.from({length:14},(_,i)=>({i,origin:new Set(),starts:0,bad:0}))
 let leaked=0
 const reject=()=>{leaked++;return new sdk.Response(null,{status:403})}
 for(const row of cases){
  const {i}=row
  row.meter=x=>{
   try{
    scope(i,x.source)
    check(x.op==='start'&&typeof x.id==='string'&&!seen.has(x.id)&&x.weight>0,'METER')
    seen.add(x.id)
    const history=[120,520].includes(x.units)
    const rank=i===1||i>=6?0:history?3:[0,3].includes(i)?2:1
    check(x.rank===rank&&(!history||[0,3,4].includes(i)),'METER')
    if(i>=6&&x.source.startsWith('HYPER_'))check(x.lane===route(i).role,'METER')
    row.starts++;row.origin.add(x.source)
   }catch{row.bad++}
   return {why:'OPEN',wait:10000}
  }
  if(i!==1)await add(workers,i,async req=>{
   if(req.method!=='POST'||req.url!=='https://capacity.invalid/read'){row.bad++;return reject()}
   return sdk.Response.json(row.meter(await req.json()))
  },reject)
 }
 const mf=new sdk.Miniflare(options(sdk,workers))
 try{
  const clients=await Promise.all(cases.map(({i})=>i===1?null:mf.getWorker('invoke'+i)))
  let peak=0,busy=0
  const results=await Promise.allSettled(cases.map(async row=>{
   const {i}=row
   await barrier.arrive(i)
   peak=Math.max(peak,++busy)
   try{
    if(i===1)return await negative02(row.meter)
    const r=await clients[i].fetch('https://isolated.invalid/')
    const x=await r.json()
    check(r.status===200&&x.error==='UNVERIFIED'||r.status===200&&x.error==='SOURCE','DENIAL')
   }finally{busy--}
  }))
  barrier.end()
  check(leaked===0&&peak===14&&busy===0,'EGRESS')
  for(const row of cases){
   const {i}=row,r=results[i]
   const state=r.status==='fulfilled'?'DENIED':code(r.reason)
   log('MATRIX_CASE',i+1,state,'START='+row.starts,'INVALID='+row.bad)
  }
  for(const row of cases){
   const {i}=row
   check(results[i].status==='fulfilled'&&row.starts>0&&!row.bad,'DENIAL')
   if(i===1)check(row.origin.has('PUBLICNODE')&&row.origin.has('DRPC'),'EXECUTOR')
  }
  log('MATRIX_DENIAL PATHS=14 EGRESS=0 PRIVATE=0 CERTIFIED=0')
 }finally{await mf.dispose()}
}
function scoped(body,p){
 const list=[].concat(body)
 const allowed=new Set(['0xca11bde05977b3631167028862be2a173976ca11','0x0000000000000000000000000000000000000064'])
 const codes=new Set([p.amm,p.mandate,p.proofs,...allowed].map(x=>x.toLowerCase()))
 const tag=t=>/^0x[0-9a-f]+$/.test(t)
 check(list.length>0&&list.length<=5&&new Set(list.map(q=>q.id)).size===list.length,'BATCH')
 for(const x of list){
  const a=x.params??[]
  check(x.jsonrpc==='2.0'&&(typeof x.id==='string'||Number.isSafeInteger(x.id))&&Array.isArray(a),'SCOPE')
  if(x.method==='eth_chainId')check(!a.length,'SCOPE')
  else if(x.method==='eth_getBlockByNumber')check(a.length===2&&a[1]===false&&(tag(a[0])||['latest','finalized'].includes(a[0])),'SCOPE')
  else if(x.method==='eth_getCode')check(a.length===2&&codes.has(a[0].toLowerCase())&&tag(a[1]),'SCOPE')
  else check(x.method==='eth_call'&&a.length===2&&tag(a[1])&&Object.keys(a[0]).length===2&&
   allowed.has(a[0].to.toLowerCase())&&/^0x[0-9a-f]+$/i.test(a[0].data),'SCOPE')
 }
 return list.length
}
async function state(network,dir){
 check(network==='testnet'||network==='mainnet','NETWORK')
 const i=network==='mainnet'?2:5,root=fs.realpathSync(dir)
 const {capacity,close}=await require('../lab/integrated-native.cjs').start(root,fs.mkdtempSync(path.join(root,'state-')))
 const sdk=require('miniflare'),workers=[]
 const p=require('../v5/runtime234.cjs').plans()[network],cp=require('../v5/releases234.cjs').pinned(p.chain,p).finalized
 const open=new Map(),seen=new Set(),wire=new Map(),blocked=new Set()
 const allowed=i===2?['PUBLICNODE','DRPC','KINETIQ']:['KINETIQ_TEST']
 let mf,deadline,status='INVALID',started=0,sent=0,ack=0,denied=0,bad=0,issue
 const refused=e=>{issue??=code(e);bad++;return new sdk.Response(null,{status:403})}
 const meter=async req=>{
  try{
   check(req.method==='POST'&&req.url==='https://capacity.invalid/read','METER')
   const x=await req.json()
   check(allowed.includes(x.source),'SCOPE')
   if(x.op==='start'){
    check(x.rank===1&&x.weight>0&&x.weight<=5&&!seen.has(x.id)&&seen.size<56,'METER')
    seen.add(x.id)
   }else check(x.op==='release'&&open.get(x.id)?.source===x.source,'METER')
   const r=await capacity.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(x)})
   check(r.ok,'METER')
   const y=await r.json()
   if(x.op==='start'){
    if(y.admit===true){started++;open.set(x.id,x)}else denied++
   }else{
    check(y.closed===true&&open.delete(x.id),'METER')
    ack++
   }
   return sdk.Response.json(y)
  }catch(e){return refused(e)}
 }
 const outbound=async req=>{
  try{
   const key=allowed.find(k=>providers[k]===new URL(req.url).href)
   check(key&&!blocked.has(key)&&req.method==='POST'&&!req.headers.has('authorization')&&!req.headers.has('cookie'),'SCOPE')
   const body=await req.text()
   check(body.length<=131072,'SCOPE')
   const q=JSON.parse(body),weight=scoped(q,p)
   const grants=[...open.values()].filter(x=>!x.used&&x.source===key&&x.weight===weight)
   check(grants.length===1,'METER')
   grants[0].used=true
   sent++
   const signal=AbortSignal.any([deadline,req.signal,AbortSignal.timeout(7200)])
   const r=await fetch(providers[key],{method:'POST',credentials:'omit',redirect:'error',headers:{'content-type':'application/json'},body,signal})
   if(!r.ok||r.headers.has('retry-after')){
    blocked.add(key)
    issue='HTTP_'+(r.ok?503:r.status)
    await r.body?.cancel()
    return new sdk.Response(null,{status:r.ok?503:r.status,headers:r.headers.has('retry-after')?{'Retry-After':r.headers.get('retry-after')}:{}})
   }
   const {data,response}=await require('../lab/r0-public.cjs').bounded(r,800000,signal)
   const pairs=rpc(q,data)
   if(!wire.has(key))wire.set(key,[])
   wire.get(key).push(...pairs)
   return new sdk.Response(await response.arrayBuffer(),{headers:{'content-type':'application/json'}})
  }catch(e){return refused(e)}
 }
 try{
  await add(workers,i,meter,outbound,true)
  mf=new sdk.Miniflare(options(sdk,workers))
  const w=await mf.getWorker('invoke'+i)
  deadline=AbortSignal.timeout(19000)
  const r=await w.fetch('https://isolated.invalid/'),x=await r.json()
  if(x.error)throw Error(x.error)
  check(x.id===i+1&&x.chain===p.chain&&x.scope==='UNSIGNED'&&x.writes===0&&x.maySign===false&&x.certified===0&&x.executable===false,'SCOPE')
  const expected=reconstruct(p,cp,wire,Date.now())
  compare(expected,x.value)
  check(!deadline.aborted&&!issue&&!denied&&!bad&&open.size===0&&started===ack&&started===sent,'METER')
  status=expected.paused?'MATCH_PAUSED':'MATCH'
 }catch(e){status=issue??code(e);process.exitCode=1}
 finally{
  try{if(mf)await mf.dispose()}finally{await close()}
  log('STATE2312A',network,status,'START='+started,'SENT='+sent,'ACK='+ack,'DENY='+denied,'INVALID='+bad,'ORIGINS='+wire.size,'PRIVATE=0 CERTIFIED=0')
 }
}
module.exports={scoped,add,options}
if(require.main===module)(process.argv.length===2?deny():state(...process.argv.slice(2))).catch(e=>{
 log('MATRIX_STOP',code(e));process.exitCode=1
})
