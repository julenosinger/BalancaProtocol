'use strict'
// Offline orchestration in a separately reviewed, read-only checkout.
// No source patch, approval setter, network route or private payload output.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {createHash}=require('node:crypto')
const {isDeepStrictEqual:same}=require('node:util')
const {spawnSync}=require('node:child_process')
const ids=[1,2,3,5,7,9,11,13]
const roles=['reader','executor','automation','oracle','reporter','witness','reconciler','verifier']
const sha=b=>createHash('sha256').update(b).digest('hex')
const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)&&!/^0+$/.test(x)
const check=(x,c)=>{if(!x)throw Error(c)}
function bound(req,graph){
 check(pin(req.reviewedSpecSha256)&&pin(req.independentlyReviewedReferenceSha256)&&
  req.reviewedSpecSha256!==req.independentlyReviewedReferenceSha256,'REVIEW_REQUIRED')
 check(graph.chain===99901&&graph.deploymentAllowed===false&&graph.maySign===false&&
  graph.writes===0&&graph.certified===0&&graph.executable===false&&graph.privateInputs===0&&
  graph.entry==='ReaderSet2312A.reviewCost'&&graph.owner==='Window02'&&same(graph.selected,ids)&&
  graph.target==='prommx-239-executor-mainnet'&&graph.activeBindingChanged===false&&
  graph.policy==='b1fdd01e2042b9a649cf82e27d2315054c33a9c8fbac868ed3d4a54dfe76ad03','GRAPH')
 check(req.cases.length===14&&same(req.cases.filter(x=>x.chain===99901).map(x=>x.id),ids)&&
  req.cases.reduce((n,x)=>n+x.fields.length,0)===122,'COMPATIBILITY')
 const total=ids.reduce((n,id,i)=>{
  const x=req.cases[id-1]
  check(x.id===id&&x.role===roles[i]&&x.fields.length===[7,5,5,5,11,11,11,11][i],'IDENTITY')
  return n+x.fields.length
 },0)
 check(total===66&&graph.topology.length===11,'SCOPE')
}
function summarize(req,g,out,pinSums,commit){
 bound(req,g)
 check(out.code==='PRIVATE_LOCAL_VECTOR_MATCH'&&out.matched===14&&out.profiles.length===14&&
  out.commit===commit&&out.releaseSumsSha256===pinSums&&out.specSha256===req.reviewedSpecSha256&&
  out.referenceSha256===req.independentlyReviewedReferenceSha256&&out.expectedModulesSha256===req.expectedModulesSha256&&
  out.topologySha256===req.topologySha256&&out.writes===0&&out.certified===0&&out.deploymentAllowed===false&&
  out.maySign===false&&out.executable===false&&out.liveProviderVerification===false,'CLOSURE')
 const node=name=>g.topology.find(x=>x.name===name)
 check(same(node('common').durableObjects,{READ_BUDGET:{className:'ReadBudget',useSQLite:true}})&&
  same(node('profiles').serviceBindings,{COMMON:'common'}),'METER')
 const routes=node('readset').serviceBindings
 check(same(routes.WINDOW_02,{name:'common',entrypoint:'Window02'})&&
  same(routes.ROOM_01,{name:'common',entrypoint:'Window01'})&&Object.keys(routes).length===10,'WINDOW')
 const results=ids.map((id,i)=>{
  const x=out.profiles[id-1],n=String(id).padStart(2,'0'),name='reader'+n
  const y=node(name)
  check(x.id===id&&x.role===roles[i]&&x.chain===99901&&x.binding==='READER_'+n&&
   x.meter==='shipping/reader-scope.mjs#Meter'+n&&pin(x.readerSha256)&&y.sha256===x.readerSha256&&
   y.file==='readers/'+n+'.mjs'&&same(y.serviceBindings,{RPC_CAPACITY:{name:'profiles',entrypoint:'Meter'+n}})&&
   same(routes[x.binding],{name,entrypoint:id<7?'Review2312A':'Observation2312A'})&&
   [x.elapsedMs,x.closed,x.denied].every(v=>Number.isSafeInteger(v)&&v>=0)&&x.closed>0,'PROFILE')
  return {id,closed:x.closed,denied:x.denied,elapsedMs:x.elapsedMs}
 })
 return {code:'MAINNET_OFFLINE_MATCH_ONLY',commit,releaseSumsSha256:pinSums,results,
  fields:66,r0:4,legacyCertified:0,certified:0,live:false,deploymentAllowed:false}
}
// Verify only a fixed local dependency list. The archive cannot supply paths
// to the filesystem outside the attested kit. No module is loaded here.
const required=[
 'automation/v5/runtime234.cjs','automation/v5/releases234.cjs','automation/controlled/post-config.cjs',
 'automation/v5/tokens23.cjs','automation/live239/release.json',
 'automation/dynamic2312a/shipping/mainnet-session.cjs','automation/dynamic2312a/shipping/independent-inputs.cjs',
 'automation/dynamic2312a/shipping/draft-mainnet.cjs','automation/dynamic2312a/audit/budget.cjs',
 'automation/dynamic2312a/shipping/private-handoff.cjs',
 'automation/dynamic2312a/shipping/readers-vector.cjs',
 'automation/dynamic2312a/audit/plan.cjs','automation/dynamic2312a/audit/seal.cjs',
 'automation/dynamic2312a/private-vector.cjs','automation/dynamic2312a/private-reference.cjs',
 'automation/lab/role-oracle.cjs','automation/lab/archive-oracle.cjs',
 'automation/lab/continuity02.cjs','automation/live2312a/policy.cjs','vault/package-lock.json'
]
function disjoint(dirs){
 check(new Set(dirs).size===3&&dirs.length===3&&dirs.every(x=>path.isAbsolute(x)&&
  !dirs.some(y=>y!==x&&!path.isAbsolute(path.relative(x,y))&&
   path.relative(x,y).split(path.sep)[0]!=='..')),'LAYOUT')
}
function verifySources(g,rel,local,read){
 check(rel.pins['automation/live2312a/policy.cjs']===g.policy&&g.publicRoutes.length===0&&
  rel.automaticDeployment===false&&rel.operationalApproval===false&&rel.mainnetGraph.operational===false,'RELEASE')
 for(const k of required)check(pin(rel.pins[k])&&sha(local(k))===rel.pins[k],'CHECKOUT')
 const files=new Map(['common','profiles','readset'].map(x=>[x,'mainnet/'+x+'.mjs']))
 for(const id of ids){
  const n=String(id).padStart(2,'0')
  files.set('reader'+n,'readers/'+n+'.mjs')
 }
 for(const node of g.topology){
  const file=files.get(node.name)
  check(file&&node.file===file&&pin(node.sha256)&&sha(read(file))===node.sha256,'GRAPH_BYTES')
  files.delete(node.name)
 }
 check(files.size===0,'GRAPH_BYTES')
}
// Compare the complete ordered field list, never just the two counts.
// Do this without importing any subject modules or reading the private lab.
function verifyReceipt(req,g,rel,read){
 const selected=req.cases.filter(x=>x.chain===99901)
 const shape=Buffer.from(JSON.stringify(selected.map(({id,fields})=>[id,fields])))
 const stageSha256=sha(read('offline/independent-inputs.cjs'))
 const local=rel.pins['automation/dynamic2312a/shipping/independent-inputs.cjs']
 const sessionSha256=rel.pins['automation/dynamic2312a/shipping/mainnet-session.cjs']
 check(pin(sessionSha256)&&stageSha256===local,'CHECKOUT')
 const graphSha256=sha(read('mainnet/graph.json')),requirementsSha256=sha(read('offline/requirements.json'))
 const entry=JSON.parse(read('offline/mainnet-inputs.json'))
 check(same(req,JSON.parse(read('offline/requirements.json')))&&same(g,JSON.parse(read('mainnet/graph.json')))&&
  same(entry,{requirementsSha256,graphSha256,selectedShapeSha256:sha(shape),total:14,selected,selectedFields:66,
   independentReviewRequired:true,certified:0,deploymentAllowed:false,commit:rel.commit,
   stageSha256,sessionSha256}),'FIELD_RECEIPT')
}
const stages=['INPUT','DISTRIBUTION','APPROVAL','ISOLATION','SEAL_AND_VECTOR','PREFLIGHT','RESTART_AND_REPLAY','RESEAL']
const reasons=['INDEPENDENT_REVIEW_REQUIRED','SPEC_PIN','REFERENCE_SPEC','REFERENCE','REVIEW_BINDING',
 'ISOLATION','WORKERD','NODE','PREFLIGHT','LAYOUT','SUBJECT','PACKAGE_PIN','PACKAGE_HASH','MODULE',
 'PROFILE','FIELDS','RESULT','CLOSURE','REPLACED','HASH','PATH','COMPOSITION','TOPOLOGY','MEMBERS','REJECTED']
