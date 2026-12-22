'use strict'
const assert=require('node:assert/strict'),{Miniflare}=require('miniflare'),path=require('node:path')
const {roles,bundle}=require('../v5/build23.cjs')
const root=path.resolve(process.argv[2]),preview=path.resolve(process.argv[3])
const {Wallet}=require('../../vault/node_modules/ethers')
async function run(){
 await bundle(root)
 const flags={CHAIN_ID:'99801',AUTOMATION_ENABLED:'false',DRY_RUN:'true',AUTO_HEDGE_ENABLED:'false',MAX_DAILY_WRITES:'0'}
 const canary=Wallet.createRandom().privateKey
 const services=Object.fromEntries(roles.map(name=>['V5_'+name.toUpperCase(),{name,entrypoint:'V5Read'}]))
 const log=[]
 const mf=new Miniflare({workers:[
  {name:'preview',modules:true,modulesRoot:path.dirname(preview),scriptPath:preview,compatibilityDate:'2026-02-01',serviceBindings:services},
  ...roles.map(name=>({name,modules:true,modulesRoot:root,scriptPath:path.join(root,name+'.mjs'),compatibilityDate:'2026-07-30',
   bindings:{...flags,...(name==='witness'?{WITNESS_PRIVATE_KEY:canary}:{})},
   outboundService:async req=>{log.push(await req.text());return new Response(null,{status:403})}}))
 ]})
 try{
  for(const name of roles){
   const w=await mf.getWorker(name)
   assert.equal((await w.fetch('https://example.org/sign',{method:'POST',body:'{}'})).status,404)
  }
  const url='https://preview.example/api/v5/pilot'
  assert.equal((await mf.dispatchFetch(url,{method:'POST'})).status,404)
  assert.equal((await mf.dispatchFetch(url+'?data=0x1234')).status,404)
  assert.equal(log.length,0)
  const x=await (await mf.dispatchFetch(url)).json()
  assert.equal(x.writes,0);assert.equal(x.maySign,false)
  assert.deepEqual(x.observations.map(x=>x.identity),['KEY_MISMATCH','NOT_CONFIGURED','NOT_CONFIGURED','NOT_CONFIGURED'])
  assert(!JSON.stringify([x,log]).includes(canary))
  assert(!log.some(s=>/eth_send|eth_sign|wallet_send/.test(s)))
  assert(log.length>0)
  console.log('PASS four named readouts, private defaults, denied arbitrary calls, unavailable sources, segregated key, sanitized response')
 }finally{await mf.dispose()}
}
run().catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1})
