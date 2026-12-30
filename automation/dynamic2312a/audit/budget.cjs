'use strict'
// Run ONLY with the pinned local controller. No live provider or application calls.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os')
const {spawnSync}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const {setTimeout:wait}=require('node:timers/promises')
const {read,check,manifest,sha}=require('./seal.cjs')
const {limits}=require('./meter.cjs')
function offline(){
  check(process.versions.node.startsWith('24.')&&!process.env.NODE_OPTIONS&&!process.env.NODE_PATH,'NODE')
  check(!Object.values(os.networkInterfaces()).flat().some(n=>n&&!n.internal),'ISOLATION')
}
function platform(root){
  const m=manifest(read(root,'expected-modules.json'))
  const capacity=read(root,'lab/prepared/capacity.mjs',m.preparedSha256['capacity.mjs'])
  check(sha(capacity)!==m.controller.installedSha256,'OLD_CONTROLLER')
  const req=require('node:module').createRequire(path.resolve(root,'package.json'))
  for(const k of ['miniflare','workerd']){
    const pkg=JSON.parse(read(root,'node_modules/'+k+'/package.json'))
    check(pkg.name===k&&pkg.version===m.runtime[k],'DEPENDENCY')
  }
  const release=require('./compat.cjs').configure(root,process.cwd(),process.env.PROMMX_COMPAT_LAB==='december')
  const sdk=req('miniflare')
  const runtime=req('workerd')
  check(typeof runtime.compatibilityDate==='string','WORKERD')
  return {sdk,capacity,latest:release||runtime.compatibilityDate}
}
function opts(sdk,dir,capacity,consumers=[]){
  const deny=()=>new sdk.Response(null,{status:403})
  return {host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
    handleRuntimeStdio(out,err){out.resume();err.resume()},
    durableObjectsPersist:path.join(dir,'sqlite'),d1Persist:path.join(dir,'d1'),
    workers:[{name:'read-budget',modules:[{type:'ESModule',path:'capacity.mjs',contents:capacity}],
      compatibilityDate:'2026-07-01',outboundService:deny,bindings:{READ_LIMITS:limits},
      durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}},...consumers]}
}
async function call(worker,body,signal){
  const r=await worker.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(body),signal})
  check(r.ok,'BUDGET_HTTP')
  return r.json()
}
function client(worker){
  const gate=x=>call(worker,x)
  async function take(source,units,rank=0,weight=1,candle=false){
    const id=randomUUID()
    const r=await gate({op:'start',source,id,units,rank,weight,candle})
    return {r,id,async close(opts={}){
      check(r.admit===true&&(await gate({op:'release',source,id,...opts})).closed===true,'CLOSE')
    }}
  }
  return take
}
function candleCheck(root,sdk){
  const m=manifest(read(root,'expected-modules.json'))
  const library=read(root,'lab/prepared/library.mjs',m.preparedSha256['library.mjs'])
  const code=`import {recovery} from "./library.mjs"
    export default {fetch(){
      const end=600000, query={interval:'1m',coin:'HYPE',startTime:end-360000,endTime:end-1}
      const rows=Array.from({length:6},(_,i)=>({t:end-(6-i)*60000,T:end-(5-i)*60000-1,c:'1',s:'HYPE',i:'1m'}))
      let clock=end
      const read=recovery(()=>clock)
      const fails=(source,data,reason)=>{
        try{read(source,query,data)}catch(e){if(e.message===reason)return}
        throw Error()
      }
      fails('A',rows.slice(0,5),'INCOMPLETE_CANDLES')
      fails('B',rows.slice(5),'INCOMPLETE_CANDLES')
      const restored=read('A',query,rows.slice(5))
      if(!restored.recovered||restored.out.length!==6||restored.attempt!==2)throw Error()
      fails('C',[...rows,{...rows[5],c:'2'}],'CONFLICTING_CANDLES')
      clock+=60000
      fails('A',rows,'CANDLE_ROLLOVER')
      return new Response('VERIFIED')
    }}`
  return {name:'candle-check',compatibilityDate:'2026-07-01',modules:[
    {type:'ESModule',path:'test.mjs',contents:code},{type:'ESModule',path:'library.mjs',contents:library}
  ],outboundService:()=>new sdk.Response(null,{status:403})}
}
async function phase(root,dir,mode){
  offline()
  const {sdk,capacity}=platform(root)
  const mf=new sdk.Miniflare(opts(sdk,dir,capacity,[candleCheck(root,sdk)]))
  try{
    const worker=await mf.getWorker('read-budget'),take=client(worker)
    if(mode==='write'){
      const candles=await mf.getWorker('candle-check')
      check(await (await candles.fetch('https://offline.invalid/')).text()==='VERIFIED','CANDLES')
      await (await take('HYPER_INFO',520,3)).close()
      await (await take('DRPC')).close({limited:true,wait:53000})
      const lease=await take('PUBLICNODE')
      check(lease.r.admit===true,'LEASE')
      fs.writeFileSync(path.join(dir,'lease'),lease.id,{flag:'wx',mode:0o600})
      return
    }
    check(mode==='read','MODE')
    const opened=(await take('DRPC')).r
    check(opened.why==='OPEN'&&opened.wait>0&&opened.wait<=53000,'RETRY')
    check((await take('HYPER_INFO_TEST',520,3)).r.why==='RESERVED','LEDGER')
    await (await take('HYPER_INFO',21,0,1,true)).close()
    const id=read(dir,'lease').toString()
    check((await call(worker,{op:'start',source:'PUBLICNODE',id,rank:0,weight:1})).why==='DUPLICATE','LOST_LEASE')
    await (await take('KINETIQ')).close()
    await (await take('HYPER_INFO',2,0)).close({limited:true,wait:53000})
    check((await take('HYPER_INFO',2,0)).r.why==='OPEN','BREAKER')
    await (await take('HYPER_INFO_TEST',2,0)).close()
    const fill=async (n,rank)=>{
      let test=false
      while(n){
        const k=Math.min(rank?7:8,n)
        const item=await take(test?'HYPER_EVM_TEST':'HYPER_EVM',k,rank,k)
        await item.close()
        n-=k;test=!test
        await wait(1075)
      }
    }
    await fill(40,3)
    check((await take('HYPER_EVM_TEST',1,3)).r.why==='RESERVED','EVM_NORMAL')
    await fill(20,1)
    check((await take('HYPER_EVM_TEST',1,1)).r.why==='RESERVED','EVM_REVIEW')
    await fill(40,0)
    check((await take('HYPER_EVM_TEST',1)).r.why==='OPEN','EVM_TOTAL')
    check((await take('HYPER_EVM',2,0,1)).r.why==='CONFIG','EVM_WEIGHT')
    check((await call(worker,{op:'release',source:'PUBLICNODE',id})).closed===false,'LEASE_EXPIRY')
    await (await take('PUBLICNODE')).close()
    check((await take('DRPC')).r.why==='OPEN','EARLY_RETRY')
    await (await take('HYPER_INFO_TEST',21,0,1,true)).close()
  }finally{await mf.dispose()}
}
function temporary(root){
  const rootTemp=path.resolve(root,'lab')
  return fs.mkdtempSync(path.join(rootTemp,'run-'))
}
function isolatedEnv(dir){
  const env={TEMP:dir,TMP:dir,TMPDIR:dir,HOME:dir,LOCALAPPDATA:dir,APPDATA:dir,USERPROFILE:dir,
    PATH:path.dirname(process.execPath),NO_PROXY:'localhost,127.0.0.1,::1'}
  for(const k of ['SystemRoot','WINDIR','COMSPEC','PATHEXT','SystemDrive'])
    if(process.env[k])env[k]=process.env[k]
  if(process.env.PROMMX_COMPAT_LAB==='december')env.PROMMX_COMPAT_LAB='december'
  return env
}
function restart(root){
  offline()
  const dir=temporary(root)
  try{
    for(const mode of ['write','read']){
      const r=spawnSync(process.execPath,[__filename,root,dir,mode],{env:isolatedEnv(dir),cwd:dir,
        stdio:['ignore','pipe','pipe'],timeout:90000,windowsHide:true})
      check(!r.error&&r.status===0&&r.stdout.toString().trim()==='CLOSED_'+mode,'RESTART_'+mode.toUpperCase())
      const db=path.join(dir,'sqlite')
      check(fs.readdirSync(db,{recursive:true}).some(f=>f.endsWith('.sqlite')&&
        fs.readFileSync(path.join(db,f)).subarray(0,16).toString('hex')==='53514c69746520666f726d6174203300'),'SQLITE')
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
if(require.main===module){
  const [root,dir,mode]=process.argv.slice(2)
  phase(root,dir,mode).then(()=>console.log('CLOSED_'+mode)).catch(()=>{process.exitCode=1})
}
module.exports={offline,platform,opts,call,client,restart,temporary,isolatedEnv}
