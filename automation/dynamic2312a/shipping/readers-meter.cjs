'use strict'
// Run the exact installed live-budget candidate for public verification.
// Same authenticated workerd, immutable input pin, single namespace and
// source limits. Dedicated archive capacity is deliberately unavailable.
const path=require('node:path'),a=require('node:assert/strict')
const {configure}=require('../audit/compat.cjs')
const {controllers,shared}=require('./capacity-build.cjs')
const {sha}=require('../audit/seal.cjs')
async function start(root,tmp){
 configure(root,tmp,true)
 const sdk=require('miniflare')
 const module=controllers()['capacity.mjs']
 a.equal(module,controllers()['capacity.mjs'])
 for(const net of ['','_TEST']){
  a.deepEqual(shared['HYPER_INFO'+net],{starts:10,slots:2,unitsPerMinute:1200,critical:688,review:130})
  a.deepEqual(shared['HYPER_EVM'+net],{starts:8,slots:2,unitsPerMinute:100,critical:40,review:20})
 }
 for(const k of ['PUBLICNODE','DRPC','KINETIQ','KINETIQ_TEST'])a.deepEqual(shared[k],{starts:8,slots:2})
 console.log('READERS_2312A CONTROLLER_SHA256='+sha(module)+' SHARED=1 ARCHIVE=0')
 // The negative runtime test deliberately injects HTTP 503 and 17s of
 // synthetic Retry-After into root/meters. All actual public readers
 // share one distinct persistent database, including across restarts.
 const manager=new sdk.Miniflare({host:'127.0.0.1',port:0,unsafeLocalExplorer:false,logRequests:false,
  durableObjectsPersist:path.join(root,'public-shared-meters'),workers:[{name:'meter',compatibilityDate:'2026-12-26',
   bindings:{READ_LIMITS:shared},modules:[{type:'ESModule',path:'meter.mjs',contents:module}],
   outboundService:()=>new sdk.Response(null,{status:403}),
   durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}}]})
 try{return {capacity:await manager.getWorker('meter'),close:()=>manager.dispose()}}
 catch(e){await manager.dispose();throw e}
}
module.exports={start}