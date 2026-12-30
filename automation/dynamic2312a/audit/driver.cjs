'use strict'
const fs=require('node:fs'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const {check,ancestry,manifest,read,sha,seal}=require('./seal.cjs')
const {offline,temporary,isolatedEnv,restart,platform}=require('./budget.cjs')
const {exercise}=require('./exercise.cjs')
function extract(root,repo){
  check(repo&&path.isAbsolute(repo)&&!fs.existsSync(path.resolve(root,'sealed')),'ORDER')
  const m=manifest(read(root,'expected-modules.json'))
  function git(...args){
    const r=spawnSync('git',['--no-replace-objects','-C',repo,...args],{
      windowsHide:true,timeout:15000,stdio:['ignore','pipe','pipe'],maxBuffer:33554432})
    check(!r.error&&r.status===0,'GIT')
    return r.stdout
  }
  check(git('branch','--show-current').toString().trim()===m.branch,'BRANCH')
  git('merge-base','--is-ancestor',m.commit,'HEAD')
  for(const [f,h] of Object.entries({...m.sourceSha256,...m.transitiveSha256})){
    const bytes=git('cat-file','blob',m.commit+':'+f)
    check(sha(bytes)===h,'GIT_PIN')
    let dir=path.resolve(root,'source')
    ancestry(dir)
    for(const part of f.split('/').slice(0,-1)){
      dir=path.join(dir,part)
      if(!fs.existsSync(dir))fs.mkdirSync(dir,{mode:0o700})
      ancestry(dir)
    }
    const target=path.resolve(root,'source',f)
    if(!fs.existsSync(target))fs.writeFileSync(target,bytes,{flag:'wx',mode:0o600})
    read(root,'source/'+f,h)
  }
}
function safe(code,extra={}){
  return {code,...extra,certified:0,deploymentAllowed:false}
}
const reasons=new Set(('NODE ISOLATION MANIFEST ENTRY_MAP COMPOSITION PATH HASH TOPOLOGY MEMBERS '+
  'REPLACED BRANCH GIT GIT_PIN ORDER DEPENDENCY WORKERD SCHEMA SPEC_PIN RUNTIME_DATE_MISMATCH '+
  'NETWORK_SCOPE RANK ARGS ROUTE COUNT IDENTITY PRIVATE_DATA PRIVATE_KEY CONFIG SAFETY CHAIN ENVIRONMENT '+
  'RUNTIME_VERSION RUNTIME_HASH RUNTIME_ENV DEADLINE TAPE ORACLE EVENT BUSINESS INCOMPLETE NO_BUSINESS NO_OVERLAP PROOF UNCONSUMED HISTORY RESTART_WRITE '+
  'RESTART_READ SQLITE SPEC_MISSING CHILD INPUT').split(' '))
async function run(root,dir,mode,pin){
  offline()
  if(mode==='budget'){
    restart(root)
    return safe('CONTROLLER_RESTART_CHECKED')
  }
  const snapshot=seal(root)
  if(mode==='verify')return safe('SEALED',{modules:17,compositions:snapshot.workers.length})
  if(mode==='preflight'){
    const {latest}=platform(root)
    const later=snapshot.workers.filter(w=>w.compatibilityDate>latest).length
    return safe('PREFLIGHT',{futureDates:later})
  }
  check(!(process.env.PROMMX_COMPAT_LAB==='december'&&mode==='diagnose-july'),'INPUT')
  check(['run','diagnose-july'].includes(mode),'INPUT')
  check(fs.existsSync(path.join(root,'exec-spec.json')),'SPEC_MISSING')
  restart(root)
  return exercise(root,dir,pin,mode==='diagnose-july')
}
function parent(mode,arg){
  const root=process.cwd()
  check(['extract','verify','preflight','budget','run','diagnose-july'].includes(mode),'INPUT')
  check(process.versions.node.startsWith('24.')&&!process.env.NODE_OPTIONS&&!process.env.NODE_PATH,'NODE')
  if(mode==='extract'){
    extract(root,arg)
    return safe('PUBLIC_BLOBS_OK',{direct:5,transitive:1})
  }
  offline()
  ancestry(path.resolve(root,'lab'))
  const tmp=temporary(root)
  try{
    const child=spawnSync(process.execPath,[__filename,'--internal',root,tmp,mode,arg||''],{
      cwd:tmp,env:isolatedEnv(tmp),timeout:320000,windowsHide:true,maxBuffer:16384,stdio:['ignore','pipe','pipe']})
    check(!child.error&&[0,1].includes(child.status)&&child.stdout?.length,'CHILD')
    const report=JSON.parse(child.stdout.toString())
    check(report.certified===0&&report.deploymentAllowed===false,'CHILD')
    if(child.status!==0)process.exitCode=1
    if(report.code==='STOP')return safe('STOP',{reason:reasons.has(report.reason)?report.reason:'LOCAL_ERROR'})
    const u=n=>Number.isSafeInteger(n)&&n>=0&&n<1000000
    const list=v=>Array.isArray(v)&&v.length===14&&v.every(u)
    if(mode==='budget'&&report.code==='CONTROLLER_RESTART_CHECKED')return safe(report.code)
    if(mode==='verify'&&report.code==='SEALED'&&report.modules===17&&report.compositions===14)
      return safe(report.code,{modules:17,compositions:14})
    if(mode==='preflight'&&report.code==='PREFLIGHT'&&u(report.futureDates))
      return safe(report.code,{futureDates:report.futureDates})
    check(report.code==='LOCAL_VECTOR_MATCH'&&report.matched===14&&u(report.datesChanged)&&
      list(report.elapsed)&&list(report.completedReads)&&report.completedReads.every(x=>x>0)&&list(report.denied),'CHILD')
    return safe(report.code,{matched:14,elapsed:report.elapsed,completedReads:report.completedReads,denied:report.denied,datesChanged:report.datesChanged})
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
if(require.main===module){
  process.umask(0o077)
  const [mode,...args]=process.argv.slice(2)
  const inner=mode==='--internal'
  function emit(r){
    const s=JSON.stringify(r)+'\n'
    process.stdout.write(s)
  }
  const dec=process.env.PROMMX_COMPAT_LAB==='december'
  Promise.resolve().then(()=>inner?run(...args):parent(mode,...args))
    .then(report=>inner?report:{...report,decemberLab:dec})
    .catch(e=>{process.exitCode=1;return safe('STOP',{reason:reasons.has(e.message)?e.message:'LOCAL_ERROR'})})
    .then(emit)
}
module.exports={extract,parent}
