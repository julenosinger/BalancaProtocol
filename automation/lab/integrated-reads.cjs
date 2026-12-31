'use strict'
// Run the pinned public reads with real metered transport. No raw RPC data
// leaves the process. Both legacy validators remain intact on the same tape.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {createHash}=require('node:crypto')
function load(file,digest){
 let src=fs.readFileSync(path.join(__dirname,file),'utf8')
 a.equal(createHash('sha256').update(src).digest('hex'),digest)
 return function edit(pattern,value){
  if(!pattern)return src
  if(src.split(pattern).length!==2)throw Error('DRIFT')
  src=src.replace(pattern,()=>value)
 }
}
function projection(){
 const edit=load('paired02.cjs','06672e9fb8bd53542f872725646b82cdf19c2f3e3a39ebd7797803af29ea357b')
 edit('const send=(method,params)=>{',`let replay
 const send=(method,params,signal)=>{
  if(replay){
   const hit=replay.shift()
   check(hit&&hit.method===method&&require('node:util').isDeepStrictEqual(hit.params,params),'PROJECTION')
   return Promise.resolve(hit.result)
  }`)
 edit('signal:AbortSignal.timeout(5500)','signal:signal?AbortSignal.any([signal,AbortSignal.timeout(5500)]):AbortSignal.timeout(5500)')
 edit('const res=await fetch(url,','const res=await (signal?meter:fetch)(url,')
 edit('return {send,block,nonce','return {observe(xs){check(!replay);replay=xs},send,block,nonce')
 edit("mark('HEAD')",`mark('READER_02')
   check(extended!==null)
   const rows=records.concat(extended),last=rows.at(-1)
   const pin=E.sha256(E.toUtf8Bytes(JSON.stringify(rows))) // this verified pair only
   const trace=[[],[]]
   const reader=require('../live2312a/read-entry.cjs').bind02(rows,pin,async(k,method,params,signal)=>{
    const i=['PUBLICNODE','DRPC'].indexOf(k)
    check(i>=0&&!signal.aborted)
    const result=await src[i].send(method,params,signal)
    trace[i].push({method,params,result})
    return result
   },x=>console.log('READER_STOP',x.stage,x.code))
   const res=await reader(new Request('https://private.invalid/intent/fees',{credentials:'omit'}))
   check(res.status===200&&res.headers.get('cache-control')==='no-store','PROJECTION')
   const actual=await res.json()
   for(const [i,x] of src.entries()){
    x.observe(trace[i])
    const f=await x.block('finalized'),a=await x.block(last.block)
    check(f.number>=last.block&&a.number===last.block&&a.hash===last.blockHash,'ANCHOR')
   }
   mark('HEAD')`)
 edit("mark('READ_ONLY_MATCH')",`check(trace.every(t=>!t.length)&&require('node:util').isDeepStrictEqual(actual,result),'PROJECTION')
   console.log('CANDIDATE_02 LIVE_PAIR=2 ORACLE_MATCH=1 HISTORY=VERIFIED CERTIFIED=0')
   mark('READ_ONLY_MATCH')`)
 edit('if(require.main===module)run().catch','return run().catch')
 return edit()
}
function proof(){
 const edit=load('r0-public.cjs','d70f233927cd8d71ccb40b330ef662256caaadb73b194411c030b383c9e703e8')
 edit('r=await request(href,',"r=await meter(k||'coordinator',href,")
 edit("catch(e){failures.set(host,signal.aborted?",`catch(e){
      if(e.message==='INCOMPLETE_CANDLES'&&host==='INFO'&&body.type==='candleSnapshot'){
       log('INCOMPLETE_PAGE',network,k)
       throw e
      }
      if(e.localBudget){log('BUDGET_STOP',network,k,host);throw e}
      failures.set(host,signal.aborted?`)
 edit(" wait(offset).then("," return wait(offset).then(")
 return edit()
}
async function main(){
 const network=process.argv[2],is02=network==='continuation'
 a.ok(is02||network==='testnet'||network==='mainnet')
 const root=fs.realpathSync(process.argv[3])
 const tmp=fs.mkdtempSync(path.join(root,'wire-'))
 const {pipeline}=await import('../infra2312a/pipeline.mjs')
 const {capacity,close}=await require('./integrated-native.cjs').start(root,tmp)
 const send=globalThis.fetch
 const lanes=new Map()
 const log=(...items)=>process.stdout.write(items.join(' ')+'\n')
 function lane(k){
  if(!lanes.has(k)){
   const leases=new Map(),reasons=new Map()
   const counts={r1:0,r0:0,requests:0,denied:0,closed:0,invalid:0}
   const emit=x=>{
    if(x.event==='lease'){
     if(x.op==='start'){
      if(x.cause==='GRANTED'){
       if(leases.has(x.id)||x.rank!==(k==='coordinator'?1:0))counts.invalid++
       else{leases.set(x.id,x.source);counts[x.rank===1?'r1':'r0']++}
      }else{counts.denied++;log('DENIED',network,k,x.source,x.cause)}
     }else if(x.op==='release'){
      if(x.cause==='CLOSED'&&leases.get(x.id)===x.source){leases.delete(x.id);counts.closed++}
      else counts.invalid++
     }
    }else if(x.event==='read'){
     counts.requests++
     reasons.set(x.reason,(reasons.get(x.reason)||0)+1)
    }else if(x.event==='page')log('MINUTES',network,k,x.width,x.observed)
   }
   // This oracle sees each original Testnet page below the projection.
   // Its independently selected six rows must equal those handed to the role.
   let previous=null,expected=null
   const independent=async(u,opt)=>{
    const r=await send(u,opt)
    if(network!=='testnet'||!r.ok||r.headers.has('retry-after'))return r
    const b=JSON.parse(opt.body)
    if(b.type!=='candleSnapshot')return r
    try{
     const {retain,minutes,decimal}=require('./role-oracle.cjs')
     const end=b.req.endTime+1
     const request={...b,req:{...b.req,startTime:end-360000}}
     const rows=await r.clone().json()
     const current=retain(previous,request,rows)
     const union=new Map()
     if(previous?.b.req.endTime===request.req.endTime)for(const row of previous.r)union.set(row.t,row)
     for(const row of current.r){
      a.ok(Number.isSafeInteger(row.n)&&row.n>0&&decimal(row.v)>0n)
      union.set(row.t,row)
     }
     previous=current
     expected=Array.from(union.values()).sort((x,y)=>x.t-y.t)
     if(expected.length===6)minutes(expected,end,Date.now())
     log('WIRE_PAGE',k,(end-b.req.startTime)/60000,current.r.length,union.size)
    }catch{counts.invalid++;throw Error('REFERENCE_PAGE')}
    return r
   }
   const reader=pipeline({capacity,network:is02?'mainnet':network,role:k,emit,send:independent})
   const raw=reader.read
   reader.read=async(u,opt)=>{
    const r=await raw(u,opt)
    if(network==='testnet'&&r.ok&&JSON.parse(opt.body).type==='candleSnapshot'){
     try{a.equal(expected.length,6);a.deepEqual(await r.clone().json(),expected)}
     catch{counts.invalid++;throw Error('REFERENCE_DIVERGENCE')}
    }
    return r
   }
   lanes.set(k,{reader,counts,reasons,leases})
  }
  return lanes.get(k).reader
 }
 const meter=is02?(u,o)=>lane('executor').read(u,o):(k,u,o)=>lane(k).read(u,o)
 try{
  const src=is02?projection():proof()
  await new Function('require','module','meter',src)(require,module,meter)
  const keys=is02?['executor']:[...require('../v5/quorum23.cjs').roles,'coordinator']
  for(const k of new Set([...keys,...lanes.keys()])){
   const x=lanes.get(k)
   if(!x){log('MISSING_LANE',network,k);process.exitCode=1;continue}
   const c=x.counts
   log('ADMISSION',network,k,'R0='+c.r0,'R1='+c.r1,'CLOSED='+c.closed,'DENIED='+c.denied,'INVALID='+c.invalid,...Array.from(x.reasons,([k,v])=>k+'='+v))
   if(!(c.r0+c.r1)||c.invalid||c.denied||c.r0+c.r1!==c.closed||c.requests!==c.r0+c.r1||x.leases.size)process.exitCode=1
  }
 }finally{globalThis.fetch=send;await close()}
}
module.exports={proof,projection}
if(require.main===module)main().catch(()=>{process.stdout.write('INTEGRATION_STOP\n');process.exitCode=1})
