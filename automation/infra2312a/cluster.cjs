'use strict'
// Two workers, one SQLite Durable Object per provider. No connection to a live network.
const {Miniflare}=require('miniflare'),fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const dir=path.resolve(process.argv[2])
process.chdir(dir)
const common={compatibilityDate:'2026-07-01',modules:true}
const names=['reporter','witness','verifier']
const client=`import {guarded} from './guarded.mjs'
export default {async fetch(req,env){
 const payload=await req.json()
 const read=guarded(()=>env.RPC_CAPACITY,payload.role,undefined,()=>{},true,payload.network)
 try{
  const res=await read(payload.url,{method:'POST',body:JSON.stringify(payload.body)})
  return Response.json({status:res.status})
 }catch(e){return Response.json({error:e.message,wait:e.wait2312})}
}}`
const info={starts:10,slots:2,unitsPerMinute:1200}
const READ_LIMITS={HYPER_INFO:info,HYPER_INFO_TEST:info,KINETIQ:{starts:8,slots:2},DRPC:{starts:8,slots:2}}
async function run(){
 let peak=0,total=0,busy=0,fail=false
 for(const n of names)fs.writeFileSync(path.join(dir,n+'.mjs'),client,{flag:'wx'})
 const workers=names.map(name=>({
  ...common,name,scriptPath:path.join(dir,name+'.mjs'),
  serviceBindings:{RPC_CAPACITY:'capacity'},
  outboundService:async req=>{
   total++;peak=Math.max(peak,++busy)
   await new Promise(s=>setTimeout(s,35))
   busy--
   if(fail)return new Response(null,{status:429,headers:{'Retry-After':'90'}})
   return Response.json({ok:true})
  }
 }))
 const mf=new Miniflare({workers:[...workers,{...common,name:'capacity',scriptPath:path.join(dir,'capacity.mjs'),
  bindings:{READ_LIMITS},durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}}]})
 try{
  const services=await Promise.all(names.map(n=>mf.getWorker(n)))
  const call=async(i,test=false,type='l2Book')=>{
   const role=names[i],network=test?'testnet':'mainnet',url='https://api.hyperliquid'+(test?'-testnet':'')+'.xyz/info'
   const r=await services[i].fetch('https://test.invalid/',{method:'POST',body:JSON.stringify({role,network,url,body:{type}})})
   a.equal(r.status,200)
   return r.json()
  }
  const results=await Promise.all(names.flatMap((n,i)=>['metaAndAssetCtxs','clearinghouseState','openOrders','l2Book','allMids'].map(type=>call(i,false,type))))
  console.log('SIMULTANEOUS',results.length,total,peak,results.filter(x=>x.status!==200))
  a.equal(total,15);a(peak<=2&&peak>0);a(results.every(x=>x.status===200))
  fail=true
  a.equal((await call(0)).status,429)
  fail=false
  const limited=await call(1)
  a.equal(limited.error,'RPC_THROTTLED');a(limited.wait>85000)
  a.equal(total,16)
  a.equal((await call(2,true)).status,200);a.equal(total,17)
  console.log('CROSS_WORKER_RETRY_AFTER_AND_ISOLATION_OK')
 }finally{await mf.dispose()}
}
run().catch(e=>{console.error(e.name,e.code,e.message.slice(0,240));process.exitCode=1})
