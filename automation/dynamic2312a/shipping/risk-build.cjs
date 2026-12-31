'use strict'
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {build}=require('../../../vault/node_modules/esbuild')
// No HTTP, RPC inputs, keys, grants or submission adapter. A trusted private
// service invokes observe twice per UTC minute at :50 and :02. Time is owned
// by the object, including after reader I/O. The only writes are its journal.
function runtime(WorkerEntrypoint,DurableObject,measure){
 const scope={scope:'UNSIGNED',network:'testnet',chain:99801,writes:0,maySign:false,
  executable:false,certified:0,deploymentAllowed:false}
 const minute=60000,roles=['witness','reporter','verifier','reconciler']
 const ok=x=>{if(!x)throw Error('EVIDENCE')}
 const denied=error=>({...scope,status:'BLOCKED',error})
 const stringify=x=>JSON.stringify(x,(_,n)=>typeof n==='bigint'?String(n):n)
 const integer=v=>{
  ok(typeof v==='bigint'||(typeof v==='string'&&/^(?:0|-?[1-9]\d{0,40})$/.test(v)))
  return BigInt(v)
 }
 const slot=now=>{
  const offset=now%minute,base=now-offset
  if(offset>=45000&&offset<56000)return ['index',base+minute,base+minute]
  if(offset<10000)return ['pages',base,base+15000]
 }
 function decode(rows,phase,end,now){
  ok(Array.isArray(rows)&&rows.length===4)
  const set=roles.map(role=>{
   const v=rows.find(r=>r.role===role)
   ok(v&&v.end===end&&!('error' in v))
   if(phase==='pages'){
    ok(Number.isSafeInteger(v.received)&&v.received>=end&&v.received<=now&&
      Array.isArray(v.raw)&&v.raw.length<=64)
    const raw=v.raw.map(({t,T,s,i,o,h,l,c,v,n})=>{
     ok(Number.isSafeInteger(t)&&t>=end-6*minute&&t<end&&t%minute===0&&T===t+minute-1&&
      i==='1m'&&s==='HYPE'&&Number.isSafeInteger(n)&&n>0&&
      [o,h,l,c,v].every(x=>typeof x==='string'&&x.length<=44))
     return {t,T,s,i,o,h,l,c,v,n}
    }).sort((a,b)=>a.t-b.t)
    return {role,end,raw,received:v.received}
   }
   const {account,source,time,hash,basis,empty}=v
   const [height,lots,lo,hi]=[v.height,v.lots,v.lo,v.hi].map(integer)
   ok(typeof account==='string'&&/^0x[a-f\d]{40}$/i.test(account)&&BigInt(account)!==0n&&
     typeof hash==='string'&&/^0x[a-f\d]{64}$/i.test(hash)&&BigInt(hash)>0n&&
     typeof basis==='boolean'&&typeof empty==='boolean'&&
     height>0n&&height<1n<<64n&&lots>=-(1n<<63n)&&lots<1n<<63n&&lo>0n&&hi>=lo&&
     lo%1000000000000n===0n&&hi%1000000000000n===0n&&
     [source,time].every(t=>Number.isSafeInteger(t)&&t>=end-15000&&t<=now&&t<end))
   return {role,end,account,source,time,hash:hash.toLowerCase(),height,lots,lo,hi,basis,empty}
  })
  if(phase==='index'){
   const [w,,,r]=set
   ok(set.every(v=>v.account===w.account&&v.lots===w.lots)&&
    r.source>Math.floor(w.time/1000)*1000&&r.height>w.height)
  }
  return set
 }
 class RiskWindows extends DurableObject{
  constructor(ctx,env){
   super(ctx,env)
   ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS risk(end_ms INTEGER NOT NULL, phase TEXT NOT NULL, tries INTEGER NOT NULL, next_ms INTEGER NOT NULL, data TEXT, result TEXT, PRIMARY KEY(end_ms,phase))')
   ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS backoff(id INTEGER PRIMARY KEY, until_ms INTEGER NOT NULL)')
  }
  // The public market can retrieve a summary, never trigger a measurement.
  current(...args){
   if(args.length)return null
   const end=Math.floor(Date.now()/minute)*minute
   const row=this.ctx.storage.sql.exec("SELECT result FROM risk WHERE end_ms=? AND phase='pages'",end).toArray()[0]
   if(!row?.result)return null
   const r=JSON.parse(row.result),s=r?.stress
   if(!Object.keys(scope).every(k=>r[k]===scope[k])||r.status!=='MEASURED'||r.end!==end||
      s?.kind!=='OBSERVED_STRESS'||s.end!==end||s.candleCredit!==0||s.executable!==false||s.certified!==0)return null
   return {...scope,end,actual:s.actual,missing:s.missing,stressBps:s.floor,
    basisVeto:s.basisVeto,incompleteBook:s.incompleteBook}
  }
  async observe(...args){
   if(args.length)return denied('ARGUMENTS')
   const start=Date.now(),key=slot(start)
   if(!key)return denied('UTC_WINDOW')
   const [phase,end,limit]=key,db=this.ctx.storage
   const sql=(q,...params)=>db.sql.exec(q,...params)
   const current=()=>sql('SELECT * FROM risk WHERE end_ms=? AND phase=?',end,phase).toArray()[0]
   // Claim before I/O. A crash, concurrent RPC or malformed observation
   // cannot replace this interval. Only a failed transport gets one retry.
   const reservation=db.transactionSync(()=>{
    sql('DELETE FROM risk WHERE end_ms<?',end-6*minute)
    if(sql('SELECT 1 FROM risk WHERE end_ms>? LIMIT 1',end).toArray().length)return denied('CLOCK_REPLAY')
    const row=current()
    if(row?.result){
     const cached=JSON.parse(row.result)
     ok(Object.keys(scope).every(k=>cached[k]===scope[k]))
     return cached
    }
    if(sql('SELECT 1 FROM backoff WHERE until_ms>?',start).toArray().length)return denied('COOLDOWN')
    if(row){
     if(row.tries!==1||row.next_ms>start||row.data!==null)return denied('RETRY_GUARD')
     sql('UPDATE risk SET tries=2,next_ms=? WHERE end_ms=? AND phase=?',limit,end,phase)
    }else sql('INSERT INTO risk(end_ms,phase,tries,next_ms) VALUES(?,?,1,?)',end,phase,limit)
    return null
   })
   if(reservation)return reservation
   let reply
   try{
    reply=phase==='index'?await this.env.READER_SET.index():await this.env.READER_SET.pages()
   }catch{
    sql('UPDATE risk SET next_ms=? WHERE end_ms=? AND phase=? AND tries=1',Date.now()+1500,end,phase)
    return denied('READER_UNAVAILABLE')
   }
   const now=Date.now()
   if(reply&&typeof reply.error==='string'){
    // Source throttling outlives the individual index/page claim.
    const throttled=['RPC_THROTTLED','BUSY','RELEASE'].includes(reply.error)
    const ms=Number.isSafeInteger(reply.retryMs)&&reply.retryMs>0?reply.retryMs:throttled?minute:0
    if(ms)sql('INSERT INTO backoff VALUES(1,?) ON CONFLICT(id) DO UPDATE SET until_ms=max(until_ms,excluded.until_ms)',Math.min(Number.MAX_SAFE_INTEGER,now+ms))
    return denied(throttled?'COOLDOWN':'READER_UNAVAILABLE')
   }
   if(now<start||now>=limit)return denied('UTC_EXPIRED')
   let data,result
   try{
    ok(reply&&!('error' in reply)&&Object.keys(scope).every(k=>reply[k]===scope[k]))
    data=decode(phase==='index'?reply.series:reply.pages,phase,end,now)
    if(phase==='index'){
     result={...scope,status:'INDEXED',end,empty:data.some(x=>x.empty),basis:data.some(x=>x.basis)}
    }else{
     const rows=sql("SELECT end_ms,data FROM risk WHERE end_ms>=? AND end_ms<=? AND phase='index' AND data IS NOT NULL ORDER BY end_ms",end-5*minute,end).toArray()
     if(rows.length<6)result={...scope,status:'WARMING',end,windows:rows.length}
     else{
      const series=rows.map(r=>decode(JSON.parse(r.data),'index',r.end_ms,r.end_ms-1))
      const stress=measure(series,data,now)
      const vetoes=['UNSIGNED']
      if(stress.basisVeto)vetoes.push('BASIS')
      if(stress.incompleteBook)vetoes.push('EMPTY_SIDE')
      if(stress.missing)vetoes.push('SPARSE_TRADES')
      result={...scope,status:'MEASURED',end,stress,vetoes}
     }
    }
   }catch{
    result=denied('INVALID_EVIDENCE')
    data=null
   }
   sql('UPDATE risk SET data=?,result=? WHERE end_ms=? AND phase=?',
    data?stringify(data):null,stringify(result),end,phase)
   return result
  }
 }
 class RiskSummary2312A extends WorkerEntrypoint{
  async current(...args){
   if(args.length)return null
   try{return await this.env.RISK_WINDOWS.getByName('testnet-99801-HYPE-2312A').current()}
   catch{return null}
  }
 }
 class Risk2312A extends WorkerEntrypoint{
  async observe(...args){
   if(args.length)return denied('ARGUMENTS')
   try{return await this.env.RISK_WINDOWS.getByName('testnet-99801-HYPE-2312A').observe()}
   catch{return denied('JOURNAL_UNAVAILABLE')}
  }
 }
 // The trigger is not provisioned by this package. No event replay,
 // missed-minute catch-up, artificial clock or HTTP observation route.
 async function scheduled(event,env){
  const base=event.scheduledTime,now=Date.now()
  if(event.cron!=='* * * * *'||!Number.isSafeInteger(base)||base%minute||now<base||now>=base+minute)return
  const journal=env.RISK_WINDOWS.getByName('testnet-99801-HYPE-2312A')
  for(const [target,limit] of [[2000,9000],[50000,55000]]){
   const wait=base+target-Date.now()
   if(wait>0)await new Promise(done=>setTimeout(done,wait))
   if(Date.now()>=base+target&&Date.now()<base+limit)await journal.observe()
  }
 }
 return {Risk2312A,RiskWindows,RiskSummary2312A,scheduled}
}
async function compile(){
 // Bundle the original measurement and its original numerical dependencies.
 // Exclude unrelated RPC decoders, ethers and the private capture machinery.
 const entry="import {WorkerEntrypoint,DurableObject} from 'cloudflare:workers'\n"+
  "import {measure} from '../sparse-risk.cjs'\n"+
  "const {Risk2312A,RiskWindows,RiskSummary2312A,scheduled}=("+runtime.toString()+")(WorkerEntrypoint,DurableObject,measure)\n"+
  "export {Risk2312A,RiskWindows,RiskSummary2312A}\nexport default {scheduled}"
 const section=(src,start,stop)=>{
  const i=src.indexOf(start),j=src.indexOf(stop)
  a.ok(i>=0&&j>i&&i===src.lastIndexOf(start)&&j===src.lastIndexOf(stop))
  return src.slice(i,j)
 }
 const r=await build({stdin:{contents:entry,resolveDir:__dirname,sourcefile:'risk-entry.mjs'},
  bundle:true,format:'esm',target:'es2022',platform:'browser',external:['cloudflare:workers'],
  write:false,metafile:true,plugins:[{name:'risk-math',setup(b){
   b.onLoad({filter:/[\\/]index-risk\.cjs$/},({path:file})=>{
    a.equal(file,require.resolve('../index-risk.cjs'))
    const s=fs.readFileSync(file,'utf8')
    return {contents:["const "+section(s,'min=(a,b)','const addr='),
     section(s,'const roles=','function decode('),section(s,'const gap=','function observe('),
     section(s,'function summarize(','module.exports='),'module.exports={summarize}'].join('\n'),loader:'js'}
   })
   b.onLoad({filter:/[\\/]role-oracle\.cjs$/},({path:file})=>{
    a.equal(file,require.resolve('../../lab/role-oracle.cjs'))
    return {contents:section(fs.readFileSync(file,'utf8'),'const assert=','function minutes(')+
      'module.exports={decimal}',loader:'js'}
   })
  }}]})
 a.equal(Object.keys(r.metafile.inputs).length,4)
 return r.outputFiles[0].contents
}
async function write(out){
 const data=await compile()
 a.deepEqual(data,await compile())
 fs.writeFileSync(path.join(fs.realpathSync(out),'risk.mjs'),data,{flag:'wx'})
}
module.exports={compile,runtime}
if(require.main===module)write(process.argv[2]).catch(e=>{console.error(e.message);process.exitCode=1})
