'use strict'
// Offline, hash-pinned change set. Read the two protected modules locally.
// No uploads, credentials, authorization, remote writes or signing methods.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto')
const old=require('../live2311/stage-executor.cjs')
const sha=s=>createHash('sha256').update(s).digest('hex')
const gateway='6e515af67de58185119afaa0cf8f541822d2c6b63789f376037d82c9f05209bc'
function edits(source,changes){
 for(const [mark,value] of changes){
  if(source.split(mark).length!==2)throw Error('SOURCE_DRIFT_'+changes.findIndex(x=>x[0]===mark))
  source=source.replace(mark,()=>value)
 }
 return source
}
// Reuse the already reviewed signing/time and simulation guards from A, only
// when the queue row itself carries the versioned admission. Old offers are
// kept in the original table and the old transport never receives a grant.
function changes(legacy){
 const keep=n=>legacy[n]
 const core=[
  [legacy[0][0],[
   " const mode2312=()=>live&&measured&&observed&&active()&&policy2312.active(env)",
   " const books=policy2312.attach({get,put,one,net,rpcs,expenses,recent,time,enabled:mode2312})",
   " let checking2312=false",
   legacy[0][0]].join('\n')],
  ["const admitted=i=>active()&&(control(i)||(","const admitted=(i,g=null)=>active()&&(control(i)||books.validate(g||books.queued(encode(c,i).digest),i)||("],
  ["return {active,advance,diagnostic,history,delay,offer,","return {discount2312:books.offer,active,advance,diagnostic,history,delay,offer,"],
  ["async add(packet){","async add(packet,optIn=false){"],
  [legacy[8][0],[
   "   if(!optIn)return relay.add(packet)",
   "   const prior=relay.status(encode(c,packet.intent).digest)",
   "   if(prior)return prior",
   "   check(mode2312()&&!running&&!checking2312,'GAS_RESERVED')",
   "   checking2312=true",
   "   try{return await relay.add(packet,await books.admit(packet.intent))}finally{checking2312=false}",
   "  }}"].join('\n')],
  [legacy[6][0],legacy[6][1].replace('admitting2311a','checking2312')],
  [legacy[3][0],legacy[3][1].replace('allocation,','books,')],
  [legacy[9][0],legacy[9][1].replace('allocation,','books,')],
  ['const add=async packet=>{','const add=async (packet,grant=null)=>{'],
  ['admit?await admit(i):','admit?await admit(i,grant):'],
  [legacy[10][0],[
   "  if(grant){books.reserve();check(books.validate(grant,i),'FEE_POLICY')}",
   "  else if(books&&books.enabled())check(!books.open(),'GAS_RESERVED')",
   legacy[10][0]].join('\n')],
  ["JSON.stringify({intent:i,signature}),'QUEUED'","JSON.stringify(grant?{intent:i,signature,policy2312:grant}:{intent:i,signature}),'QUEUED'"],
  [legacy[11][0],"   const allocation=books?.queued(x.id)?books:null\n"+legacy[11][1]],
  keep(12),keep(4),keep(13),keep(14),keep(15),
  [legacy[5][0],legacy[5][1].replace('if(allocation)await allocation.protect','if(metered)await books.protect')]
 ]
 const gate=[
  ["import {DurableObject}","import {DurableObject,WorkerEntrypoint}"],
  ['return lane(env).fetch(req)',"if(req.headers.has('x-internal-2312'))return new Response(null,{status:403})\n  return lane(env).fetch(req)"],
  [" const u=new URL(request.url),path=u.pathname,m=request.method"," const u=new URL(request.url),path=u.pathname,m=request.method\n  const optIn=request.headers.get('x-internal-2312')==='v1'"],
  ["    return response(this.cached)",[
   "    if(!optIn)return response(this.cached)",
   "    const parent=this.cached",
   "    if(this.discount12?.parent!==parent){",
   "     const p=this.core.discount2312(parent)",
   "     this.discount12={parent,p}",
   "     p.catch(()=>{if(this.discount12?.p===p)this.discount12=null})",
   "    }",
   "    const v=await this.discount12.p",
   "    if(parent!==this.cached||revision!==this.core.revision()||v.until<=Date.now()+500)return response({error:'STATE_CHANGED'},409)",
   "    return response(v)"].join('\n')],
  ['await this.core.add(job)','await this.core.add(job,optIn)']
 ]
 const entry=[
  "export class Price2312 extends WorkerEntrypoint {",
  " async fetch(request){",
  "  const u=new URL(request.url)",
  "  if(u.origin!=='https://private.invalid'||u.search||!(request.method==='GET'&&u.pathname==='/intent/fees'||request.method==='POST'&&u.pathname==='/intent'))return new Response(null,{status:404})",
  "  const internal=new Request(request)",
  "  internal.headers.set('x-internal-2312','v1')",
  "  return lane(this.env).fetch(internal)",
  " }",
  "}"].join('\n')
 return {core,gate,entry}
}
function patch(coreSource,gateSource){
 if(sha(coreSource)!==old.expected||sha(gateSource)!==gateway)throw Error('EXECUTOR_SOURCE_DRIFT')
 const spec=changes(old.changes)
 return {core:"import policy2312 from './policy2312.mjs'\n"+edits(coreSource,spec.core),gate:edits(gateSource,spec.gate)+'\n'+spec.entry+'\n'}
}
function build(){
 return require('../../vault/node_modules/esbuild').buildSync({entryPoints:[path.resolve(__dirname,'policy.cjs')],
  platform:'browser',format:'esm',bundle:true,target:'es2022',write:false,minify:true}).outputFiles[0].text
}
if(require.main===module){
 const [mode,core,gate,dir]=process.argv.slice(2)
 if(mode==='--build'&&!gate){
  const policy=build()
  fs.writeFileSync(core,policy,{flag:'wx',mode:0o600})
  console.log('STAGED_POLICY',sha(policy))
 }else if(mode==='--stage'&&dir){
  const s=patch(fs.readFileSync(core,'utf8'),fs.readFileSync(gate,'utf8'))
  fs.mkdirSync(dir,{mode:0o700})
  for(const [file,v] of [[path.basename(core),s.core],[path.basename(gate),s.gate],['policy2312.mjs',build()]]){
   fs.writeFileSync(path.resolve(dir,file),v,{flag:'wx',mode:0o600})
   console.log('OFFLINE_ONLY',sha(v))
  }
 }else throw Error('OFFLINE_ONLY')
}
module.exports={build,patch,changes,edits}
