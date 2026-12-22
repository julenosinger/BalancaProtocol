'use strict'
const assert=require('node:assert/strict'),{Miniflare}=require('miniflare')
const path=require('node:path'),fs=require('node:fs')
const dir=path.resolve(process.argv[2])
require('../controlled/build-oracle.cjs').build(dir,process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3])):undefined)
let external=0
const workers=['oracle','reporter','verifier'].map(name=>{
 const cfg=JSON.parse(fs.readFileSync(path.join(dir,name+'.json')))
 assert(!cfg.workers_dev&&!cfg.preview_urls&&!cfg.routes.length)
 return {name,modules:true,modulesRoot:dir,scriptPath:path.join(dir,name+'.mjs'),compatibilityDate:cfg.compatibility_date,
  serviceBindings:name==='oracle'?{REPORTER:'reporter',VERIFIER:'verifier'}:undefined,
  bindings:cfg.vars,outboundService:async()=>{external++;return new Response(null,{status:403})}}
})
const mf=new Miniflare({workers})
async function main(){
 for(const {name} of workers){
  const w=await mf.getWorker(name)
  assert.equal((await w.fetch('https://private.invalid/',{method:'POST',body:'{}'})).status,404)
  const method=name==='oracle'?'advance':'update'
  for(const args of [[],[{to:'0x0',data:'0x',value:'0x0'}]]){
   assert.equal((await w[method](...args)).state,'BLOCKED')
  }
 }
 assert.equal(external,0)
 console.log('PASS isolated oracle, verifier and reporter',workers[0].bindings.CHAIN_ID,'zero outbound')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>mf.dispose())
