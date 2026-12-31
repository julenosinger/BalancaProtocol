'use strict'
// Local VM/CI installation of the exact release code, not an uploader.
// No cloud discovery, routes, signing bindings, secrets or Web API fallback.
const fs=require('node:fs'),p=require('node:path'),{randomUUID}=require('node:crypto')
const {isDeepStrictEqual:same}=require('node:util')
const {check,read,json,sha,ancestry,profile}=require('../audit/seal.cjs')
const {configure}=require('../audit/compat.cjs')
const date='2026-12-26'
const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const pad=i=>String(i).padStart(2,'0')
const write=(file,data)=>fs.writeFileSync(file,data,{flag:'wx',mode:0o600})
const mkdir=dir=>fs.mkdirSync(dir,{mode:0o700})
const encode=v=>JSON.stringify(v,null,2)+'\n'
const pathOK=s=>s.split('/').every(k=>/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(k)&&!k.endsWith('.'))
function list(dir){
 ancestry(dir)
 const all=[]
 const visit=prefix=>{
  for(const k of fs.readdirSync(p.join(dir,prefix))){
   const rel=prefix+k
   check(pathOK(rel),'PATH')
   const stat=fs.lstatSync(p.join(dir,rel))
   if(stat.isDirectory()){ancestry(p.join(dir,rel));visit(rel+'/')}
   else{check(stat.isFile()&&stat.nlink===1,'TYPE');all.push(rel)}
  }
 }
 visit('')
 return all.sort()
}
// Pin from the external release record. A digest recomputed from the same
// directory is sufficient only for a CI rehearsal, never independent approval.
function verified(root,pin){
 check(hash(pin),'PIN')
 const sums=read(root,'SHA256SUMS',pin).toString()
 check(sums.endsWith('\n')&&sums.length<262144,'MANIFEST')
 const files=new Map()
 for(const line of sums.slice(0,-1).split('\n')){
  const digest=line.slice(0,64),name=line.slice(66)
  check(hash(digest)&&line.slice(64,66)==='  '&&pathOK(name)&&name!=='SHA256SUMS'&&!files.has(name),'MANIFEST')
  files.set(name,read(root,name,digest))
 }
 check(same(list(root),['SHA256SUMS',...files.keys()].sort()),'EXTRA')
 return files
}
function bindings(reader,capacity){
 check(reader.format==='PROMMX_2312A_READ_SERVICES_V1'&&reader.readers.length===14&&
  reader.privateModules===0&&reader.writes===0&&reader.certified===0&&reader.deploymentAllowed===false&&
  reader.publicRoutes.length===0&&reader.compatibility_date===date&&same(reader.compatibility_flags,['nodejs_als'])&&
  same(reader.controller,{binding:'RPC_CAPACITY',mandatory:true,sharedBy:14}),'READ_SCOPE')
 check(capacity.automatedDeployment===false&&capacity.scope==='PUBLIC_READ_ONLY'&&
  capacity.requiresSeparateNamespaces===true&&capacity.compatibilityDate===date,'CAPACITY')
 const limits=k=>capacity.workers[k].vars.READ_LIMITS
 const normal=limits('capacity.mjs'),archive=limits('archive-capacity.mjs')
 const base={starts:8,slots:2},evm={...base,unitsPerMinute:100,critical:40,review:20}
 const info={starts:10,slots:2,unitsPerMinute:1200,critical:688,review:130}
 const dedicated={slots:1,starts:2,unitsPerMinute:1200}
 check(same(normal,{PUBLICNODE:base,KINETIQ:base,DRPC:base,KINETIQ_TEST:base,
  HYPER_INFO:info,HYPER_INFO_TEST:info,HYPER_EVM:evm,HYPER_EVM_TEST:evm})&&
  same(archive,{HYPER_INFO:dedicated,HYPER_INFO_TEST:dedicated}),'RESERVE')
 const nodes=[]
 function add(name,module,serviceBindings={},object,bindings={}){
  nodes.push({name,module,serviceBindings,bindings,
   ...(object?{durableObjects:{[object[0]]:{className:object[1],useSQLite:true}}}:{})})
 }
 add('common','infrastructure/capacity.mjs',{},['READ_BUDGET','ReadBudget'],{READ_LIMITS:normal})
 add('dedicated','infrastructure/archive-capacity.mjs',{},['READ_BUDGET','ReadBudget'],{READ_LIMITS:archive})
 add('gateway','infrastructure/history-archive.mjs',{ARCHIVE_UPSTREAM:'closed'})
 const routes={}
 for(const [i,item] of reader.readers.entries()){
  const id=i+1,n=pad(id),{chain,role}=profile(i)
  const entrypoint=i>=6?'Observation2312A':'Review2312A'
  check(item.id===id&&item.binding==='READER_'+n&&item.file===n+'.mjs'&&item.entrypoint===entrypoint&&
   item.chain===chain&&item.role===role&&item.network===(chain===99801?'testnet':'mainnet')&&
   item.method===(i>=6?'observe':'inspect')&&item.lane===(i>=6?role:i===1?'executor':[0,3].includes(i)?'public':'coordinator'),'READER')
  const name='reader'+n
  add(name,'readers/'+item.file,{RPC_CAPACITY:'common'})
  routes[item.binding]={name,entrypoint}
 }
 check(same(reader.router,{file:'router.mjs',entrypoint:'ReaderSet2312A',bindings:Object.keys(routes)}),'ROUTER')
 add('readset','readers/router.mjs',routes)
 add('risk','infrastructure/risk.mjs',{READER_SET:{name:'readset',entrypoint:'ReaderSet2312A'}},
  ['RISK_WINDOWS','RiskWindows'])
 add('publicread','infrastructure/history-reader.mjs',{RPC_CAPACITY:'common',ARCHIVE_EGRESS:'gateway',
  ARCHIVE_CAPACITY:'dedicated',LEGACY_READ:'closed',RISK_SUMMARY:{name:'risk',entrypoint:'RiskSummary2312A'}},
  ['PUBLIC_WINDOWS','PublicWindows'])
 add('site','site/index.mjs',{PUBLIC_READ:'publicread'})
 return nodes
}
function plan(files,pin){
 const data=k=>json(files.get(k))
 const reader=data('readers/manifest.json'),cap=data('infrastructure/capacity.json'),rel=data('release.json')
 check(rel.phase==='2.3.12A'&&/^[a-f0-9]{40}$/.test(rel.commit)&&
  rel.branch==='feature/prommx-2.3.12a-shared-infrastructure-reliability'&&rel.automaticDeployment===false&&
  rel.operationalApproval===false&&rel.privateInputsIncluded===false&&rel.signedOrCertified===0&&
  rel.publicRoutesAddedToFinancialServices===0,'RELEASE')
 const nodes=bindings(reader,cap)
 for(const name of ['router.mjs','archive02.json',...reader.readers.map(x=>x.file)]){
  check(reader.sha256[name]===sha(files.get('readers/'+name)),'READER_PIN')
 }
 check(same(rel.archive02,reader.archive)&&reader.archive.file==='archive02.json'&&
  reader.archive.sha256===reader.sha256['archive02.json']&&reader.archive.scope==='HISTORICAL_FEE_RECONCILIATION_ONLY','ARCHIVE02')
 const names=nodes.map(x=>x.module).concat('site/candidate.mjs','private/history-provider.mjs')
 const modules=Object.fromEntries(names.map(k=>[k,sha(files.get(k))]))
 const migrations=nodes.filter(x=>x.durableObjects).map(x=>({tag:'local-v1',worker:x.name,
  namespace:x.name+'-'+Object.values(x.durableObjects)[0].className,new_sqlite_classes:[Object.values(x.durableObjects)[0].className]}))
 check(new Set(migrations.map(x=>x.namespace)).size===4,'NAMESPACE')
 return {mode:'LOCAL_DENY_ALL',phase:rel.phase,commit:rel.commit,releaseSumsSha256:pin,host:'127.0.0.1',
  compatibilityDate:date,compatibilityFlags:['nodejs_als'],routes:[],schedules:[],outbound:'DENY',
  enabledFinancialServices:[],certified:0,productionReady:false,privateModules:0,
  history:{status:'BLOCKED',physicalSeparationVerified:false,providerMounted:false,
   requires:['independent quota contract','audited dedicated egress','reviewer-signed ARCHIVE_TRUST',
   'certified provider IP','authenticated private transport','verified receipts']},
  rollback:'Stop the isolated runtime. Carry forward the newest verified SQLite state into the previous binding profile.',
  nodes,migrations,modules}
}
// Snapshot only a quiescent runtime. Include all SQLite sidecars. A failed
// copy is never selected. The source generation is retained unchanged.
function snapshot(root){
 const items=list(root)
 check(items.length>0,'EMPTY_DATABASE')
 return Object.fromEntries(items.map(k=>[k,sha(read(root,k))]))
}
function recover(source,dest,expected){
 check(!fs.existsSync(dest)&&same(snapshot(source),expected),'STATE_DRIFT')
 ancestry(p.dirname(dest))
 const tmp=fs.mkdtempSync(p.join(p.dirname(dest),'partial-'))
 for(const [k,digest] of Object.entries(expected)){
  const file=p.join(tmp,k)
  fs.mkdirSync(p.dirname(file),{mode:0o700,recursive:true})
  write(file,read(source,k,digest))
 }
 check(same(snapshot(tmp),expected)&&same(snapshot(source),expected),'COPY')
 fs.renameSync(tmp,dest)
}
function verifySql(dir){
 const {DatabaseSync}=require('node:sqlite')
 let checked=0,risk=0
 for(const k of list(dir)){
  if(!k.endsWith('.sqlite'))continue
  const data=read(dir,k)
  if(!data.length)continue
  check(data.subarray(0,16).toString()==='SQLite format 3\0','SQL_HEADER')
  const db=new DatabaseSync(p.join(dir,k),{readOnly:true,allowExtension:false})
  try{
   const checkRows=db.prepare('PRAGMA integrity_check').all()
   check(checkRows.length===1&&checkRows[0].integrity_check==='ok','SQL_INTEGRITY')
   const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x=>x.name)
   if(tables.includes('risk')){
    check(tables.includes('backoff'),'SQL_SCHEMA')
    check(db.prepare('SELECT COUNT(*) AS n FROM risk').get().n===0,'INVENTED_OBSERVATION')
    risk++
   }
   checked++
  }finally{db.close()}
 }
 check(checked>=3&&risk===1,'JOURNAL')
 return checked
}
// The first worker is the only ingress target and always refuses requests.
// Internal RPC is reachable only through the loopback Miniflare test client.
const guard="export default {fetch(){return new Response(null,{status:403})}}"
const probe="export default {async fetch(req,env){"+
 "const id=Number(new URL(req.url).pathname.slice(1));"+
 "if(!id)return Response.json({empty:(await env.SUMMARY.current())===null});"+
 "const value=await (id===2?env.SET.reviewCost():env.SET.read(id));"+
 "return Response.json({blocked:!!value.error&&value.executable===false&&value.certified===0&&value.writes===0&&value.maySign===false})}}"
