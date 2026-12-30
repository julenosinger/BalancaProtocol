'use strict'
// Public CI, infrastructure only. This program never loads the handoff or a consumer.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawnSync}=require('node:child_process')
const {configure}=require('./compat.cjs')
const {check}=require('./seal.cjs')
const dates=['2026-02-01','2026-07-30','2026-12-20','2026-12-26']
const code=`import {DurableObject} from 'cloudflare:workers'
export class Probe extends DurableObject {
  fetch(){
    const db=this.ctx.storage.sql
    db.exec('CREATE TABLE IF NOT EXISTS probe (id INTEGER PRIMARY KEY)')
    db.exec('INSERT INTO probe DEFAULT VALUES')
    return Response.json(db.exec('SELECT COUNT(*) AS n FROM probe').one().n)
  }
}
export default {fetch(req,env){return env.COUNTER.get(env.COUNTER.idFromName('one')).fetch(req)}}`
async function child(root,dir,expected){
  const until=configure(root,dir,true)
  const version=spawnSync(process.env.MINIFLARE_WORKERD_PATH,['--version'],{encoding:'utf8',timeout:15000})
  console.log('BIN_VERIFIED',version.stdout.trim().split(/\r?\n/).join(' '))
  const {Miniflare,Response}=require('miniflare')
  check(dates.every(d=>d<=until),'DATE')
  const mf=new Miniflare({host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
    durableObjectsPersist:path.join(root,'state'),workers:dates.map((compatibilityDate,i)=>({
      compatibilityDate,name:'check-'+i,modules:[{type:'ESModule',path:'check-'+i+'.mjs',contents:code}],
      outboundService:()=>new Response(null,{status:403}),
      durableObjects:{COUNTER:{className:'Probe',useSQLite:true}}
    }))})
  try{
    await Promise.all(dates.map(async(_,i)=>{
      const w=await mf.getWorker('check-'+i)
      const res=await w.fetch('https://offline.invalid/')
      check(res.ok&&await res.json()===expected,'SQLITE')
    }))
    console.log('RUNTIME_ONLY',until,dates.length,expected,'CONSUMERS',0)
  }finally{await mf.dispose()}
}
function parent(){
  const root=fs.realpathSync.native(process.argv[2])
  check(!fs.existsSync(path.join(root,'state')),'FRESH')
  for(const expected of [1,2]){
    const dir=fs.mkdtempSync(path.join(root,'probe-'))
    const r=spawnSync(process.execPath,[__filename,root,dir,String(expected)],{
      cwd:dir,stdio:'inherit',windowsHide:true,timeout:90000})
    check(!r.error&&r.status===0,'FAILED')
    const files=fs.readdirSync(path.join(root,'state'),{recursive:true})
    check(files.some(n=>n.endsWith('.sqlite')&&fs.readFileSync(path.join(root,'state',n))
      .subarray(0,16).toString('hex')==='53514c69746520666f726d6174203300'),'SQLITE_FORMAT')
  }
}
if(process.argv.length===5)child(process.argv[2],process.argv[3],Number(process.argv[4])).catch(e=>{console.error(e);process.exitCode=1})
else parent()
