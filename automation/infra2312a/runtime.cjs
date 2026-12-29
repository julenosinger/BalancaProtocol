'use strict'
// No keys or networks. Exercise the real monitoring entrypoints against a closed budget.
const {Miniflare}=require('miniflare')
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const dir=path.resolve(process.argv[2])
process.chdir(dir)
async function sample(network,role){
 const main=network==='mainnet',seen=[]
 let leaks=0
 const name='balanca-'+role+'-'+network
 const mf=new Miniflare({workers:[
  {name:'probe',compatibilityDate:'2026-07-01',modules:true,script:'export default {async fetch(r,e){return Response.json(await e.ROLE.sample())}}',
   serviceBindings:{ROLE:{name,entrypoint:'V5Read'}}},
  {name,modules:true,scriptPath:path.join(dir,name+'.mjs'),compatibilityDate:'2026-07-01',
   bindings:{CHAIN_ID:main?'99901':'99801',AUTOMATION_ENABLED:'false',AUTO_HEDGE_ENABLED:'false',DRY_RUN:'true',MAX_DAILY_WRITES:'0'},
   serviceBindings:{RPC_CAPACITY:async req=>{seen.push(await req.json());return Response.json({why:'OPEN',wait:62000})}},
   outboundService:async()=>{leaks++;return new Response(null,{status:503})}}
 ]})
 try{
  const r=await mf.dispatchFetch('https://test.invalid/'),v=await r.json()
  console.log('ROLE_CHECK',name,v.identity,v.writes,v.maySign,leaks,[...new Set(seen.map(x=>x.source))])
  a.equal(v.identity,'NOT_CONFIGURED')
  a.equal(v.maySign,false)
  a.equal(v.writes,0)
  a.equal(leaks,0)
  a(seen.length>0)
  for(const x of seen){
   a.deepEqual(Object.keys(x).sort(),['candle','id','op','rank','source',...(x.source.startsWith('HYPER_INFO')?['units']:[]),'weight'])
   a.equal(x.source.endsWith('_TEST'),!main)
   a.equal(x.op,'start')
  }
  a(seen.some(x=>x.candle))
  a(seen.some(x=>x.source.startsWith('HYPER_EVM')))
  a(seen.some(x=>x.source===(main?'PUBLICNODE':'KINETIQ_TEST')))
 }finally{await mf.dispose()}
}
;(async()=>{
 for(const net of ['mainnet','testnet'])for(const role of ['reporter','witness','reconciler','verifier'])await sample(net,role)
})().catch(e=>{console.error(e.name,e.code,e.message.slice(0,240));process.exitCode=1})
