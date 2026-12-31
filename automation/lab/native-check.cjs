'use strict'
// Exercise the new delivery guard in a real workerd process against the public
// pre-reservation controller only. The private controller is never uploaded.
// A rank-3 refusal here is intentional; do not use this file to test quota policy.
const fs=require('node:fs'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const {spawnSync}=require('node:child_process')
const a=require('node:assert/strict')
const {configure}=require('../dynamic2312a/audit/compat.cjs')
const {sha,ancestry}=require('../dynamic2312a/audit/seal.cjs')
const {opts,call}=require('../dynamic2312a/audit/budget.cjs')
const {meter}=require('../dynamic2312a/audit/meter.cjs')
const {transport}=require('./reservation.cjs')
const req=(rank=0)=>({op:'start',id:randomUUID(),rank,source:'HYPER_INFO',weight:1,units:2,candle:false})
async function child(root,dir,mode){
 const version=configure(root,process.cwd(),true)
 a.equal(version,'2026-12-27')
 const sdk=require('miniflare')
 const source=fs.readFileSync(path.join(__dirname,'../infra2312a/capacity.mjs'))
 a.equal(sha(source),'48484a10f0307fd30d9705e5afe1357e9680b9a245177425db060188b74e0093')
 const mf=new sdk.Miniflare(opts(sdk,dir,source))
 try{
  const worker=await mf.getWorker('read-budget')
  const send=(x,s)=>call(worker,x,s??AbortSignal.timeout(4000))
  const test=req(2),cancel=new AbortController(),seen=[]
  const lane=transport({call:async(x,signal)=>{
    const reply=await send(x,signal)
    seen.push(x.op)
    if(x.id===test.id&&x.op==='start')cancel.abort()
    return reply
  }})
  const ids=new Set(),alive={ended:()=>false}
  if(mode==='write'){
   const m=meter(0,ids)
   await a.rejects(lane.dispatch(m,test,{...alive,signal:cancel.signal}),/ABANDONED/)
   a.deepEqual(seen,['start','release'])
   a.throws(()=>m.finish(),/INCOMPLETE/)
   a.equal((await send({op:'release',id:test.id,source:test.source})).closed,false)
   a.equal((await lane.dispatch(meter(0,ids),req(3),alive)).why,'SCOPE')
   const p=meter(0,ids),x=req(0)
   a.equal((await lane.dispatch(p,x,alive)).admit,true)
   await p.physical('https://api.hyperliquid.xyz/info',{type:'l2Book',coin:'HYPE'},()=>null)
   const end={op:'release',id:x.id,source:x.source,limited:true,wait:53000}
   a.equal((await lane.dispatch(p,end,alive)).closed,true)
   a.equal(p.finish().closed,1)
   a.deepEqual(lane.finish(),{ABANDONED:1,DENIED:1,HANDOFF:1})
  }else{
   a.equal(mode,'read')
   const r=await lane.dispatch(meter(0,ids),req(),alive)
   a.ok(r.why==='OPEN'&&r.wait>0&&r.wait<=53000)
   a.deepEqual(lane.finish(),{DENIED:1})
   const y={...req(),source:'HYPER_INFO_TEST'}
   a.equal((await send(y)).admit,true)
   a.equal((await send({op:'release',source:y.source,id:y.id,inconclusive:true})).closed,true)
  }
  console.log('PUBLIC_CONTROLLER_TRANSPORT_ONLY',mode,version,'PRIVATE_HANDLERS=0')
 }finally{await mf.dispose()}
}
function parent(){
 const root=fs.realpathSync.native(process.argv[2])
 ancestry(root)
 const dir=fs.mkdtempSync(path.join(root,'transport-'))
 try{
  for(const mode of ['write','read']){
   const cwd=fs.mkdtempSync(path.join(dir,'child-'))
   ancestry(cwd)
   const p=spawnSync(process.execPath,[__filename,root,dir,mode],{cwd,stdio:'inherit',timeout:90000})
   a.equal(p.status,0)
   const db=path.join(dir,'sqlite')
   a.ok(fs.readdirSync(db,{recursive:true}).some(f=>f.endsWith('.sqlite')&&
      fs.readFileSync(path.join(db,f)).subarray(0,16).toString('hex')==='53514c69746520666f726d6174203300'))
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
if(process.argv.length===5)child(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1})
else parent()
