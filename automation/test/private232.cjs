'use strict'
// Operational artifacts have no public methods. Negative tests must reach workerd,
// not only a Node export. No upstream, real wallet or live database.
const {Miniflare}=require('miniflare'),path=require('node:path'),assert=require('node:assert/strict')
const {bundle}=require('../v5/build232.cjs')
const {setup}=require('./operation-fixture232.cjs')
async function test(key){
 const {p}=setup(key),root=path.resolve(process.argv[2],key)
 await bundle(root,p)
 const names=['operator','coordinator','reporter','verifier','witness','reconciler']
 let outbound=0
 const mf=new Miniflare({workers:[{
  name:'check',modules:true,compatibilityDate:'2026-07-30',serviceBindings:{
    c:{name:'coordinator',entrypoint:'V5Coordinator'},
    o:{name:'operator',entrypoint:'V5Operator'},
    w:{name:'witness',entrypoint:'V5Operational'}},
  script:`export default { async fetch(req,e){
   let refused=false
   try{await e.w.begin()}catch{refused=true}
   return Response.json([refused,await e.c.quote({}),await e.c.pausedProof(),await e.o.propose()])
  }}`
 },...names.map(name=>({name,modules:true,modulesRoot:root,scriptPath:path.join(root,name+'.mjs'),
   compatibilityDate:'2026-07-30',bindings:{ENVIRONMENT:key,CHAIN_ID:String(p.chain),V5_PLAN:p.planHash,V5_ROLE:name,
    DRY_RUN:'true',AUTOMATION_ENABLED:'false',MAX_DAILY_WRITES:'0',AUTO_HEDGE_ENABLED:'false'},
   outboundService:()=>{outbound++;return new Response(null,{status:403})}}))]})
 try{
  const url='https://private.invalid/'
  const results=await (await mf.dispatchFetch(url)).json()
  assert.deepEqual(results,[true,{error:'PROOF_UNAVAILABLE'},{error:'PAUSED_PROOF_DENIED'},{phase:'VERIFY_JOURNAL'}])
  for(const n of names){
   const w=await mf.getWorker(n)
   assert.equal((await w.fetch(url+'sign',{method:'POST',body:'{}'})).status,404)
  }
  assert.equal(outbound,0)
  console.log('PASS opt-in private capabilities off by default, zero outbound requests',key)
 }finally{await mf.dispose()}
}
test('testnet').then(()=>test('mainnet')).catch(e=>{console.error(e.message.slice(0,380));process.exitCode=1})