function stopped(result){
 if(result.status!==1||result.error||result.stderr?.length!==0||!result.stdout)return
 let v
 try{v=JSON.parse(result.stdout)}catch{return}
 if(v?.code==='STOP'&&v.certified===0&&v.writes===0&&v.maySign===false&&v.executable===false&&
   v.deploymentAllowed===false&&stages.includes(v.stage)&&reasons.includes(v.reason))
  return {stage:v.stage,reason:v.reason}
}
function main(){
 const [root,pinSums,commit]=process.argv.slice(2)
 check(process.argv.length===5&&pin(pinSums)&&/^[0-9a-f]{40}$/.test(commit)&&
  process.versions.node.startsWith('24.')&&!process.execArgv.length&&!process.env.NODE_PATH&&
  !process.env.NODE_OPTIONS&&process.env.PROMMX_COMPAT_LAB==='december'&&
  !Object.values(os.networkInterfaces()).flat().some(n=>n&&!n.internal),'ISOLATION')
 check(path.isAbsolute(root)&&fs.realpathSync.native(root)===root,'LAYOUT')
 const checkout=path.resolve(__dirname,'../../..'),lab=process.cwd()
 disjoint([checkout,lab,root])
 for(const dir of [checkout,lab,root])check(fs.realpathSync.native(dir)===dir&&fs.lstatSync(dir).isDirectory(),'LAYOUT')
 const local=k=>{
  const f=path.join(checkout,k),s=fs.lstatSync(f)
  check(fs.realpathSync.native(f)===f&&s.isFile()&&s.nlink===1&&s.size<33554432,'CHECKOUT')
  return fs.readFileSync(f)
 }
 const list=path.join(root,'SHA256SUMS'),meta=fs.lstatSync(list)
 check(meta.isFile()&&meta.nlink===1&&meta.size<33554432,'SUMS')
 const sums=fs.readFileSync(list)
 check(sha(sums)===pinSums,'SUMS')
 const read=k=>{
  const p=path.join(root,k),s=fs.lstatSync(p)
  check(fs.realpathSync.native(p)===p&&s.isFile()&&s.nlink===1&&s.size<33554432,'FILE')
  const b=fs.readFileSync(p)
  check(sums.toString().split('\n').filter(x=>x.endsWith('  '+k)).join('')===sha(b)+'  '+k,'HASH')
  return b
 }
 const req=JSON.parse(read('offline/requirements.json'))
 const graph=JSON.parse(read('mainnet/graph.json'))
 const rel=JSON.parse(read('release.json'))
 bound(req,graph)
 check(rel.commit===commit&&rel.mainnetGraph.sha256===sha(read('mainnet/graph.json')),'RELEASE')
 const verifyInputs=()=>{
  check(sha(fs.readFileSync(list))===pinSums,'SUMS')
  for(const k of ['offline/requirements.json','release.json','mainnet/graph.json','offline/private-handoff.cjs'])read(k)
  verifySources(graph,rel,local,read)
  verifyReceipt(req,graph,rel,read)
 }
 verifyInputs()
 const fields=require('../private-vector.cjs').fields
 check(req.cases.every((c,i)=>c.id===i+1&&same(c.fields,fields(i))),'FIELD_RECEIPT')
 const verify=require('./private-handoff.cjs').inspect(root,pinSums)
 check(verify.reviewedInputsBound===true&&verify.commit===commit,'BUILD')
 const v=require('./readers-vector.cjs').preflight(process.cwd(),path.join(root,'readers'),
  req.reviewedSpecSha256,req.independentlyReviewedReferenceSha256)
 check(v.cases===14&&v.fields===122&&v.privateHandlersExecuted===0&&v.approved===false,'PROJECTION')
 verifyInputs()
 const result=spawnSync(process.execPath,[path.join(root,'offline/private-handoff.cjs'),pinSums],
  {stdio:['ignore','pipe','pipe'],timeout:690000,maxBuffer:32768,windowsHide:true})
 verifyInputs()
 const failure=stopped(result)
 if(failure)return {code:'STOP',...failure,certified:0,deploymentAllowed:false}
 check(!result.error&&result.status===0&&result.stderr.length===0,'REPLAY')
 return summarize(req,graph,JSON.parse(result.stdout),pinSums,commit)
}
module.exports={bound,summarize,disjoint,verifySources,verifyReceipt,stopped}
if(require.main===module){
 process.umask(0o077)
 try{
  const output=main()
  console.log(JSON.stringify(output))
  if(output.code==='STOP')process.exitCode=1
 }
 catch(e){
  const code=['ISOLATION','LAYOUT','CHECKOUT','GRAPH_BYTES','FIELD_RECEIPT','SUMS','REVIEW_REQUIRED','BUILD','PROJECTION','REPLAY','CLOSURE','PROFILE','WINDOW'].includes(e?.message)?e.message:'STOP'
  console.log(JSON.stringify({code,certified:0,deploymentAllowed:false}))
  process.exitCode=1
 }
}