function mount(sdk,files,pin,db,quarantine){
 // Derive the complete binding graph again. Never parse an editable host,
 // arbitrary module source or outbound-service option from an installer.
 const cfg=plan(files,pin)
 const js=(path,contents)=>({type:'ESModule',path,contents})
 const base={compatibilityDate:date,compatibilityFlags:cfg.compatibilityFlags,
  outboundService:()=>new sdk.Response(null,{status:403})}
 const source=k=>files.get(k).toString('utf8')
 const workers=[{...base,name:'closed',modules:[js('closed.mjs',guard)]}]
 for(const node of cfg.nodes){
  const {name,module,bindings,durableObjects,serviceBindings}=node
  const modules=[js(name==='site'?'index.mjs':name+'.mjs',source(module))]
  if(name==='site')modules.push(js('candidate.mjs',source('site/candidate.mjs')))
  const edges={...serviceBindings}
  if(name==='publicread'&&quarantine){delete edges.ARCHIVE_EGRESS;delete edges.ARCHIVE_CAPACITY}
  workers.push({...base,name,modules,bindings,serviceBindings:edges,...(durableObjects?{durableObjects}:{})})
 }
 workers.push({...base,name:'verify',modules:[js('verify.mjs',probe)],serviceBindings:{
  SUMMARY:{name:'risk',entrypoint:'RiskSummary2312A'},SET:{name:'readset',entrypoint:'ReaderSet2312A'}}})
 return new sdk.Miniflare({host:cfg.host,port:0,unsafeLocalExplorer:false,logRequests:false,
  log:new sdk.Log(sdk.LogLevel.NONE),durableObjectsPersist:db,workers})
}
async function quota(mf,mode){
 const normal=await mf.getWorker('common'),dedicated=await mf.getWorker('dedicated')
 const ticket=(source,units,rank)=>({op:'start',id:randomUUID(),source,units,rank,weight:1,candle:units===21,deadline:Date.now()+9000})
 const call=async(c,x)=>{
  const r=await c.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(x)})
  check(r.status===200,'METER')
  return r.json()
 }
 const release=async(c,x,limited=false)=>{
  check((await call(c,x)).admit===true,'ADMISSION')
  check((await call(c,{...x,op:'release',limited,wait:limited?180000:0})).closed===true,'RELEASE_ACK')
 }
 const closed=async(c,x)=>{
  const y=await call(c,x)
  check(y.why==='OPEN'&&!y.admit&&y.wait>0,'LOST_STATE')
 }
 // These are local storage checks. No request is ever sent to a provider.
 check((await call(normal,ticket('HYPER_INFO_TEST',520,3))).why==='NO_HEADROOM','CRITICAL')
 check((await call(dedicated,ticket('HYPER_INFO',520,0))).why==='SCOPE','SEPARATION')
 if(mode===0){
  await release(normal,ticket('HYPER_INFO',21,0),true)
  await release(dedicated,ticket('HYPER_INFO',520,3))
  await release(dedicated,ticket('HYPER_INFO_TEST',520,3))
 }
 await closed(normal,ticket('HYPER_INFO_TEST',21,0))
 await closed(dedicated,ticket('HYPER_INFO',520,3))
 // This second circuit is introduced only in the quarantine generation.
 // Its presence after rollback proves that restoring old bindings did not
 // erase newer debits, even across the two HyperEVM networks.
 if(mode===1)await release(normal,ticket('HYPER_EVM_TEST',1,0),true)
 if(mode>0)await closed(normal,ticket('HYPER_EVM',1,0))
}
async function smoke(mf,mode){
 const inspect=await mf.getWorker('verify')
 const view=async id=>{
  const r=await inspect.fetch('https://local.invalid/'+id)
  check(r.status===200,'ROUTER')
  return r.json()
 }
 check((await view(0)).empty,'UNEXPECTED_STRESS')
 const gateway=await mf.getWorker('gateway')
 const denied=await gateway.fetch('https://archive.invalid/testnet',{method:'POST',body:'{}',
  headers:{'X-Archive-Challenge':randomUUID(),'X-Archive-Deadline':String(Date.now()+5000)}})
 check(denied.status===403&&!denied.headers.has('X-Archive-Receipt'),'NO_LEASE')
 if(mode!==2)return
 const site=await mf.getWorker('site')
 for(const network of ['testnet','mainnet']){
  const r=await site.fetch('https://prommx-2312a-preview.julenosinger.workers.dev/api/v5/live?network='+network)
  check([429,503].includes(r.status)&&!(await r.json()).tape,'PUBLIC_FAIL_CLOSED')
 }
 const rows=await Promise.all(Array.from({length:14},(_,i)=>view(i+1)))
 check(rows.every(x=>x.blocked===true),'READER_AUTHORITY')
}
async function install(lab,root,output,pin){
 check([lab,root,output].every(x=>p.isAbsolute(x)&&p.resolve(x)===x),'DIR')
 ancestry(lab);ancestry(root);ancestry(p.dirname(output))
 check(!fs.existsSync(output)&&!output.startsWith(root+p.sep)&&!lab.startsWith(root+p.sep),'DESTINATION')
 const files=verified(root,pin),cfg=plan(files,pin)
 const tmp=fs.mkdtempSync(p.join(lab,'isolated-'))
 configure(lab,tmp,true)
 const sdk=require('miniflare')
 const checks=[]
 let previous,seal
 for(let mode=0;mode<3;mode++){
  const dir=p.join(tmp,'generation-'+mode)
  if(mode===0)mkdir(dir)
  else recover(previous,dir,seal)
  const before=Date.now(),mf=mount(sdk,files,pin,dir,mode===1)
  try{
   const locked=await mf.getWorker('closed')
   check((await locked.fetch('https://local.invalid/')).status===403,'INGRESS')
   await quota(mf,mode)
   await smoke(mf,mode)
  }finally{await mf.dispose()}
  const count=verifySql(dir)
  previous=dir;seal=snapshot(dir)
  checks.push({step:['initialize','restore-quarantined','rollback-bindings'][mode],
   ms:Date.now()-before,sqliteIntegrityOk:count,closedSnapshotSha256:sha(JSON.stringify(seal)),
   archiveRollingDebit:1040,infoCircuitRetained:true,evmCircuitRetained:mode>0})
 }
 // Never include SQLite data or runtime binaries in the review output.
 // Publish the local report only after the final consistency gate.
 check(same(verified(root,pin),files),'MODIFIED')
 const ready=fs.mkdtempSync(p.join(p.dirname(output),'state-proof-'))
 write(p.join(ready,'installation.json'),encode(cfg))
 write(p.join(ready,'recovery.json'),encode({phase:cfg.phase,commit:cfg.commit,
  assemblySha256:pin,installationSha256:sha(encode(cfg)),mode:cfg.mode,checks,
  routedRefusals:14,r0Consumers:8,executor02:'REVIEW_ONLY',publications:0,providerRequests:0,
  actualQuotaVerified:false,archiveBlocked:true,privateChecksCompleted:false,operationalApproval:false}))
 const bundle=['installation.json','recovery.json']
 for(const file of ['shipping/isolated.cjs','audit/compat.cjs','audit/seal.cjs']){
  const path=p.join(ready,file)
  fs.mkdirSync(p.dirname(path),{recursive:true,mode:0o700})
  write(path,read(p.resolve(__dirname,'..'),file))
  bundle.push(file)
 }
 write(p.join(ready,'SHA256SUMS'),bundle.sort().map(k=>sha(read(ready,k))+'  '+k+'\n').join(''))
 fs.renameSync(ready,output)
 console.log('ISOLATED_2312A PASS STAGES=3 READERS=14 R0=8 ROLLBACK=1 SQLITE=OK ARCHIVE=BLOCKED NETWORK=0 APPROVED=0')
}
module.exports={verified,bindings,plan,snapshot,recover,verifySql,install}
if(require.main===module)install(...process.argv.slice(2)).catch(e=>{
 const why=/^[A-Z_]{1,36}$/.test(e.message)?e.message:'RUNTIME'
 const line=e.stack?.match(/isolated\.cjs:(\d+)/)?.[1]
 console.error('ISOLATED_2312A STOP '+why+' L='+line)
 process.exitCode=1
})
