'use strict'
// Offline service-binding graph for Mainnet. No deploy command, public URL,
// OBS secrets, signing material or observer output. One shared real meter.
const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict')
const {sha,read}=require('../audit/seal.cjs')
const {matrix,graph}=require('./mainnet-budget.cjs')
const {scan}=require('./readers.cjs')
const policy='b1fdd01e2042b9a649cf82e27d2315054c33a9c8fbac868ed3d4a54dfe76ad03'
const binding=(name,entrypoint)=>({name,entrypoint})

async function materialize(dir,manifest){
 const g=await graph(dir,manifest)
 const nodes=g.workers.filter(x=>x.name!=='closed')
 const names=nodes.map(w=>w.name)
 a.deepEqual(names,['common','profiles',...matrix().map(x=>'reader'+x.binding.slice(-2)),'readset'])
 const byName=name=>nodes.find(x=>x.name===name)
 a.deepEqual(byName('profiles').serviceBindings,{COMMON:'common'})
 const routes=byName('readset').serviceBindings
 a.deepEqual(Object.keys(routes),[...matrix().map(x=>x.binding),'ROOM_01','WINDOW_02'])
 a.deepEqual(routes.WINDOW_02,binding('common','Window02'))
 a.deepEqual(routes.ROOM_01,binding('common','Window01'))
 a.deepEqual(byName('common').durableObjects,{READ_BUDGET:{className:'ReadBudget',useSQLite:true}})
 a.equal(sha(fs.readFileSync(require.resolve('../../live2312a/policy.cjs'))),policy)
 const files=new Map()
 const topology=nodes.map(w=>{
  const {name,modules,compatibilityDate,compatibilityFlags,serviceBindings,bindings,durableObjects}=w
  a.equal(modules.length,1)
  const code=modules[0].contents,digest=sha(code)
  const id=matrix().find(v=>name==='reader'+v.binding.slice(-2))
  let file
  if(id){
   file='readers/'+id.binding.slice(-2)+'.mjs'
   a.equal(manifest.sha256[p.basename(file)],digest)
   a.deepEqual(serviceBindings,{RPC_CAPACITY:binding('profiles','Meter'+id.binding.slice(-2))})
   a.deepEqual(routes[id.binding],binding(name,id.proof?'Observation2312A':'Review2312A'))
  }else{
   file='mainnet/'+name+'.mjs'
   scan(code,name==='common'?'Window02':name==='profiles'?'Meter02':'ReaderSet2312A')
   files.set(file,code)
  }
  return {name,file,sha256:digest,compatibilityDate,compatibilityFlags,serviceBindings,bindings,durableObjects}
 })
 const record={format:'PROMMX_2312A_READ_ONLY_MAINNET_V1',chain:99901,privateInputs:0,certified:0,
  deploymentAllowed:false,publicRoutes:[],maySign:false,writes:0,executable:false,
  selected:matrix().map(v=>v.id),topology,policy,archive:manifest.archive,
  router:g.router,entry:'ReaderSet2312A.reviewCost',owner:'Window02',
  target:'prommx-239-executor-mainnet',activeBindingChanged:false,
  restrictions:['no price frame','no financial handler','no signatures','no spending','no public routes']}
 const data=JSON.stringify(record,null,2)+'\n'
 files.set('mainnet/graph.json',data)
 return {nodes,files,hash:sha(data),record}
}
async function stage(root,manifest){
 const {files,record,hash}=await materialize(p.join(root,'readers'),manifest)
 fs.mkdirSync(p.join(root,'mainnet'),{mode:0o700})
 for(const [file,data] of files){
  fs.writeFileSync(p.join(root,file),data,{flag:'wx',mode:0o600})
  a.equal(read(root,file,sha(data)).toString(),data)
 }
 for(const n of record.topology)a.ok(read(root,n.file,n.sha256).length)
 console.log('MAINNET_GRAPH_2312A SHA256='+hash+' ROUTER='+record.router+' READERS=8 FEE=02 SQLITE=1 DEPLOYED=0')
 return hash
}
// The CI transport observes every grant and ACK. All debit decisions
// reach the original shared SQLite meter, including the ledger reads.
// The graph-local object only serializes reviewCost and stores cooldowns.
async function priceRuntime(sdk,dir,manifest,io){
 const {nodes,hash}=await materialize(dir,manifest)
 const fee=nodes.find(w=>w.name==='reader02')
 const profiles=nodes.find(w=>w.name==='profiles')
 const item=manifest.readers.find(x=>x.id===2)
 a.equal(sha(fee.modules[0].contents),io.codeHash)
 profiles.serviceBindings.COMMON=req=>io.binding(item,req)
 fee.outboundService=req=>io.outbound(item,req)
 const gate=nodes.find(w=>w.name==='readset')
 const invoke={name:'invoke',compatibilityDate:gate.compatibilityDate,compatibilityFlags:gate.compatibilityFlags,
  serviceBindings:{SET:binding('readset','ReaderSet2312A')},outboundService:()=>new sdk.Response(null,{status:403}),
  modules:[{type:'ESModule',path:'invoke.mjs',contents:`export default {async fetch(req,env){
   if(req.url!=='https://checks.invalid/2'||req.method!=='GET'||req.body)return new Response(null,{status:404})
   const result=await env.SET.reviewCost()
   return Response.json(result)
  }}`}]}
 const manager=new sdk.Miniflare({workers:[...nodes,invoke],host:'127.0.0.1',port:0,logRequests:false,
  unsafeLocalExplorer:false,durableObjectsPersist:io.state,log:new sdk.Log(sdk.LogLevel.NONE)})
 console.log('MAINNET_COST_2312A GRAPH='+hash+' OWNER=WINDOW_02 BUDGET=Meter02 READ_ONLY=1')
 return manager
}
module.exports={stage,materialize,priceRuntime}
