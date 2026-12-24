'use strict'
const assert=require('node:assert/strict'),{Miniflare}=require('miniflare')
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(process.argv[2])
const {bundle}=require('../activation21/build234.cjs')
;(async()=>{
 await bundle(root)
 const plan=require('../activation21/build.cjs').plan('mainnet')
 const seen=[]
 const workers=plan.map(p=>({name:p.name,modules:true,modulesRoot:root,scriptPath:path.join(root,p.name+'.mjs'),
  compatibilityDate:'2026-07-30',bindings:p.flags,d1Databases:{DB:p.db},
  serviceBindings:Object.fromEntries(p.bindings.map(b=>[b.name,b.service])),
  durableObjects:p.monitor?{CYCLES:{className:'ActivationCycle',useSQLite:true}}:undefined,
  outboundService:async r=>{
   seen.push([p.chain,r.url,await r.text()])
   return new Response(null,{status:429})
  }}))
 workers.push({name:'read-client',modules:true,compatibilityDate:'2026-07-30',
  script:"export default {async fetch(req,env){const s=env[new URL(req.url).pathname.slice(1)];return Response.json(await (new URL(req.url).search==='?read'?s.sample():s.sample({to:'0x',data:'0x'})))}}",
  serviceBindings:Object.fromEntries(plan.filter(p=>!p.monitor&&p.role!=='oracle').map(p=>[p.role,{name:p.name,entrypoint:'V5Read'}]))})
 const mf=new Miniflare({workers})
 try{
  for(const m of plan.filter(r=>r.monitor)){
   const db=await mf.getD1Database('DB',m.name)
   for(const file of ['activation21/storage.sql','controlled/oracle20.sql']){
    for(const sql of fs.readFileSync(path.join(__dirname,'..',file),'utf8').split(';'))if(sql.trim())await db.prepare(sql).run()
   }
   await db.prepare('INSERT INTO release21(singleton,chain) VALUES(1,?)').bind(m.chain).run()
   const w=await mf.getWorker(m.name)
   await w.scheduled()
   await w.scheduled()
   const status=await w.status()
   assert.equal(status.chain,m.chain)
   assert.equal(status.observed.maySign,false)
   assert.equal(status.observed.writes,0)
   assert(status.observed.rpcError||status.observed.error)
   assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM activation_samples').first()).n,1)
   // A second request cannot borrow another invocation's network work.
   // A throttled first request must release the lease for the next sample.
   const client=await mf.getWorker('read-client')
   const read=async()=>await (await client.fetch('https://internal/witness?read')).json()
   const pair=await Promise.all([read(),read()])
   assert.equal(pair.filter(r=>r.error==='SAMPLE_BUSY').length,1)
   const first=pair.find(r=>r.error!=='SAMPLE_BUSY'),next=await read()
   for(const v of [first,next]){
    assert(v.observedAt>=v.started)
    assert.equal(v.authorizedOnChain,false)
    assert.equal(v.identity,'NOT_CONFIGURED')
    assert.equal(v.writes,0)
    assert.equal(v.maySign,false)
    assert.equal(v.chain,99901)
   }
   assert(next.started>=first.observedAt)
   await db.prepare('UPDATE release21 SET emergency_stop=1').run()
   for(const p of plan.filter(r=>r.key===m.key)){
    const service=await mf.getWorker(p.name)
    assert.equal((await service.fetch('https://internal/sign',{method:'POST',body:'{}'})).status,404)
    if(!p.monitor&&p.role!=='oracle'){
     assert.equal((await service.inspect({to:'0x',data:'0x'})).state,'DENIED_TASK')
     assert.equal((await service.inspect()).state,'EMERGENCY_STOP')
     const v5=await mf.getWorker('read-client')
     const rejected=await (await v5.fetch('https://internal/'+p.role)).json()
     assert.equal(rejected.error,'DENIED')
     assert.equal(rejected.maySign,false)
     assert.equal(rejected.planHash,require('../v5/mainnet-history234.json').planHash)
    }
   }
  }
  assert(seen.length>0)
  for(const [chain,url,data] of seen){
   assert.equal(url.includes('testnet'),chain===99801)
   assert(!/eth_send|eth_sign|PRIVATE_KEY/.test(data))
  }
  console.log('PASS six private services, isolated bindings, idempotent alarms, 429, stop and no broadcast')
 }finally{await mf.dispose()}
})().catch(e=>{console.error(e);process.exitCode=1})
