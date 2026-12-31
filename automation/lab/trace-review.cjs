'use strict'
// Unarmed derivative for review only. No output path into the sealed lab.
// Do not change the original manifest, vector format, meter or handlers.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
function check(x){if(!x)throw Error('REVIEW_SOURCE')}
function edit(text,from,to){
 check(text.split(from).length===2)
 return text.replace(from,()=>to)
}
function audit(size,clock=()=>performance.now()){
 const rows=new Map()
 const assert=x=>{if(!x)throw Error('LEASE_TRACE')}
 const valid=(i)=>Number.isInteger(i)&&i>=0&&i<size
 const edges={ENTER:['SEND'],SEND:['DENIED','GRANTED'],GRANTED:['HANDOFF','RETURNING'],
    RETURNING:['ABANDONED'],HANDOFF:['BUILT'],BUILT:['PHYSICAL'],PHYSICAL:['FINISHED'],
    FINISHED:['RELEASE'],RELEASE:['CLOSED']}
 const mark=(i,id,kind)=>{
   assert(valid(i)&&typeof id==='string')
   const at=clock()
   assert(Number.isFinite(at)&&at>=0)
   if(kind==='ENTER'){
     assert(!rows.has(id)&&rows.size<size*256)
     rows.set(id,{i,state:kind,last:at,order:rows.size+1,steps:[[kind,0]],start:at})
     return
   }
   const r=rows.get(id)
   assert(r&&i===r.i&&at>=r.last)
   if(kind==='ABORT'||kind==='RETURN'){
     if(!r[kind]&&!['CLOSED','DENIED','ABANDONED'].includes(r.state)){
       r[kind]=true
       r.steps.push([kind,Math.floor(at-r.start)])
     }
   }else{
     assert(edges[r.state]?.includes(kind))
     r.steps.push([kind,Math.floor(at-r.start)])
     r.state=kind
   }
   r.last=at
 }
 function sent(x){
   const r=rows.get(x.id)
   assert(r)
   mark(r.i,x.id,x.op==='start'?'SEND':r.state==='GRANTED'?'RETURNING':'RELEASE')
 }
 function received(x,reply){
   const r=rows.get(x.id)
   assert(r)
   if(x.op==='start'){
     assert(reply?.admit===true||typeof reply?.why==='string')
     mark(r.i,x.id,reply.admit===true?'GRANTED':'DENIED')
   }else if(reply?.closed===true)mark(r.i,x.id,r.state==='RETURNING'?'ABANDONED':'CLOSED')
 }
 function returned(i){
   assert(valid(i))
   for(const [id,r] of rows)if(r.i===i)mark(i,id,'RETURN')
 }
 function report(){
   // A bridge response is not proof of receipt by the consumer.
   return [...rows.values()].map(r=>({case:r.i+1,seq:r.order,steps:r.steps.map(x=>[...x]),
     state:r.state==='BUILT'?'DELIVERY_UNKNOWN':r.state}))
 }
 function finish(stats){
   assert(stats.length===size)
   for(let i=0;i<size;i++){
     const grants=[...rows.values()].filter(r=>r.i===i)
     const done=grants.filter(r=>r.state==='CLOSED').length
     assert(done>0&&done===stats[i].closed&&grants.filter(r=>r.state==='DENIED').length===stats[i].denied&&
       grants.every(r=>!r.ABORT&&!r.RETURN&&['DENIED','CLOSED'].includes(r.state)))
   }
 }
 return {mark,sent,received,returned,report,finish}
}
function source(){
 const pin=fs.readFileSync(require.resolve('./review-build.cjs'))
 check(hash(pin)==='0db6611799100fcefcd6bd936b4d1b32fc486ae80139736cf53bacf9c92e37fd')
 const files=require('./review-build.cjs').source()
 let m=files.meter,e=files.exercise
 check(hash(m)==='a06d7c9b13fa1af4b5ebefb5acac7a70755bd1c1c6a956fa31251c91c856b9ed')
 check(hash(e)==='8c99aec1aeeaaf5fb1e0c07f665f3f68309cd799c12d2b9c57d43b7948158532')
 m=edit(m,'function meter(i,ids){','function meter(i,ids,trace){')
 m=edit(m,'lease.reading=true',"trace?.mark(i,lease.id,'PHYSICAL')\n    lease.reading=true")
 m=edit(m,'lease.used=true',"trace?.mark(i,lease.id,'FINISHED')\n    lease.used=true")
 e=edit(e,'const reviewedPin=null',audit.toString()+'\nconst reviewedPin=null')
 e=edit(e,'const ids=new Set(),meters=workers.map((_,i)=>meter(i,ids))',
   'const trace=audit(14),ids=new Set(),meters=workers.map((_,i)=>meter(i,ids,trace))')
 e=edit(e,'const gate=transport({call:(x,s)=>call(budget,x,s)})',
    'const gate=transport({call:async(x,s)=>{trace.sent(x);const r=await call(budget,x,s);trace.received(x,r);return r}})')
 e=edit(e,'      const reply=await gate.dispatch',`      if(x.op==='start'){
        trace.mark(i,x.id,'ENTER')
        const abort=()=>trace.mark(i,x.id,'ABORT')
        if(req.signal.aborted)abort()
        else req.signal.addEventListener('abort',abort,{once:true})
      }
      const reply=await gate.dispatch`)
 e=edit(e,'      return sdk.Response.json(reply)',`      if(reply.admit===true)trace.mark(i,x.id,'HANDOFF')
      const response=sdk.Response.json(reply)
      if(reply.admit===true)trace.mark(i,x.id,'BUILT')
      return response`)
 e=edit(e,'done.add(i);inFlight--','trace.returned(i);done.add(i);inFlight--')
 e=edit(e,'stats=meters.map(mon=>mon.finish())','stats=meters.map(mon=>mon.finish())\n    trace.finish(stats)')
 e=edit(e,'    if(!barrierOK)try{barrier.end()}catch{}',
  "    for(const row of trace.report())if(row.state!=='CLOSED'&&row.state!=='DENIED')console.log('UNFINISHED',JSON.stringify(row))\n    if(!barrierOK)try{barrier.end()}catch{}")
 // A compulsory pressure database must not spend 520 of the 598 ordinary
 // units in the positive database before the oracle requests its history.
 // Retain the original simultaneous second attempt and all 14 barriers.
 e=edit(e,'  const mf=new sdk.Miniflare(opts(sdk,dir,controller,[...configs,...bridges,...edges]))',
  `  const stressDir=fs.mkdtempSync(path.join(dir,'cross-load-'))
  const mf=new sdk.Miniflare(opts(sdk,dir,controller,[...configs,...bridges,...edges]))
  let stress`)
 e=edit(e,'    const take=client(budget)',`    stress=new sdk.Miniflare(opts(sdk,stressDir,controller))
    const take=client(await stress.getWorker('read-budget'))`)
 e=edit(e,'    if(!barrierOK)try{barrier.end()}catch{}\n    await mf.dispose()',
   '    if(!barrierOK)try{barrier.end()}catch{}\n    try{await stress?.dispose()}finally{await mf.dispose()}')
 // Require a second refusal on the SAME handler budget immediately after
 // ID 05's own physical history, in addition to the isolated pressure case.
 e=edit(e,'    trace.finish(stats)',`    trace.finish(stats)
    const histories=stats[4].events.filter(x=>x.source==='HYPER_INFO'&&x.rank===3&&x.units===520&&
      x.status===200&&x.types.some(t=>t==='userFillsByTime'||t==='userNonFundingLedgerUpdates'))
    check(histories.length===1&&Date.now()-histories[0].at>=0&&Date.now()-histories[0].at<45000,'HISTORY')
    const liveSecond=await client(budget)('HYPER_INFO_TEST',520,3)
    check(liveSecond.r.why==='RESERVED','HISTORY')`)
 // The original audit cases and the original isolated stress test are both mandatory.
 check(e.includes('const reviewedPin=null')&&e.includes("check(second.r.why==='RESERVED','HISTORY')"))
 return {...files,meter:m,exercise:e}
}
function build(){
 const files=source()
 const dir=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'trace-'))
 try{
   for(const [name,data] of Object.entries(files)){
     const file=path.join(dir,name+'.cjs')
     fs.writeFileSync(file,data,{mode:0o600,flag:'wx'})
     check(hash(fs.readFileSync(file))===hash(data))
   }
   return dir
 }catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e}
}
module.exports={audit,source,build}
