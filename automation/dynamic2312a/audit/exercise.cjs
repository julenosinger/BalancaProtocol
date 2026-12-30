'use strict'
const {check,profile,read,seal,json}=require('./seal.cjs')
const {offline,platform,opts,call,client}=require('./budget.cjs')
const {target,validate,topology,consume,verify}=require('./plan.cjs')
const {meter}=require('./meter.cjs')
const {setTimeout:wait}=require('node:timers/promises')
// One named service binding per entry. The bridge has no module imports,
// application privileges, storage, access to tapes or provider connectivity.
function bridge(i,date){
  const {method,entry}=profile(i)
  const code=method==='fetch'
    ? 'const r=await env.SUBJECT.fetch('+JSON.stringify(target(i).origin+target(i).path)+',{method:"GET"});if(!r.ok)throw Error();return Response.json(await r.json())'
    : 'const v=await env.SUBJECT.'+method+'(...a);return Response.json(v, {status:200})'
  return {name:'invoke-'+i,compatibilityDate:date,modules:[{type:'ESModule',path:'invoke-'+i+'.mjs',
    contents:'export default {async fetch(req,env){const a=await req.json();'+code+'}}'}],entry}
}
function gate14(){
  let all,refused=false
  const reached=new Set(),barrier=new Promise(resolve=>{all=resolve})
  let timer
  return {async arrive(i){
    if(!timer)timer=setTimeout(()=>{refused=true;all()},1500)
    check(Number.isInteger(i)&&i>=0&&i<14&&!reached.has(i),'NO_OVERLAP')
    reached.add(i)
    if(reached.size===14){clearTimeout(timer);all()}
    await barrier
    check(!refused,'NO_OVERLAP')
  },end(){clearTimeout(timer);all();check(!refused&&reached.size===14,'NO_OVERLAP')}}
}
// Require all three read paths for each role, never the union of a network's events.
// This says nothing about signing authority or the economic independence of these venues.
function evidencePaths(i,events){
  check(i>=6&&events.length>0&&events.every(e=>e.rank===0),'PROOF')
  const suffix=profile(i).chain===99801?'_TEST':''
  const has=(source,type)=>events.some(e=>e.source===source&&e.types.includes(type))
  check(has('HYPER_INFO'+suffix,'clearinghouseState')&&
    has('HYPER_EVM'+suffix,'eth_call')&&
    (suffix?has('KINETIQ_TEST','eth_call'):['KINETIQ','PUBLICNODE','DRPC'].some(s=>has(s,'eth_call'))),'PROOF')
}
async function exercise(root,dir,pin,diagnostic){
  offline()
  const {m,workers,controller}=seal(root)
  const t=topology(read(root,'topology.json'))
  check(/^[0-9a-f]{64}$/.test(pin||''),'SPEC_PIN')
  const cases=validate(json(read(root,'exec-spec.json',pin)),m,t)
  const {sdk,latest}=platform(root)
  check(/^\d{4}-\d\d-\d\d$/.test(latest),'DATE')
  const shifted=workers.filter(w=>w.compatibilityDate>latest)
  check(!shifted.length||diagnostic,'RUNTIME_DATE_MISMATCH')
  for(const w of shifted)w.compatibilityDate=latest
  const ids=new Set(),meters=workers.map((_,i)=>meter(i,ids))
  let budget,breach=false
  const denied=()=>{breach=true;return new sdk.Response(null,{status:403})}
  const guarded=f=>async req=>{try{return await f(req)}catch{return denied()}}
  const bind=(idx,entry)=>entry?{name:workers[idx].name,entrypoint:entry}:workers[idx].name
  const barrier=gate14()
  const configs=workers.map((w,i)=>{
    const spec=cases[i],b=t[i],monitor=meters[i]
    const bindings=Object.fromEntries(b.services.map(([k,j,e])=>[k,bind(j,e)]))
    bindings.RPC_CAPACITY=guarded(async req=>{
      check(req.method==='POST'&&req.url==='https://capacity.invalid/read','BINDING')
      const x=await req.json()
      const reply=await monitor.gate(x,()=>call(budget,x,req.signal))
      return sdk.Response.json(reply)
    })
    const outboundService=guarded(async req=>{
      check(req.method==='POST'&&!req.headers.has('authorization')&&!req.headers.has('cookie'),'OUTBOUND')
      const body=await req.json()
      return monitor.physical(req.url,body,e=>{
        const q=consume(spec.tape,e,body)
        return sdk.Response.json(q.body,{status:q.status,headers:q.retryAfter===null?{}:{'Retry-After':String(q.retryAfter)}})
      })
    })
    return {...w,bindings:spec.plain,serviceBindings:bindings,outboundService,
      d1Databases:Object.fromEntries(b.d1.map(k=>[k,'offline-'+i+'-'+k])),
      durableObjects:Object.fromEntries(b.objects.map(([k,className])=>[k,{className,useSQLite:true}]))}
  })
  const bridges=workers.map((_,i)=>{
    const {entry,...w}=bridge(i,latest)
    return {...w,outboundService:denied,serviceBindings:{SUBJECT:bind(i,entry)}}
  })
  const mf=new sdk.Miniflare(opts(sdk,dir,controller,[...configs,...bridges]))
  const elapsed=[]
  let barrierOK=false,stats
  try{
    budget=await mf.getWorker('read-budget')
    const clients=await Promise.all(bridges.map(w=>mf.getWorker(w.name)))
    const take=client(budget)
    await (await take('HYPER_INFO',520,3)).close()
    let inFlight=0,peak=0
    const tasks=clients.map(async (w,i)=>{
      // Synchronize invocation, never hold a live grant during the role-specific delay.
      await barrier.arrive(i)
      const start=performance.now()
      peak=Math.max(peak,++inFlight)
      const res=await w.fetch('https://invoke.invalid/',{method:'POST',body:JSON.stringify(cases[i].argument),
        signal:AbortSignal.timeout(cases[i].deadlineMs)}).finally(()=>{inFlight--})
      check(res.ok,'HANDLER')
      verify(await res.json(),cases[i].expect,i)
      elapsed[i]=Math.ceil(performance.now()-start)
      check(elapsed[i]<cases[i].deadlineMs,'DEADLINE')
    })
    const [second,outcomes]=await Promise.all([take('HYPER_INFO_TEST',520,3),Promise.allSettled(tasks)])
    check(second.r.why==='RESERVED','HISTORY')
    barrier.end();barrierOK=true
    check(peak===14&&inFlight===0,'NO_OVERLAP')
    check(outcomes.every(x=>x.status==='fulfilled'),'BUSINESS')
    await wait(100)
    stats=meters.map(mon=>mon.finish())
    check(cases.every(c=>!c.tape.length)&&!breach,'UNCONSUMED')
    for(let i=6;i<14;i++)evidencePaths(i,stats[i].events)
    for(const chain of [99901,99801]){
      const proof=stats.filter((_,i)=>i>=6&&profile(i).chain===chain)
      check(proof.length===4&&proof.every(s=>s.events.some(e=>e.rank===0&&
        e.types.some(k=>['eth_call','l2Book','clearinghouseState','metaAndAssetCtxs','candleSnapshot'].includes(k)))),'PROOF')
    }
  }finally{
    if(!barrierOK)try{barrier.end()}catch{}
    await mf.dispose()
  }
  check(!breach,'ISOLATION')
  // A successful match on reviewed, offline inputs is evidence for one vector only.
  return {code:'LOCAL_VECTOR_MATCH',matched:stats.length,elapsed,completedReads:stats.map(s=>s.closed),
    denied:stats.map(s=>s.denied),datesChanged:shifted.length,certified:0,deploymentAllowed:false}
}
module.exports={exercise,bridge,gate14,evidencePaths}
