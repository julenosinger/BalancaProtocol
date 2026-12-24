'use strict'
// Exercise the exact deployment artifacts and the private binding graph in workerd.
// No production keys or signed authorizations. Verify a cold endpoint cannot sign.
const {Miniflare}=require('miniflare')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {bundle}=require('../activation21/build234.cjs')
const {plan}=require('../activation21/build.cjs')
async function run(root,file){
 await bundle(root,{manual:true})
 const roles=['witness','reconciler','reporter','verifier']
 const service='balanca-automation-mainnet'
 const bindings=Object.fromEntries(roles.map(k=>['V5_'+k.toUpperCase(),{name:'balanca-'+k+'-mainnet',entrypoint:'V5Operational'}]))
 let operations=0
 const origins=[]
 const outboundService=async req=>{
  operations++
  origins.push(new URL(req.url).host)
  return Response.redirect('https://forbidden.invalid/redirect',302)
 }
 const p=require('../v5/runtime234.cjs').plans().mainnet
 const workers=plan('mainnet').filter(x=>x.role!=='oracle').map(x=>({name:x.name,modules:true,modulesRoot:root,
  scriptPath:path.join(root,x.name+'.mjs'),compatibilityDate:'2026-07-30',bindings:x.flags,d1Databases:{DB:x.db},outboundService,
  serviceBindings:x.monitor?bindings:{},durableObjects:x.monitor?{CYCLES:{className:'ActivationCycle',useSQLite:true}}:undefined}))
 const url='https://preview.example'
 const mf=new Miniflare({workers:[{name:'preview',script:fs.readFileSync(file,'utf8'),modules:true,compatibilityDate:'2026-07-30',
  serviceBindings:{V5_MAINNET:{name:service,entrypoint:'V5Coordinator'}},outboundService},...workers]})
 try{
  const db=await mf.getD1Database('DB',service)
  for(const file of ['activation21/storage','v5/pilot-store23','v5/leases232']){
   for(const sql of fs.readFileSync(path.join(__dirname,'..',file+'.sql'),'utf8').split(';'))if(sql.trim())await db.prepare(sql).run()
  }
  await db.prepare('INSERT INTO release21(singleton,chain) VALUES(1,99901)').run()
  for(const w of workers)assert.equal((await (await mf.getWorker(w.name)).fetch(url+'/sign',{method:'POST',body:'{}'})).status,404)
  const get=async n=>await (await mf.dispatchFetch(url+'/api/v5/quorum?network='+n)).json()
  const q=await get('mainnet')
  assert.equal(q.planHash,p.planHash,JSON.stringify(q))
  assert.equal(q.active,false)
  assert.equal(q.ready,false)
  assert(q.members.length===4&&q.members.every(x=>x.connected&&!x.match))
  assert.equal((await get('testnet')).error,'QUORUM_NOT_BOUND')
  const post=async(path,obj,origin=url)=>(await mf.dispatchFetch(url+'/api/v5/'+path,{method:'POST',headers:{
   'Content-Type':'application/json','Origin':origin},body:JSON.stringify(obj)})).json()
  const common={chain:p.chain,planHash:p.planHash,trader:p.roles.treasury,buy:false}
  for(const [path,size] of [['quote','1'],['reconcile','0']]){
   const data={...common,size}
   assert.equal((await post(path,data)).error,'OWNER_AUTHORIZATION_REQUIRED')
   assert.equal((await post(path,{...data,to:p.amm})).error,'INVALID_ATOMIC_REQUEST')
   assert.equal((await post(path,data,'https://untrusted.example')).error,'REQUEST_DENIED')
  }
  const bad=await post('permit?network=mainnet',{chain:p.chain,planHash:p.planHash,action:'permit',data:{signature:'0x'+'01'.repeat(65)}})
  assert.equal(bad.error,'INVALID_REQUEST')
  assert.equal((await db.prepare('SELECT count(*) n FROM v5_grant').first()).n,0)
  await db.prepare('UPDATE release21 SET emergency_stop=1').run()
  assert.equal((await get('mainnet')).error,'EMERGENCY_STOP')
  assert.equal(operations,0)
  await db.prepare('UPDATE release21 SET emergency_stop=0,generation=generation+1').run()
  const redirect=await (await mf.dispatchFetch(url+'/api/v5/quorum/check?network=mainnet')).json()
  assert.equal(redirect.error,'RPC_UNAVAILABLE')
  assert.deepEqual([...new Set(origins)].sort(),['elysium-rpc.publicnode.com','elysium.drpc.org'])
  console.log('PASS workerd: two read-only origins reached, no redirect followed')
  console.log('PASS workerd: preview → private coordinator → four lanes · D1 · missing keys · no grants · stop · zero outbound before explicit ledger read')
 }finally{await mf.dispose()}
}
run(path.resolve(process.argv[2]),process.argv[3]).catch(e=>{console.error(e);process.exitCode=1})
