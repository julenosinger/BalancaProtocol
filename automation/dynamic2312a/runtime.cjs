'use strict'
// Platform preflight only. This file has no private transport, worker or financial module.
// Each phase starts a fresh Node process and a fresh instance of workerd.
const path=require('node:path')
const fs=require('node:fs')
const os=require('node:os')
const {spawnSync}=require('node:child_process')
const a=require('node:assert/strict')
const {Miniflare}=require('miniflare')
const roles=['public','executor',...['coordinator','oracle','reporter','witness','reconciler','verifier']
 .flatMap(role=>[role+'-99901',role+'-99801'])]
const worker=`
import {AsyncLocalStorage} from 'node:async_hooks'
const tracer=new AsyncLocalStorage()
export default {
 async fetch(req,env){
  const sample=async kind=>tracer.run(kind,async()=>{
   await new Promise(resolve=>setTimeout(resolve,5))
   if(tracer.getStore()!==kind)throw Error('lost async state')
   const result=await env.PROBE.fetch('https://unit.invalid/count',{method:'POST',
    body:JSON.stringify({scope:env.SCOPE,kind,id:env.SCOPE+'-'+kind})})
   if(!result.ok||tracer.getStore()!==kind)throw Error('binding')
   return (await result.json()).scope===env.SCOPE
  })
  return Response.json(await Promise.all(env.DUAL?[sample('visual'),sample('proof')]:[sample('normal')]))
 }
}`
const observer=`
export class Counters {
 constructor(ctx){
  this.ctx=ctx
  this.sql=ctx.storage.sql
  this.sql.exec('CREATE TABLE IF NOT EXISTS hits(id TEXT PRIMARY KEY,scope TEXT NOT NULL,kind TEXT NOT NULL)')
 }
 async fetch(req){
  if(req.method==='POST'){
   const {id,scope,kind}=await req.json()
   this.ctx.storage.transactionSync(()=>this.sql.exec('INSERT OR IGNORE INTO hits VALUES(?,?,?)',id,scope,kind))
   return Response.json({scope})
  }
  return Response.json(this.sql.exec('SELECT count(*) n, count(DISTINCT scope) profiles, sum(kind = ?1) proofs FROM hits','proof').one())
 }
}
export default {fetch(req,env){return env.DB.get(env.DB.idFromName('runtime-test')).fetch(req)}}
`
async function phase(dir,mode){
 const common={compatibilityDate:'2026-01-01',outboundService:()=>new Response(null,{status:403}),modules:true}
 const mf=new Miniflare({host:'127.0.0.1',durableObjectsPersist:dir,workers:[
  {...common,name:'counter',script:observer,durableObjects:{DB:{className:'Counters',useSQLite:true}}},
  ...roles.map((name,i)=>({...common,name,script:worker,compatibilityFlags:['nodejs_als'],
   serviceBindings:{PROBE:'counter'},bindings:{SCOPE:name,DUAL:i>=6}}))
 ]})
 try{
  await mf.ready
  const counts=async()=>await (await (await mf.getWorker('counter')).fetch('https://unit.invalid/read')).json()
  const expected={n:22,profiles:14,proofs:8}
  if(mode==='restart')a.deepEqual(await counts(),expected)
  const ok=await Promise.all(roles.map(async name=>{
   const r=await (await mf.getWorker(name)).fetch('https://unit.invalid/context')
   a.equal(r.status,200)
   return r.json()
  }))
  a.equal(ok.flat().length,22);a(ok.flat().every(Boolean))
  a.deepEqual(await counts(),expected)
  console.log('NATIVE_PLATFORM_ONLY',mode,14,22,8)
 }finally{await mf.dispose()}
}
if(process.argv[2])phase(process.argv[2],process.argv[3]).catch(e=>{console.error(e);process.exitCode=1})
else{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'worker-platform-'))
 try{
  for(const step of ['initial','restart']){
   const child=spawnSync(process.execPath,[__filename,dir,step],{stdio:'inherit',timeout:75000})
   a.equal(child.status,0)
   const real=fs.readdirSync(dir,{recursive:true}).filter(file=>file.endsWith('.sqlite')&&
    fs.readFileSync(path.join(dir,file)).subarray(0,16).toString()==='SQLite format 3\0')
   a.ok(real.length)
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
