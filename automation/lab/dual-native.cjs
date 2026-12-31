'use strict'
// Capacity test with the observed per-lane request costs. There is no
// foreign account, provider, private module or financial success claim.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {randomUUID,randomInt}=require('node:crypto')
const {setTimeout:sleep}=require('node:timers/promises')
const {start}=require('./integrated-native.cjs')
async function run(){
 const lab=fs.realpathSync(process.argv[2])
 const root=fs.mkdtempSync(path.join(lab,'dual-'))
 fs.cpSync(path.join(lab,'runtime'),path.join(root,'runtime'),{recursive:true})
 const meter=await start(root,fs.mkdtempSync(path.join(root,'worker-')))
 const count=[0,0,0,0],weight=[0,0,0,0]
 const hit=async x=>{
  const r=await meter.capacity.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(x)})
  a.equal(r.status,200)
  return r.json()
 }
 const msg=(units,rank,source,lane)=>({id:randomUUID(),op:'start',source,weight:1,units,rank,candle:units===21,lane})
 const use=async x=>{
  const grant=await hit(x)
  a.equal(grant.admit,true,grant.why)
  await sleep(randomInt(1,20))
  const y=await hit({op:'release',source:x.source,lane:x.lane,id:x.id})
  a.equal(y.closed,true)
  count[x.rank]++;weight[x.rank]+=x.units
 }
 try{
  const where=i=>i%2?'HYPER_INFO_TEST':'HYPER_INFO'
  const big=msg(520,3,where(0))
  a.equal((await hit(big)).why,'NO_HEADROOM')
  // One rolling provider meter. Both networks request another window
  // and the reviews compete with already-deferred reads.
  for(let i=0;i<3;i++)await use(msg(120,3,where(i)))
  const pending=msg(120,3,where(1))
  pending.deadline=Date.now()+125000
  a.equal((await hit(pending)).why,'RESERVED')
  const roles=['witness','reconciler','reporter','verifier']
  const lanes=Array.from({length:8},(_,i)=>[20,2,2,20,21,21].map(u=>msg(u,0,where(i),roles[i>>1])))
  for(let n=0;n<6;n++){
   await sleep(1050)
   const reads=lanes.map(l=>l[n])
   reads.push(msg(20,1,where(n)))
   if(n<5)reads.push(msg(2,1,where(n+1)))
   await Promise.all(reads.map(use))
  }
  const other={op:'cancel',id:pending.id,source:where(0)}
  await hit(other)
  a.equal((await hit(pending)).why,'RESERVED')
  await hit({...other,source:pending.source})
  a.deepEqual(weight,[688,130,0,360])
  a.deepEqual(count,[48,11,0,3])
  console.log('DUAL_BUDGET R0=688 REVIEW=130 BACKGROUND=360 USED=1178 LEASES=62 CLOSED=62 CERTIFIED=0')
 }finally{await meter.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
