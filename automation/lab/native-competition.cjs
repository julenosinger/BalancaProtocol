'use strict'
// Native regression for the public admission shim ONLY. No production
// controller or consumer code. Event time is logical, process restarts real.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {spawnSync}=require('node:child_process')
const {rule,workload}=require('./competition.cjs')
const {configure}=require('../dynamic2312a/audit/compat.cjs')
const code=`import {DurableObject} from 'cloudflare:workers'
const {init,cycle}=(${rule.toString()})()
export class Ledger extends DurableObject{
 async fetch(req){
   const op=await req.json()
   return this.ctx.storage.transactionSync(()=>{
     const db=this.ctx.storage.sql
     db.exec('CREATE TABLE IF NOT EXISTS admission(id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
     const r=db.exec('SELECT data FROM admission WHERE id=1').toArray()
     const s=r.length?JSON.parse(r[0].data):init()
     if(op.inspect)return Response.json(s)
     const result=cycle(s,op)
     db.exec('INSERT OR REPLACE INTO admission VALUES(1,?)',JSON.stringify(s))
     return Response.json(result)
   })
 }
}
export default {fetch(req,env){return env.QUEUE.get(env.QUEUE.idFromName('shared-info')).fetch(req)}}`
async function child(root,dir,which){
 const version=configure(root,dir,true)
 const {Miniflare,Response}=require('miniflare')
 const opts={host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
   durableObjectsPersist:path.join(root,'pulses'),workers:[{compatibilityDate:'2026-12-26',name:'ledger',
     modules:[{type:'ESModule',path:'ledger.mjs',contents:code}],
     outboundService:()=>new Response(null,{status:403}),durableObjects:{QUEUE:{className:'Ledger',useSQLite:true}}}]}
 const mf=new Miniflare(opts)
 try{
   const w=await mf.getWorker('ledger')
   const hit=async op=>{
     const res=await w.fetch('https://offline.invalid/',{method:'POST',body:JSON.stringify(op)})
     a.equal(res.status,200)
     return res.json()
   }
   // Independently reconstruct the full rolling ledger before this process.
   const {init,cycle}=rule(),s=init(),steps=workload()
   const first=which*2,last=first+2
   for(const g of steps.filter(g=>g.wave<first))for(const op of g.items)cycle(s,op)
   const normalized=x=>({...x,rows:x.rows.slice().sort((r,t)=>r.t-t.t||r.rank-t.rank)})
   a.deepEqual(normalized(await hit({inspect:true})),normalized(s))
   let high=0,pairs=0,peak=0
   for(const group of steps.filter(g=>g.wave>=first&&g.wave<last)){
     const {items,expect}=group
     if(items.length>1)pairs++
     const results=await Promise.all(items.map(hit))
     if(expect==='DUPLICATE_PENDING')a.deepEqual(results.map(r=>r.outcome).sort(),['DUPLICATE','PENDING'])
     else for(const x of results)a.equal(x.outcome,expect)
     for(const index of results.map((_,i)=>i).sort((i,j)=>results[i].version-results[j].version)){
       const op=items[index]
       const out=cycle(s,op)
       a.deepEqual(results[index],out)
       if(op.rank===0){high++;a.equal(out.outcome,'CHARGE')}
       const n=out.weights.reduce((x,y)=>x+y,0)
       a.ok(n<=1200)
       peak=Math.max(peak,n)
     }
   }
   const end=await hit({inspect:true})
   a.deepEqual(end,s)
   if(which===3){
     a.deepEqual([s.version,s.submitted,s.served,s.expired,s.cancelled,s.duplicates,s.denied,s.pending.length],[429,6,4,1,1,1,1,0])
   }
   if(which===3){
     const base=end.time+61000
     const send=(dt,kind,params={})=>hit({now:base+dt,critical:260,review:130,kind,...params})
     const ticket=(key,after=0)=>({key,expire:base+100000,after:base+after})
     const first=ticket('main-fills'),second=ticket('test-ledger')
     for(const x of [first,second])a.equal((await send(0,'queue',x)).outcome,'PENDING')
     a.equal((await send(0,'pause',{until:base+10000})).outcome,'BACKOFF')
     a.equal((await send(1,'pause',{until:base+100})).outcome,'BACKOFF')
     a.equal((await send(9999,'take')).outcome,'DEFER')
     const concurrent=await Promise.all([send(10000,'take'),send(10000,'take')])
     a.deepEqual(concurrent.map(r=>r.outcome).sort(),['DEFER','main-fills'])
     a.equal((await send(69999,'take')).outcome,'DEFER')
     a.equal((await send(70000,'take')).outcome,'test-ledger')
     a.equal((await hit({inspect:true})).pending.length,0)
     console.log('NATIVE_BACKOFF EXACT_BOUNDARY FIFO_DUAL_TAKE ONE_DEBIT')
   }
   console.log('PUBLIC_SQLITE',version,which,'EVENTS='+s.version,'R0='+high,'PAIRS='+pairs,
     'MAX='+peak,'DONE='+s.served,'PENDING='+s.pending.length,'CERTIFIED=0')
 }finally{await mf.dispose()}
}
function parent(root){
 const db=path.join(root,'pulses')
 a.ok(!fs.existsSync(db))
 for(let i=0;i<4;i++){
   const dir=fs.mkdtempSync(path.join(root,'instance-'))
   const r=spawnSync(process.execPath,[__filename,root,dir,String(i)],{cwd:dir,stdio:'inherit',timeout:90000})
   a.equal(r.status,0)
   a.ok(fs.readdirSync(db,{recursive:true}).some(n=>n.endsWith('.sqlite')&&
    fs.readFileSync(path.join(db,n)).subarray(0,16).toString('hex')==='53514c69746520666f726d6174203300'))
 }
}
if(process.argv.length===5)child(process.argv[2],process.argv[3],Number(process.argv[4])).catch(e=>{console.error(e);process.exitCode=1})
else parent(fs.realpathSync.native(process.argv[2]))
