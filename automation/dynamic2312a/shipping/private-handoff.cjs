'use strict'
// Standalone entry point inside the reviewed distribution. No template
// rewriting, arbitrary loader, "diagnose" path, mutable approval or timer shim.
// The out-of-band SHA256SUMS commitment is to the entire immutable release,
// not a way to supply spec or reference pins to the sealed exercise.
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const {isDeepStrictEqual:same}=require('node:util')
const hash=x=>createHash('sha256').update(x).digest('hex')
const pin=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)&&!/^0+$/.test(x)
const check=(ok,reason)=>{if(!ok)throw Error(reason)}
const label=id=>String(id).padStart(2,'0')
const sealed=Object.freeze({certified:0,writes:0,maySign:false,executable:false,deploymentAllowed:false})
const PRICE='b1fdd01e2042b9a649cf82e27d2315054c33a9c8fbac868ed3d4a54dfe76ad03'
function reviewed(req,code){
 const spec=req.reviewedSpecSha256,ref=req.independentlyReviewedReferenceSha256
 const fixed=(name,value)=>{
  const atom='const '+name+'='
  const chunks=code.split(atom)
  check(chunks.length===2&&[JSON.stringify(value),"'"+value+"'"].includes(chunks[1].split('\n')[0].trim()),'REVIEW_BINDING')
 }
 check((spec===null&&ref===null)||(pin(spec)&&pin(ref)&&spec!==ref),'REVIEW_BINDING')
 fixed('reviewedPin',spec)
 fixed('referencePin',ref)
 return spec!==null
}
// Cross-bind each emitted reader to the exact *different* sealed invocation
// profile. Correct aggregate counts cannot excuse swapping two RPC lanes.
function inventory(release,m,req,pins,seal,plan){
 check(release.phase==='2.3.12A'&&release.branch==='feature/prommx-2.3.12a-shared-infrastructure-reliability'&&
  /^[0-9a-f]{40}$/.test(release.commit)&&release.operationalApproval===false&&
  release.automaticDeployment===false&&release.privateInputsIncluded===false&&release.signedOrCertified===0&&
  release.publicRoutesAddedToFinancialServices===0&&release.pins['automation/live2312a/policy.cjs']===PRICE,'RELEASE')
 check(req.physicalMeterRequired===true&&req.publicExamplesAccepted===false&&req.ready===false&&
  req.requiredMode==='independent-read-only'&&req.expectedModulesSha256===seal.PIN&&req.topologySha256===plan.TOPOLOGY&&
  Array.isArray(req.cases)&&req.cases.length===14,'REQUIREMENTS')
 check(m.format==='PROMMX_2312A_READ_SERVICES_V1'&&m.writes===0&&m.certified===0&&m.privateModules===0&&
  m.deploymentAllowed===false&&same(m.publicRoutes,[])&&Array.isArray(m.readers)&&m.readers.length===14&&
  same(m.controller,{binding:'RPC_CAPACITY',mandatory:true,sharedBy:14})&&
  m.router.file==='router.mjs'&&m.router.entrypoint==='ReaderSet2312A'&&
  same(m.router.bindings,m.readers.map(x=>x.binding))&&m.archive.file==='archive02.json'&&
  same(release.archive02,m.archive)&&m.archive.scope==='HISTORICAL_FEE_RECONCILIATION_ONLY'&&
  m.archive.sha256===m.sha256[m.archive.file],'MANIFEST')
 const adapter='shipping/reader-scope.mjs',bindings=release.bindings
 check(pin(pins.get(adapter))&&bindings[adapter]?.COMMON==='infrastructure/capacity.mjs'&&
  pin(pins.get('infrastructure/capacity.mjs'))&&!Object.hasOwn(bindings,'readers/*')&&
  bindings['site/index.mjs']?.PRICE_2312A==='unchanged:Price2312A'&&
  bindings['infrastructure/history-archive.mjs']?.ARCHIVE_UPSTREAM==='closed','SCOPE')
 const numbers=Array.from({length:14},(_,i)=>label(i+1)+'.mjs')
 const expected=[...numbers,m.router.file,m.archive.file]
 check(same(expected.sort(),Object.keys(m.sha256).sort())&&new Set(Object.values(m.sha256)).size===16&&
  expected.every(name=>pin(m.sha256[name])&&pins.get('readers/'+name)===m.sha256[name]),'MODULE')
 return m.readers.map((x,i)=>{
  const id=i+1,n=label(id),p=seal.profile(i),c=req.cases[i]
  const route=bindings['readers/'+n+'.mjs']
  check(x.id===id&&x.chain===p.chain&&x.role===p.role&&x.network===(p.chain===99901?'mainnet':'testnet')&&
   x.binding==='READER_'+n&&x.file===n+'.mjs'&&x.method===(i>=6?'observe':'inspect')&&
   x.entrypoint===(i>=6?'Observation2312A':'Review2312A')&&
   x.lane===(i>=6?p.role:i===1?'executor':[0,3].includes(i)?'public':'coordinator')&&
   route?.RPC_CAPACITY===adapter+'#Meter'+n&&route.descriptor==='readers/manifest.json','PROFILE')
  check(c.id===id&&c.chain===p.chain&&c.role===p.role&&Array.isArray(c.fields)&&c.fields.length>=2&&
   new Set(c.fields).size===c.fields.length,'FIELDS')
  return {id,chain:p.chain,role:p.role,entry:p.entry,method:p.method,
   binding:x.binding,readerSha256:m.sha256[x.file],meter:route.RPC_CAPACITY,fields:c.fields}
 })
}
function verify(root,commitment){
 check(path.isAbsolute(root)&&fs.realpathSync.native(root)===root&&pin(commitment),'PACKAGE_PIN')
 // No package code is imported until all registered bytes are checked.
 const pins=new Map()
 function read(name,digest){
  const file=path.join(root,name)
  const st=fs.lstatSync(file)
  check(st.isFile()&&st.nlink===1&&st.size<=33554432&&fs.realpathSync.native(file)===file,'PACKAGE_PATH')
  const b=fs.readFileSync(file)
  check(pin(digest)&&hash(b)===digest,'PACKAGE_HASH')
  return b
 }
 const checks=read('SHA256SUMS',commitment).toString('utf8')
 check(checks.endsWith('\n')&&checks.length<=262144,'PACKAGE_SUMS')
 for(const line of checks.slice(0,-1).split('\n')){
  const name=line.slice(66),sha=line.slice(0,64)
  check(line.slice(64,66)==='  '&&name!=='SHA256SUMS'&&name.split('/').every(k=>
   /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(k)&&!k.endsWith('.'))&&!pins.has(name),'PACKAGE_SUMS')
  pins.set(name,sha)
  read(name,sha)
 }
 const found=[]
 function walk(dir){
  for(const q of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
   const name=dir+q.name
   if(q.isDirectory())walk(name+'/')
   else{check(q.isFile()&&q.name!=='package.json','PACKAGE_PATH');found.push(name)}
  }
 }
 walk('')
 check(same(found.sort(),['SHA256SUMS',...pins.keys()].sort()),'PACKAGE_MEMBERS')
 const file=k=>path.join(root,'offline',k+'.cjs')
 for(const k of ['private-handoff','seal','plan','exercise','vector','driver','budget','compat','meter','reservation','c5'])
  check(pin(pins.get('offline/'+k+'.cjs')),'MISSING_STAGE')
 check(hash(fs.readFileSync(__filename,'utf8').trimEnd()+'\n')===pins.get('offline/private-handoff.cjs'),'SELF_PIN')
 const seal=require(file('seal')),plan=require(file('plan'))
 const data=name=>seal.read(root,name,pins.get(name))
 const parse=name=>seal.json(data(name))
 const rel=parse('release.json'),req=parse('offline/requirements.json'),readers=parse('readers/manifest.json')
 const rows=inventory(rel,readers,req,pins,seal,plan)
 const approved=reviewed(req,data('offline/exercise.cjs').toString('utf8'))
 return {seal,plan,req,rows,approved,file,commit:rel.commit}
}
function inspect(root,commitment){
 const {rows,approved,commit}=verify(root,commitment)
 return {code:'PACKAGE_BINDINGS',commit,profiles:rows.length,r0:rows.filter(x=>x.id>=7).length,
  reviewedInputsBound:approved,privateModulesLoaded:0,...sealed}
}
// The original review driver is the only execution path. A reviewed package
// must already carry both commitments and the original pressure checks.
// No authority is derived from a hash of the local private inputs.
function reconcile(rows,cases,counts,result){
 check(result?.code==='LOCAL_VECTOR_MATCH'&&result.matched===14&&result.datesChanged===0&&
  result.certified===0&&result.deploymentAllowed===false&&
  [rows,cases,counts,result.elapsed,result.completedReads,result.denied].every(a=>Array.isArray(a)&&a.length===14),'RESULT')
 const valid=x=>Number.isSafeInteger(x)&&x>=0
 return rows.map(({id,chain,role,binding,meter,readerSha256},i)=>{
  const c=cases[i],elapsedMs=result.elapsed[i],closed=result.completedReads[i],denied=result.denied[i]
  check(valid(elapsedMs)&&elapsedMs<c.deadlineMs&&valid(closed)&&closed>0&&closed===counts[i]&&valid(denied),'CLOSURE')
  return {id,chain,role,binding,meter,readerSha256,elapsedMs,closed,denied}
 })
}
function handoff(root,digest,advance){
 const lab=process.cwd()
 advance('DISTRIBUTION')
 check(process.versions.node.startsWith('24.')&&!process.env.NODE_OPTIONS&&!process.env.NODE_PATH&&
  !process.execArgv.length&&process.env.PROMMX_COMPAT_LAB==='december','NODE')
 const outside=(a,b)=>path.isAbsolute(path.relative(a,b))||path.relative(a,b).split(path.sep)[0]==='..'
 check(path.dirname(__dirname)===root&&path.basename(__dirname)==='offline'&&
  outside(root,lab)&&outside(lab,root),'LAYOUT')
 const {seal,plan,req,rows,file,approved,commit}=verify(root,digest)
 advance('APPROVAL')
 check(approved,'INDEPENDENT_REVIEW_REQUIRED')
 const spec=req.reviewedSpecSha256,reference=req.independentlyReviewedReferenceSha256
 const exercise=require(file('exercise'))
 check(exercise.approved(spec)===true,'SPEC_PIN')
 advance('ISOLATION')
 require(file('budget')).offline()
 const snapshot=()=>{
  const {m,workers}=seal.seal(lab)
  const topology=plan.topology(seal.read(lab,'topology.json'))
  const c=plan.validate(seal.json(seal.read(lab,'exec-spec.json',spec)),m,topology)
  const v=seal.json(seal.read(lab,'reference-2312a.json',reference))
  check(v.spec===spec&&v.mode===req.requiredMode,'REFERENCE_SPEC')
  exercise.review(c,topology)
  const match=require(file('vector')).match(c,v,seal.PIN)
  check(same(match,{formatMatches:14,certified:0,deploymentAllowed:false}),'REFERENCE')
  for(const [i,p] of rows.entries()){
   check(workers[i].name===c[i].service&&c[i].role===p.role&&c[i].chain===p.chain&&c[i].entry===p.entry&&
    c[i].method===p.method&&same(c[i].expect.fields,p.fields),'SUBJECT')
  }
  return c
 }
 advance('SEAL_AND_VECTOR')
 const cases=snapshot(),counts=cases.map(c=>c.tape.length)
 const {parent}=require(file('driver'))
 advance('PREFLIGHT')
 const pre=parent('preflight')
 check(pre?.code==='PREFLIGHT'&&pre.futureDates===0&&pre.certified===0&&pre.deploymentAllowed===false,'PREFLIGHT')
 // The run stage itself restarts SQLite, exercises both pressure databases,
 // calls all 14 subjects and verifies all ACKs. No direct call to a Worker.
 advance('RESTART_AND_REPLAY')
 const result=parent('run',spec)
 const profiles=reconcile(rows,cases,counts,result)
 advance('RESEAL')
 check(same(cases,snapshot())&&same(verify(root,digest).rows,rows),'REPLACED')
 return {code:'PRIVATE_LOCAL_VECTOR_MATCH',commit,releaseSumsSha256:digest,expectedModulesSha256:seal.PIN,
  topologySha256:plan.TOPOLOGY,specSha256:spec,referenceSha256:reference,profiles,matched:14,
  scope:'OFFLINE_SINGLE_VECTOR_ONLY',liveProviderVerification:false,availabilityMeasured:false,...sealed}
}
module.exports={inspect,inventory,reviewed,reconcile}
if(require.main===module){
 process.umask(0o077)
 let stage='INPUT'
 try{
  check(process.argv.length===3,'INPUT')
  const result=handoff(path.dirname(__dirname),process.argv[2],name=>{stage=name})
  process.stdout.write(JSON.stringify(result)+'\n')
 }catch(e){
  const allowed=new Set(['INDEPENDENT_REVIEW_REQUIRED','SPEC_PIN','REFERENCE_SPEC','REFERENCE','REVIEW_BINDING',
   'ISOLATION','WORKERD','NODE','PREFLIGHT','LAYOUT','SUBJECT','PACKAGE_PIN','PACKAGE_HASH','MODULE',
   'PROFILE','FIELDS','RESULT','CLOSURE','REPLACED','HASH','PATH','COMPOSITION','TOPOLOGY','MEMBERS'])
  process.stdout.write(JSON.stringify({code:'STOP',stage,reason:allowed.has(e?.message)?e.message:'REJECTED',...sealed})+'\n')
  process.exitCode=1
 }
}
