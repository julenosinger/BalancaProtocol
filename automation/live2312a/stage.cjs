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
   " const mode2312=()=>live&&measured&&observed&&active()&&policy2312a.active(env)",
   " const books=policy2312a.attach({get,put,one,net,rpcs,expenses,recent,time,enabled:mode2312})",
   " let checking2312=false",
   legacy[0][0]].join('\n')],
  ["const admitted=i=>active()&&(control(i)||(","const admitted=(i,g=null)=>active()&&(control(i)||books.validate(g||books.queued(encode(c,i).digest),i)||("],
  ["return {active,advance,diagnostic,history,delay,offer,","return {discount2312a:books.offer,active,advance,diagnostic,history,delay,offer,"],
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
   "  if(grant){books.reserve();const accepted=clock();check(accepted>=grant.accepted&&accepted<grant.until&&books.validate(grant,i),'FEE_POLICY');grant={...grant,accepted}}",
 
   legacy[10][0]].join('\n')],
  ["JSON.stringify({intent:i,signature}),'QUEUED'","JSON.stringify(grant?{intent:i,signature,policy2312a:grant}:{intent:i,signature}),'QUEUED'"],
  [legacy[11][0],"   const allocation=books?.queued(x.id)?books:null\n"+legacy[11][1]],
  keep(12),keep(4),keep(13),keep(14),keep(15),
  [legacy[5][0],legacy[5][1].replace('if(allocation)await allocation.protect','if(metered)await books.protect')]
 ]
 const gate=[
  ["import {DurableObject}","import {DurableObject,WorkerEntrypoint}"],
  ['return lane(env).fetch(req)',"if(req.headers.has('x-internal-2312a'))return new Response(null,{status:403})\n  return lane(env).fetch(req)"],
  [" const u=new URL(request.url),path=u.pathname,m=request.method"," const u=new URL(request.url),path=u.pathname,m=request.method\n  const optIn=request.headers.get('x-internal-2312a')==='v1'"],
  ["    return response(this.cached)",[
   "    if(!optIn)return response(this.cached)",
   "    const parent=this.cached",
   "    if(this.discount12?.parent!==parent){",
   "     const p=this.core.discount2312a(parent)",
   "     this.discount12={parent,p}",
   "     p.catch(()=>{if(this.discount12?.p===p)this.discount12=null})",
   "    }",
   "    const v=await this.discount12.p",
   "    if(parent!==this.cached||revision!==this.core.revision()||v.until<=Date.now()+500)return response({error:'STATE_CHANGED'},409)",
   "    return response(v)"].join('\n')],
  ['await this.core.add(job)','await this.core.add(job,optIn)']
 ]
 const entry=[
  "export class Price2312A extends WorkerEntrypoint {",
  " async fetch(request){",
  "  const u=new URL(request.url)",
  "  if(u.origin!=='https://private.invalid'||u.search||!(request.method==='GET'&&u.pathname==='/intent/fees'||request.method==='POST'&&u.pathname==='/intent'))return new Response(null,{status:404})",
  "  const internal=new Request(request)",
  "  internal.headers.set('x-internal-2312a','v1')",
  "  return lane(this.env).fetch(internal)",
  " }",
  "}"].join('\n')
 // A joining anonymous fee reader must not take an admission slot. The
 // original rate limiter on actual work remains in force, as does the
 // independent policy and expiry validation for every caller.
 gate.push(["  if(this.active>=5)return response({error:'BUSY'},429)",[
  "  if(m==='GET'&&path==='/intent/fees'&&this.pending){",
  "   if((this.waitingA||0)>=24)return response({error:'BUSY'},429)",
  "   this.waitingA=(this.waitingA||0)+1",
  "   try{await this.pending}catch{return response({error:'SOURCE_UNAVAILABLE'},503)}finally{this.waitingA--}",
  "  }",
  "  if(this.active>=5)return response({error:'BUSY'},429)"
 ].join('\n')])
 // Only the new binding can grant the new price. Drain normally before
 // disabling the gate. The canonical table, uniqueness keys and signer stay.
 const methods="const methods=new Set(['eth_call','eth_estimateGas','eth_getCode','eth_chainId','eth_getTransactionCount','eth_getBlockByNumber','eth_getBlockByHash','eth_getStorageAt','eth_getBalance','eth_blockNumber','eth_getTransactionReceipt','eth_getTransactionByHash'])"
 const line="  const queue=[],source=j?'DRPC':alternate?'KINETIQ':'PUBLICNODE'"
 const note="   const note=(reason,status)=>observer({source,method:batch[0].method,n:batch.length,ms:Date.now()-start,reason,status})"
 const onFailure="  const error=throttle||response.status===429&&safe.error==='SERVICE_UNAVAILABLE'?'RPC_THROTTLED':safe.error\n  return {role:safe.role,stage:safe.stage,error,retryAfterMs:b.retryAfterMs}"
 core.push(
  [methods,methods.slice(0,-2)+",'eth_gasPrice','eth_feeHistory','eth_maxPriorityFeePerGas'])"],
  [line,line+"\n  const governor=policy2312a.control(source)"],
  ["   if(active>=2)await new Promise(resolve=>queue.push(resolve))",
   "   governor.guard()\n   if(queue.length>=24)throw Error('BUSY')\n   if(active>=2)await new Promise(resolve=>queue.push(resolve))"],
  [note,note+"\n   let httpA=null,rpcA=null,hintA=null"],
  ["    try{res=await fetch(url,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json'},",
   "    await governor.start(pause)\n    try{res=await fetch(url,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json'},"],
  ["     await res.body?.cancel()\n     const code=res.status===429?",
   "     httpA=res.status;hintA=res.headers.get('Retry-After')\n     await res.body?.cancel()\n     const code=res.status===429?"],
  ["    if(rows.some(x=>x.error&&(/rate limit|throttl|too many requests/i.test(x.error.message)||x.error.code===429))){",
   "    httpA=res.status;hintA=res.headers.get('Retry-After');rpcA=rows.find(x=>[429,-32005,-32017].includes(x.error?.code))?.error.code??rows.find(x=>x.error)?.error.code\n    if(rows.some(x=>x.error&&(/rate limit|throttl|too many requests/i.test(x.error.message)||[429,-32005,-32017].includes(x.error.code)))){"],
  ["    return rows\n   }finally{\n    if(queue.length)queue.shift()()",[
   "    governor.signal(batch,rpcA==null?'OK':'READ_ERROR',httpA,rpcA,null,Date.now()-start,active)",
   "    return rows",
   "   }catch(e){",
   "    governor.signal(batch,e.message,httpA,rpcA,hintA,Date.now()-start,active)",
   "    if(governor.active())e.wait2312=governor.active()",
   "    throw e",
   "   }finally{",
   "    if(queue.length)queue.shift()()"].join('\n')],
  ["    if(!attempt&&['TIMEOUT','RPC_THROTTLED','RPC_UNAVAILABLE'].includes(e.message)){",
   "    if(!attempt&&!governor.active()&&['TIMEOUT','RPC_UNAVAILABLE'].includes(e.message)){"],
  ["    return group?send(batch):(await Promise.all(batch.map(x=>send([x])))).flat()",
   "    return group?governor.run(batch,send):(await Promise.all(batch.map(x=>governor.run([x],send)))).flat()"],
  ["  const r=await source.fetch(new Request(c.source+'/api/v5/'+k+", "  policy2312a.sourceReady(k)\n  const r=await source.fetch(new Request(c.source+'/api/v5/'+k+"],
  ["  check(r.ok,r.status===429?'RPC_THROTTLED':'SOURCE_UNAVAILABLE')","  policy2312a.marketCheck(k,r)"],
  [" const candles=engine({history,load:async(_k,query,signal)=>{"," const candles=engine({history,load:async(_k,query,signal)=>{\n  policy2312a.sourceReady('candles')"],
  ["  check(r.ok,r.status===429?'RPC_THROTTLED':'CANDLES_UNAVAILABLE')","  policy2312a.marketCheck('candles',r)"],
  ["if(!tapePromise||time()-tapeAt>2500||time()+1500>=tapeUntil){","if(!tapePromise||tapeUntil!==Infinity&&(time()-tapeAt>2500||time()+1500>=tapeUntil)){"],
  ["  check(active(),'DISABLED')\n  const state=anchor??net.head(rpcs)","  check(active(),'DISABLED')\n  if(!anchor&&(running||checking2312)&&tasks().some(x=>x.stage==='PREPARING'))throw Error('BUSY')\n  const state=anchor??net.head(rpcs)"],
  [onFailure,"  return policy2312a.proofFailure(b,response)"],
  ["    const e=Error(reason)","    const e=Error(reason)\n    if(['BUSY','RPC_THROTTLED','SOURCE_UNAVAILABLE'].includes(reason)&&Number.isSafeInteger(b.retryAfterMs)&&b.retryAfterMs>0)e.wait2312=b.retryAfterMs"],
  ["x.tries<3&&TRANSIENT.has(code)&&clock()+45000","x.tries<3&&TRANSIENT.has(code)&&clock()+Math.max(45000,24000+(e.wait2312||0))"],
  ["e.retryAfterMs||21000:21000)","e.retryAfterMs||21000:Math.max(21000,e.wait2312||0))"]
 )
 return {core,gate,entry}
}
function patch(coreSource,gateSource){
 if(sha(coreSource)!==old.expected||sha(gateSource)!==gateway)throw Error('EXECUTOR_SOURCE_DRIFT')
 const spec=changes(old.changes)
 return {core:"import policy2312a from './policy2312a.mjs'\n"+edits(coreSource,spec.core),gate:edits(gateSource,spec.gate)+'\n'+spec.entry+'\n'}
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
  for(const [file,v] of [[path.basename(core),s.core],[path.basename(gate),s.gate],['policy2312a.mjs',build()]]){
   fs.writeFileSync(path.resolve(dir,file),v,{flag:'wx',mode:0o600})
   console.log('OFFLINE_ONLY',sha(v))
  }
 }else throw Error('OFFLINE_ONLY')
}
module.exports={build,patch,changes,edits}
