'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {collectState,aggregate}=require('../v5/operations232.cjs')
const {fixture}=require('./operation-fixture232.cjs')
const roles=['witness','reconciler','reporter','verifier']
const request={purpose:'SWAP_ATOMIC'}

// A deterministic clock for the real scheduling functions. Same inputs and
// delays for each pair. No external RPCs, wallet calls or Mainnet measurements.
async function virtual(run,advance=()=>{}){
 const events=[]
 let now=0,done=false,problem,value
 const wait=ms=>new Promise(resolve=>events.push({at:now+ms,resolve}))
 run(wait,()=>now).then(x=>{value=x;done=true},e=>{problem=e;done=true})
 while(!done){
  await new Promise(resolve=>setImmediate(resolve))
  if(done)break
  assert.ok(events.length,'unresolved schedule')
  events.sort((a,b)=>a.at-b.at)
  const next=events[0].at
  await advance(next-now)
  now=next
  while(events[0]?.at===now)events.shift().resolve()
 }
 if(problem)throw problem
 assert.equal(events.length,0)
 return {ms:now,value}
}

async function timed(delays,pipeline2311,purpose='SWAP_ATOMIC',lag=false){
 const starts=[],samples={},list=purpose==='SWAP_ATOMIC'?roles:roles.slice(0,2)
 const {ms}=await virtual(async(wait,clock)=>{
  async function read(k){
   const stamp=clock()
   starts.push([k,stamp])
   await wait(delays[k])
   const first=k==='witness'||lag&&k==='reconciler'&&stamp===1550
   return {t:{account:{time:1000},external:{time:first?1000:3000,height:first?7:8}}}
  }
  const services=Object.fromEntries(list.map(k=>[k,{observe:()=>read(k)}]))
  await collectState(list,services,{purpose},samples,wait,()=>read('state'),true,pipeline2311)
 })
 assert.deepEqual(Object.keys(samples),list)
 return {ms,starts:starts.sort(([a],[b])=>a.localeCompare(b))}
}
const delays={witness:2000,reconciler:800,reporter:1900,verifier:1350,state:700}

test('2311 stagger only the independent price reads on explicit swap opt-in',async()=>{
 const legacy=await timed(delays,false)
 assert.deepEqual((await timed(delays,'true')),legacy)
 assert.deepEqual(legacy.starts,[['reconciler',1550],['reporter',1550],['state',1550],['verifier',1550],['witness',0]])
 const active=await timed(delays,true)
 assert.deepEqual(active.starts,[['reconciler',1550],['reporter',450],['state',1550],['verifier',900],['witness',0]])
 assert.equal(active.ms,2350)
 assert.deepEqual((await timed(delays,true,'RECONCILE_ATOMIC')).starts,[['reconciler',1550],['state',1550],['witness',0]])
 const lagged=await timed(delays,true,'SWAP_ATOMIC',true)
 assert.deepEqual(lagged.starts.filter(([k])=>k==='reconciler'),[['reconciler',1550],['reconciler',3450]])
 assert.equal(lagged.starts.length,6)
})

test('2311 drain price, state and account observations before reporting identity failure',async()=>{
 const done=[],samples={}
 await assert.rejects(virtual(async wait=>{
  async function read(k){
   await wait(delays[k]);done.push(k)
   if(k==='witness'||k==='state')throw Error('RPC_THROTTLED')
   if(k==='verifier')throw Error('SOURCE_IDENTITY')
   return {}
  }
  const services=Object.fromEntries(roles.map(k=>[k,{observe:()=>read(k)}]))
  await collectState(roles,services,request,samples,wait,()=>read('state'),true,true)
 }),e=>e.role==='verifier'&&e.error==='SOURCE_IDENTITY'&&e.stage==='evidence')
 assert.deepEqual(done.sort(),[...roles,'state'].sort())
 assert.deepEqual(samples,{})
})

for(const buy of [true,false])test('2311 four independently checked fixture proofs, no reuse, buy='+buy,async()=>{
 const x=await fixture({network:'mainnet',buy})
 const starts=[]
 const {value}=await virtual((wait,clock)=>aggregate({...x.args,pipeline2311:true,
  wait:ms=>{starts.push([ms,clock()]);return wait(ms)}
 }),x.wait)
 assert.deepEqual(starts.sort(([a],[b])=>a-b),[[450,0],[900,0],[1550,0],[1550,0]])
 assert.equal(new Set(value.signatures).size,4)
 assert.equal(value.method,'swapAtomic')
 assert.equal(value.writes,0)
 assert.equal(x.db.prepare('select count(*) as n from v5_lease').get().n,4)
 const resume=await x.j.resume(x.s)
 resume.samples.reporter.t.injected=true
 await assert.rejects(aggregate({...x.args,pipeline2311:true,resume}),/ROUND_CONFLICT/)
 await assert.rejects(x.services.reporter.seal(resume),/SUBSTITUTED_SOURCE/)
})

test('2311 integrity veto survives acceleration and no signer reserves a digest',async()=>{
 const x=await fixture({edit:(r,k)=>{if(k==='verifier')r.t.external.oracle='110000000000000000000'}})
 await assert.rejects(virtual(wait=>aggregate({...x.args,wait,pipeline2311:true}),x.wait),/PRICE/)
 assert.equal(x.db.prepare('select count(*) as n from v5_lease').get().n,0)
})

test('2311 synthetic paired observation latency only, overlapping state in both modes',async()=>{
 const baseline=[],pipeline=[]
 for(let i=0;i<128;i++){
  const d={witness:1100+i*173%1300,reconciler:700+i*109%1100,
   reporter:1000+i*271%1200,verifier:1100+i*199%950,state:500+i*83%900}
  const a=await timed(d,false),b=await timed(d,true)
  assert.ok(b.ms<=a.ms)
  baseline.push(a.ms);pipeline.push(b.ms)
 }
 const stats=times=>{
  times.sort((a,b)=>a-b)
  const p=n=>times[Math.ceil(n*times.length/100)-1]
  return {n:times.length,p50:p(50),p95:p(95),p99:p(99)}
 }
 const before=stats(baseline),after=stats(pipeline)
 assert.ok(after.p95<before.p95)
 console.log('PIPELINE2311',JSON.stringify({source:'synthetic virtual ms, observation and state only',before,after}))
})
