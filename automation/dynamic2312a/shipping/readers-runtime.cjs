'use strict'
// The exact assembled files run as separate, service-bound Workers. Entry
// permissions and the capacity binding are tested through the real router.
// No network, signer, local wallet or write API is exposed to this test.
const path=require('node:path'),fs=require('node:fs'),a=require('node:assert/strict')
const {sha}=require('../audit/seal.cjs')
const {layout}=require('./readers.cjs')
const {scope}=require('../audit/meter.cjs')
const opts={compatibilityDate:'2026-12-26',compatibilityFlags:['nodejs_als']}
const worker=(name,contents,serviceBindings,outboundService)=>({...opts,name,serviceBindings,outboundService,
 modules:[{type:'ESModule',path:name+'.mjs',contents}]})
function configure(sdk,items,get,meter,send,router,risk){
 const deny=()=>new sdk.Response(null,{status:403})
 const workers=[],bindings={}
 for(const item of items){
  const name='reader'+item.id
  workers.push(worker(name,get(item.file),{RPC_CAPACITY:req=>meter(item,req)},req=>send(item,req)))
  bindings[item.binding]={name,entrypoint:item.entrypoint}
 }
 workers.push(worker('readset',router,bindings,deny))
 const bindings2={SET:{name:'readset',entrypoint:'ReaderSet2312A'}}
 if(risk){
  workers.push({...worker('risk',risk,{READER_SET:bindings2.SET},deny),
   durableObjects:{RISK_WINDOWS:{className:'RiskWindows',useSQLite:true}}})
  bindings2.RISK={name:'risk',entrypoint:'Risk2312A'}
  bindings2.SUMMARY={name:'risk',entrypoint:'RiskSummary2312A'}
 }
 workers.push(worker('invoke',`export default {async fetch(req,env){
  try{
   if(req.url==='https://checks.invalid/summary')return Response.json(await env.SUMMARY.current())
   if(req.url==='https://checks.invalid/risk')return Response.json(await env.RISK.observe())
   if(req.url==='https://checks.invalid/index')return Response.json(await env.SET.index())
   if(req.url==='https://checks.invalid/pages')return Response.json(await env.SET.pages())
   const id=Number(new URL(req.url).pathname.slice(1))
   const result=id===2?await env.SET.reviewCost():await env.SET.read(id)
   return Response.json(result)
  }catch{return Response.json({error:"INVOCATION"},{status:409})}
 }}`,bindings2,deny))
 return new sdk.Miniflare({host:'127.0.0.1',port:0,unsafeLocalExplorer:false,logRequests:false,
   log:new sdk.Log(sdk.LogLevel.NONE),workers})
}
async function run(lab,out){
 const dir=fs.realpathSync(out)
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')))
 const get=file=>{
  const bytes=fs.readFileSync(path.join(dir,file),'utf8')
  a.equal(sha(bytes),manifest.sha256[file])
  return bytes
 }
 const root=fs.realpathSync(lab),tmp=fs.mkdtempSync(path.join(root,'reader-runtime-'))
 const {capacity,close}=await require('../../lab/integrated-native.cjs').start(root,tmp)
 const sdk=require('miniflare'),items=layout(),attempts=new Set(),ids=new Set(),open=new Set()
 let mf,active=false,invalid=0,denied=0,ack=0,sent=0
 const meter=async(p,r)=>{
  try{
   a.ok(r.url==='https://capacity.invalid/read'&&r.method==='POST')
   const x=await r.json()
   scope(p.id-1,x.source)
   if(x.op==='start'){
    a.ok(!ids.has(x.id))
    ids.add(x.id)
    const history=[120,520].includes(x.units)
    const rank=p.id===2||p.id>=7?0:history?3:[1,4].includes(p.id)?2:1
    a.equal(x.rank,rank)
    if(p.id>=7&&x.source.startsWith('HYPER_'))a.equal(x.lane,p.role)
    attempts.add(p.id)
    if(!active){denied++;return sdk.Response.json({why:'OPEN',wait:10000})}
   }else a.ok(active&&x.op==='release'&&open.has(x.id))
   a.ok(p.id===2&&['DRPC','PUBLICNODE'].includes(x.source))
   const res=await capacity.fetch(r.url,{method:'POST',body:JSON.stringify(x)})
   const y=await res.json()
   if(x.op==='start'){a.ok(y.admit);open.add(x.id)}
   else {a.ok(y.closed&&open.delete(x.id));ack++}
   return sdk.Response.json(y)
  }catch{invalid++;return new sdk.Response(null,{status:403})}
 }
 const send=async(p,req)=>{
  sent++
  if(!active||p.id!==2||!open.size||req.method!=='POST')invalid++
  return new sdk.Response(null,{status:503,headers:{'Retry-After':'17'}})
 }
 try{
  mf=configure(sdk,items,get,meter,send,get('router.mjs'))
  const main=await mf.getWorker('invoke')
  const call=async id=>{
   const r=await main.fetch('https://checks.invalid/'+id)
   a.equal(r.status,200,'BRIDGE_'+id)
   const value=await r.json()
   a.ok(value.error&&value.executable===false&&value.certified===0&&value.writes===0&&!value.maySign,'DENIAL_'+id)
  }
  const hidden=await mf.getWorker('readset')
  a.equal((await hidden.fetch('https://checks.invalid/')).status,404)
  await Promise.all(items.map(p=>call(p.id)))
  a.ok(attempts.size===14&&denied>=14&&!sent&&!invalid,'METER')
  active=true
  await call(2)
  for(let i=0;i<50&&open.size;i++)await new Promise(r=>setTimeout(r,20))
  a.ok(!invalid&&sent>0&&sent===ack&&!open.size,'RELEASE')
  console.log('READERS_2312A ROUTED=14 DENIED='+denied+' HANDLED_503='+sent+' ACK='+ack+' NETWORK=0 PRIVATE=0 CERTIFIED=0')
 }finally{try{if(mf)await mf.dispose()}finally{await close()}}
}
module.exports={configure,run}
if(require.main===module)run(...process.argv.slice(2)).catch(e=>{
 console.error('READERS_2312A STOP '+(/^[A-Z0-9_]{1,40}$/.test(e.message)?e.message:'RUNTIME'))
 process.exitCode=1
})
