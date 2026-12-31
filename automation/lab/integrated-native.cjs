'use strict'
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
const {configure}=require('../dynamic2312a/audit/compat.cjs')
const {integrate}=require('../infra2312a/build-budget.cjs')
const {randomUUID}=require('node:crypto')
const dir=__dirname
async function start(root,tmp,critical=688){
 configure(root,tmp,true)
 const {Miniflare,Response}=require('miniflare')
 const code=integrate(fs.readFileSync(path.join(dir,'../infra2312a/capacity.mjs'),'utf8'))
 const limits={}
 for(const id of ['HYPER_INFO','HYPER_INFO_TEST'])limits[id]={critical,starts:10,slots:2,unitsPerMinute:1200}
 for(const id of ['HYPER_EVM','HYPER_EVM_TEST'])limits[id]={starts:8,slots:2,unitsPerMinute:100}
 for(const id of ['PUBLICNODE','DRPC','KINETIQ','KINETIQ_TEST'])limits[id]={starts:8,slots:2}
 const mf=new Miniflare({host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
  durableObjectsPersist:path.join(root,'meters'),workers:[{compatibilityDate:'2026-12-26',name:'meter',
   bindings:{READ_LIMITS:limits},modules:[{type:'ESModule',path:'meter.mjs',contents:code}],
   outboundService:()=>new Response(null,{status:403}),durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}}]})
 try{return {capacity:await mf.getWorker('meter'),close:()=>mf.dispose()}}catch(e){await mf.dispose();throw e}
}
async function exercise(root,tmp,phase){
 const {capacity,close}=await start(root,tmp,472)
 const call=async x=>{
  const r=await capacity.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(x)})
  a.equal(r.status,200)
  return r.json()
 }
 const task=(rank,units,i=0)=>({op:'start',id:randomUUID(),source:i%2?'HYPER_INFO_TEST':'HYPER_INFO',weight:1,units,rank,candle:units===21})
 const release=async x=>a.equal((await call({op:'release',id:x.id,source:x.source})).closed,true)
 const serve=async x=>{
  const y=await call(x)
  a.equal(y.admit,true,y.why)
  await release(x)
 }
 const state=path.join(root,'ticket')
 try{
  if(phase==='0'){
   await serve(task(3,520))
   const t={...task(3,520,1),deadline:Date.now()+125000}
   const result=await call(t)
   a.equal(result.why,'RESERVED')
   fs.writeFileSync(state,JSON.stringify(t),{flag:'wx'})
   console.log('HISTORY_ONE_GRANTED SECOND_DEFERRED')
   return
  }
  const pending=JSON.parse(fs.readFileSync(state))
  const y=await call(pending)
  a.equal(y.why,'RESERVED')
  a.ok(y.wait>0&&y.wait<=60000)
  const {deferred}=await import('../infra2312a/pipeline.mjs')
  const backlog=deferred(pending,call,pending.deadline,AbortSignal.timeout(125000)).then(async r=>{if(r.admit)await release(pending);return r})
  const sleep=ms=>new Promise(r=>setTimeout(r,ms))
  let used=0,n=0,waves=0
  const began=Date.now()
  const {randomInt}=require('node:crypto')
  // Saturate two real slots in random waves over the rolling boundary.
  // Keep offered high-priority weight strictly within the agreed envelope.
  while(Date.now()-began<64000){
   const count=randomInt(2,6)
   const jobs=[]
   for(let j=0;j<count;j++){
    const units=j===0&&waves%4===0?21:2
    used+=units
    a.ok(used<=472)
    jobs.push(serve(task(0,units,n++)))
   }
   if(waves%5===0)jobs.push(serve(task(1,20)))
   await Promise.all(jobs)
   waves++
   await sleep(randomInt(2300,3500))
  }
  a.ok(waves>=12)
  a.equal((await backlog).admit,true)
  console.log('SQLITE_COLD_RESTART SHARED_INFO HISTORY_RECOVERED R0='+n,'UNITS='+used,'WAVES='+waves,'CERTIFIED=0')
 }finally{await close()}
}
if(require.main===module){
 if(process.argv.length===5)exercise(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1})
 else{
  const root=fs.realpathSync(process.argv[2]),db=path.join(root,'meters')
  a.ok(!fs.existsSync(db))
  for(const phase of ['0','1']){
   const tmp=fs.mkdtempSync(path.join(root,'native-'))
   const r=spawnSync(process.execPath,[__filename,root,tmp,phase],{cwd:tmp,stdio:'inherit',timeout:150000})
   a.equal(r.status,0)
   a.ok(fs.readdirSync(db,{recursive:true}).some(n=>n.endsWith('.sqlite')&&
    fs.readFileSync(path.join(db,n)).subarray(0,16).toString('hex')==='53514c69746520666f726d6174203300'))
  }
 }
}
module.exports={start}
