'use strict'
// Optional local workerd test with Miniflare. No HTTP request may escape the fixture.
const {Miniflare}=require('miniflare')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {pins,vars}=require('../config.cjs')
const dir=path.resolve(process.argv[2])
let external=0
const worker=name=>({name,modules:true,modulesRoot:dir,scriptPath:path.join(dir,name+'.mjs'),compatibilityDate:'2026-07-30',
 bindings:vars,outboundService:async()=>{external++;return new Response(null,{status:403})}})
const mf=new Miniflare({workers:[
 {...worker('coordinator'),durableObjects:{CYCLES:{className:'MarketCycle',useSQLite:true}},
 d1Databases:{DB:'local-only'},serviceBindings:{WITNESS:'witness',RECONCILER:'reconciler'}},
 worker('witness'),worker('reconciler')]})
async function main(){
 const db=await mf.getD1Database('DB','coordinator')
 for(const sql of fs.readFileSync(__dirname+'/../schema.sql','utf8').split(';'))if(sql.trim())await db.prepare(sql).run()
 const app=await mf.getWorker('coordinator')
 for(let i=0;i<2;i++){
  const view=await (await app.fetch('http://local/multichain?refresh=true')).json()
  assert.equal(view.rows.length,6)
  assert(view.rows.every(r=>r.waiting))
  assert.equal(view.writes,0)
  assert.equal(view.maySign,false)
  assert.equal(external,0)
 }
 for(const name of ['witness','reconciler']){
  const w=await mf.getWorker(name)
  assert.equal((await w.fetch('http://local/sign',{method:'POST',body:'{}'})).status,404)
  for(const reply of [await w.identityMatch(),await w.identityMatch('denied')]){
   assert.deepEqual({...reply},{role:name,matched:false,maySign:false})
  }
  for(const reply of [await w.readiness(),await w.readiness('denied')]){
   assert.equal(reply.matched,false);assert.equal(reply.maySign,false)
  }
  assert.equal((await w.inspect({role:name,to:pins.mandate,data:'0x',value:0})).ok,false)
 }
 for(const path of ['/','/automation','/status','/theme.js']){
  const page=await app.fetch('http://local'+path)
  assert.equal(page.status,200,path)
  assert(!/PRIVATE_KEY|undefined|never-output/.test(await page.text()))
 }
 for(const path of ['/admin','/multichain','/status','/sign','/enable','/automation']){
  assert.equal((await app.fetch('http://local'+path,{method:'POST',body:'never-output'})).status,405)
 }
 await db.prepare('UPDATE controls SET emergency_stop=1,generation=generation+1').run()
 await Promise.all([app.scheduled({cron:'*/5 * * * *'}),app.scheduled({cron:'*/5 * * * *'})])
 const body=await (await app.fetch('http://local/status')).json()
 assert(body.emergency);assert.equal(body.cycles.length,1)
 assert.equal(body.cycles[0].reason,'EMERGENCY_STOP')
 assert.equal(body.breaker,'OPEN');assert.equal(body.enabled,false);assert.equal(external,0)
 console.log('PASS workerd, 3 modules, private RPC policy, DO alarm scheduling, duplicate schedule, emergency stop, D1, no outbound call')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>mf.dispose())
