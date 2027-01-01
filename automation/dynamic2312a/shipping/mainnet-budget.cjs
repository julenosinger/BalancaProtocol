'use strict'
// Mainnet-only adapter for the isolated shipping graph. Never re-number a
// sealed reader, move capacity between origins or replace the shared meter.
const {profile}=require('../audit/seal.cjs')
const {policy,scopeTicket}=require('./isolated-scope.cjs')
const ids=Object.freeze([1,2,3,5,7,9,11,13])
const check=ok=>{if(!ok)throw Error('MAINNET_SCOPE')}
function matrix(){
 const rows=[]
 for(let i=1;i<=14;i++){
  const p=profile(i-1)
  check((p.chain===99901)===ids.includes(i))
  if(p.chain!==99901)continue
  const q=policy(i)
  check(q.sources.length&&q.sources.every(n=>!n.includes('TEST')))
  rows.push(Object.freeze({id:i,role:p.role,chain:p.chain,rank:q.rank,
   binding:'READER_'+String(i).padStart(2,'0'),archive:i===1||i===5,
   proof:i>=7,certified:false}))
 }
 return Object.freeze(rows)
}
// One circuit per non-proof reader in the isolated Mainnet graph. No
// promises, credentials or responses cross an invocation boundary. Only a
// caller arriving after the upstream wait can make a recovery probe.
// A successful request started before a refusal must not clear the wait.
function recovery(clock=Date.now){
 const lanes=new Map()
 const deny=(error,retryMs)=>({scope:'UNSIGNED',writes:0,maySign:false,executable:false,
  certified:0,deploymentAllowed:false,error,retryMs})
 return async function limited(id,send){
  check(ids.includes(id)&&id<7)
  const lane=lanes.get(id),now=clock()
  if(lane&&lane.until>now)return deny(lane.error,lane.until-now)
  if(lane?.probing)return deny('BUSY',250)
  if(lane)lane.probing=true
  try{
   const result=await send()
   const base=result?.error==='RPC_THROTTLED'?1600:['TIMEOUT','RPC_UNAVAILABLE'].includes(result?.error)?1000:0
   const hint=Number.isSafeInteger(result?.retryMs)&&result.retryMs>0?result.retryMs:0
   if(result?.error&&(hint||base)){
    const current=lanes.get(id),at=clock()
    const count=Math.min(4,(current?.count||0)+1)
    const delay=Math.max(hint,Math.min(12000,base*2**(count-1)))
    const until=Math.max(current?.until||0,Math.min(Number.MAX_SAFE_INTEGER,at+delay))
    lanes.set(id,{until,count,error:result.error,probing:false})
    return {...result,retryMs:until-at}
   }
   if(lane&&lanes.get(id)===lane&&result?.value&&!result.error)lanes.delete(id)
   return result
  }finally{if(lane)lane.probing=false}
 }
}
const local=recovery()
// Admission advisory for reader 01 only. Its verified tape requires the
// complete Info set (20+2+2+20) AND one unsplittable fills query (120).
// Never return a permit. Concurrent callers and critical work can still
// consume capacity. Every real request must acquire and release its own lease.
function infoRoom(state,now,limits){
 const refuse=(wait=1000)=>({ready:false,wait})
 if(!Number.isSafeInteger(now)||!limits||limits.critical!==688||limits.review!==130||
    !Number.isSafeInteger(limits.unitsPerMinute)||limits.unitsPerMinute>1200||
    limits.unitsPerMinute<818||!Array.isArray(state.charges??[])||now<(state.checkedAt||0))return refuse()
 if(state.until>now)return refuse(state.until-now)
 if((state.busy||[]).some(x=>x.probe&&x.end>now))return refuse(500)
 if((state.deferred||[]).some(x=>x.end>now))return refuse(1000)
 const totals=[0,0,0,0],debits=[]
 for(const x of state.charges||[]){
  if(!Number.isSafeInteger(x.time)||x.time>now||!Number.isSafeInteger(x.units)||x.units<=0||
     ![0,1,2,3].includes(x.rank??3))return refuse()
  if(x.time<=now-60000)continue
  totals[x.rank??3]+=x.units
  debits.push(x)
 }
 const needed=20+2+2+20+120
 const fits=()=>Math.max(limits.critical,totals[0])+Math.max(limits.review,totals[1])+totals[2]+totals[3]+needed<=limits.unitsPerMinute
 if(fits())return {ready:true,wait:0}
 for(const x of debits.sort((a,b)=>a.time-b.time)){
  totals[x.rank??3]-=x.units
  if(fits())return refuse(x.time+60000-now)
 }
 return refuse(60000)
}
// Only the isolated Mainnet graph can reach this coordination record.
// Store a lease and cooldown only. Never persist or share a fee, balance,
// proof or response. Ordinary capacity admission is still mandatory.
function feeWindow(previous,request,now){
 const state=previous||{count:0,stop:0,until:0,id:''}
 const deny=(wait,error='BUSY')=>({ok:false,error,retryMs:wait})
 if(!Number.isSafeInteger(now)||now<(state.checked||0))return {reply:deny(1000)}
 if(request.op==='take'){
  if(state.stop>now)return {reply:deny(state.stop-now,state.reason)}
  if(state.until>now)return {reply:deny(Math.min(500,state.until-now))}
  // bind02 owns a 13.5 s abort plus pending lease drains. A coordination
  // lease cannot change quote validity, block age or the binder's deadline.
  const until=now+20000
  return {state:{...state,checked:now,id:request.id,until},reply:{ok:true,id:request.id}}
 }
 if(request.op!=='finish'||request.id!==state.id||!state.id||state.until<=now)return {reply:deny(1000)}
 const hint=request.wait
 if(!Number.isSafeInteger(hint)||hint<0)return {reply:deny(1000)}
 const transient=['RPC_THROTTLED','TIMEOUT','STATE_CHANGED','STALE_BLOCK','RPC_UNAVAILABLE','BUSY'].includes(request.reason)
 const count=transient?Math.min(state.count+1,4):0
 const base=request.reason==='RPC_THROTTLED'?1600:['TIMEOUT','RPC_UNAVAILABLE'].includes(request.reason)?1000:request.reason==='BUSY'?250:650
 const wait=Math.max(hint,transient?Math.min(12000,base*2**(count-1)):0)
 const stop=Math.min(Number.MAX_SAFE_INTEGER,now+wait)
 const reason=transient?request.reason:'BUSY'
 return {state:{id:'',checked:now,until:0,stop,count,reason},reply:{ok:true,retryMs:stop-now}}
}
async function coordinatedCost(control,read){
 const closed=(error='BUSY',retryMs=1000)=>({scope:'UNSIGNED',writes:0,maySign:false,
  executable:false,certified:0,deploymentAllowed:false,error,retryMs})
 try{
  const lease=await control.take()
  if(!lease.ok)return closed(lease.error,lease.retryMs)
  let result
  try{result=await read()}catch{result=closed('TIMEOUT')}
  const hint=Number.isSafeInteger(result?.retryMs)&&result.retryMs>0?result.retryMs:0
  const reason=['RPC_THROTTLED','TIMEOUT','STATE_CHANGED','STALE_BLOCK','RPC_UNAVAILABLE','BUSY'].includes(result?.error)?result.error:'OTHER'
  const done=await control.finish(lease.id,reason,hint)
  if(!done.ok)return closed()
  return result?.error?{...result,retryMs:Math.max(done.retryMs,hint)}:result
 }catch{return closed()}
}
function scopedMeter(source){
 const metering='  const limits=this.env?.READ_LIMITS?.[x.source]'
 check(source.split(metering).length===2)
 source=source.replace(metering,()=>`  if(req.url==='https://budget.invalid/fees02'){
   const id=this.env.READ_BUDGET.idFromName('ISOLATED_MAINNET_WINDOW_02')
   if(!this.ctx.id.equals(id)||!uuid(x.id))return new Response(null,{status:403})
   const reply=await this.ctx.storage.transaction(async tx=>{
    const step=feeWindow(await tx.get('fee02'),x,Date.now())
    if(step.state)await tx.put('fee02',step.state)
    return step.reply
   })
   return Response.json(reply)
  }
`+metering)
 const anchor='  const end=Date.now()+(limits?.unitsPerMinute?2000:1000)'
 check(source.split(anchor).length===2)
 // The additional entrypoint can read one aggregate yes/no decision. It
 // cannot spend, refund, query another lane or supply its own parameters.
 return [
  "import {WorkerEntrypoint} from 'cloudflare:workers'",
  infoRoom.toString(),feeWindow.toString(),
  `export class Window02 extends WorkerEntrypoint{
 fetch(){return new Response(null,{status:404})}
 async take(...args){
  if(args.length)throw Error('SCOPE')
  return costControl(this.env,{op:'take',id:crypto.randomUUID()})
 }
 async finish(id,reason,wait,...args){
  if(args.length||!uuid(id)||!['RPC_THROTTLED','TIMEOUT','STATE_CHANGED','STALE_BLOCK','RPC_UNAVAILABLE','BUSY','OTHER'].includes(reason)||
    !Number.isSafeInteger(wait)||wait<0)throw Error('SCOPE')
  return costControl(this.env,{op:'finish',id,reason,wait})
 }
}
async function costControl(env,request){
 const ns=env.READ_BUDGET,obj=ns.get(ns.idFromName('ISOLATED_MAINNET_WINDOW_02'))
 const response=await obj.fetch('https://budget.invalid/fees02',{method:'POST',body:JSON.stringify(request)})
 if(!response.ok)throw Error('BUSY')
 return response.json()
}`,
  source.replace(anchor,()=>[
   "  if(x.op==='room01'&&x.source==='HYPER_INFO'){",
   "   const s=await this.ctx.storage.get('quota')",
   "   return Response.json(infoRoom(s??{},Date.now(),limits))",
   "  }",anchor
  ].join('\n')),
  'export class Window01 extends WorkerEntrypoint{',
  ' fetch(){return new Response(null,{status:404})}',
  ' async current(...args){',
  "  if(args.length)throw Error('SCOPE')",
  "  const ns=this.env.READ_BUDGET, obj=ns.get(ns.idFromName('HYPER_INFO'))",
  "  const res=await obj.fetch('https://budget.invalid/',{method:'POST',body:JSON.stringify({source:'HYPER_INFO',op:'room01'})})",
  "  if(!res.ok)throw Error('BUSY')",
  "  return res.json()",
  ' }',
  '}'
 ].join('\n')
}
async function checkedMarket(checkRoom,inspect){
 let window
 try{window=await checkRoom()}catch{}
 if(window?.ready===true&&window.wait===0)return inspect()
 const retryMs=Number.isSafeInteger(window?.wait)&&window.wait>0?window.wait:1000
 return {scope:'UNSIGNED',writes:0,maySign:false,executable:false,certified:0,
  deploymentAllowed:false,error:'BUSY',retryMs}
}
// One instance per invocation, never shared across Workers requests.
// The underlying ReaderSet still validates independent witnesses, timestamps,
// code and roles. No cached result can survive the read that produced it.
function session(set,limit=recovery(),checkRoom,feeControl){
 const active=new Map()
 function once(key,read){
  if(active.has(key))return active.get(key).then(structuredCloneResult)
  const job=Promise.resolve().then(read).finally(()=>{if(active.get(key)===job)active.delete(key)})
  active.set(key,job)
  return job.then(structuredCloneResult)
 }
 function structuredCloneResult(x){return structuredClone(x)}
 function read(i){
  check(ids.includes(i))
  // Proof reads are never shared. Each attestation keeps its own lifecycle.
  if(i>=7)return set.read(i)
  if(i===2&&feeControl)return once(i,()=>coordinatedCost(feeControl,()=>set.reviewCost()))
  return once(i,()=>limit(i,()=>{
   if(i===1&&checkRoom)return checkedMarket(checkRoom,()=>set.read(i))
   return i===2?set.reviewCost():set.read(i)
  }))
 }
 return Object.freeze({read,reviewCost:()=>read(2),market:()=>read(1),state:()=>read(3),
  cohort:()=>set.cohort('mainnet')})
}
// Check reader scope before entering the existing COMMON controller.
// Heavy runs use its separate signed archive path. Missing capacity is a
// denial; never split a 120 unit ticket or borrow a critical reservation.
async function permit(i,request){
 check(ids.includes(i))
 const p=policy(i)
 const ticket=await scopeTicket(p,request)
 if(ticket.op==='start'&&ticket.units===120)
  check((i===1||i===5)&&ticket.rank===3&&ticket.source==='HYPER_INFO')
 return ticket
}
// Construct an isolated adapter from the original ids. No live discovery,
// no import of accounts into the public application and no service writes.
function attach(items,bindings,limit=local){
 const selection=matrix()
 check(Array.isArray(items)&&Array.isArray(selection))
 const indexed=Array.from({length:14},()=>Object.freeze({chain:0,id:0}))
 const env=Object.create(null)
 for(const {id,role,chain,binding} of selection){
  const matches=items.filter(x=>x.id===id)
  const item=matches[0]
  check(matches.length===1&&item.chain===chain&&item.network==='mainnet'&&item.role===role&&item.binding===binding&&
   Object.hasOwn(bindings,binding)&&typeof bindings[binding]?.[id>=7?'observe':'inspect']==='function')
  indexed[id-1]=Object.freeze({...item})
  env[binding]=bindings[binding]
 }
 const {readerSet}=require('./readers-route.cjs')
 const Main=readerSet(class {constructor(){this.env=Object.freeze(env)}},indexed)
 return session(new Main(),limit)
}
// Wire the same policies into a closed workerd graph. Only the existing
// read-only compiler supplies code and identities. No user-supplied modules,
// network endpoints, alternate quota definitions or service credentials.
async function sandbox(dir){
 return graph(dir,await require('./readers.cjs').build(dir))
}
async function graph(dir,manifest){
 const {layout,scan}=require('./readers.cjs')
 const {build:bundle}=require('../../../vault/node_modules/esbuild')
 const {read,sha}=require('../audit/seal.cjs')
 const {controllers,shared}=require('./capacity-build.cjs')
 const scope=require('./isolated-scope.cjs')
 const rows=matrix(),items=layout().map(p=>ids.includes(p.id)?p:{id:0,chain:0})
 check(manifest.format==='PROMMX_2312A_READ_SERVICES_V1'&&manifest.publicRoutes?.length===0&&manifest.readers?.length===14)
 check(!manifest.deploymentAllowed&&manifest.certified===0&&manifest.privateModules===0&&manifest.writes===0)
 const source=[
  "import {WorkerEntrypoint} from 'cloudflare:workers'",
  "import {readerSet} from './readers-route.cjs'",
  'const ids=Object.freeze('+JSON.stringify(ids)+'),check='+check.toString(),
  recovery.toString(),coordinatedCost.toString(),checkedMarket.toString(),session.toString(),
  'const gate=recovery(),SetClass=readerSet(class{constructor(env){this.env=env}},'+JSON.stringify(items)+')',
  'const api=env=>session(new SetClass(env),gate,()=>env.ROOM_01.current(),env.WINDOW_02)',
  'const only=(k,extra)=>check(k==="mainnet"&&!extra.length)',
  'export class ReaderSet2312A extends WorkerEntrypoint{',
  ' fetch(){return new Response(null,{status:404})}',
  ' read(i,...extra){check(!extra.length);return api(this.env).read(i)}',
  ' reviewCost(...extra){check(!extra.length);return api(this.env).reviewCost()}',
  ' gasHeader(...extra){check(!extra.length);return coordinatedCost(this.env.WINDOW_02,()=>this.env.READER_02.gasHeader())}',
  ' market(k,...extra){only(k,extra);return api(this.env).market()}',
  ' state(k,...extra){only(k,extra);return api(this.env).state()}',
  ' cohort(k,...extra){only(k,extra);return api(this.env).cohort()}',
  '}',
  'export default {fetch(){return new Response(null,{status:404})}}'
 ].join('\n')
 const compiled=await bundle({stdin:{contents:source,resolveDir:__dirname},platform:'browser',format:'esm',
  external:['cloudflare:workers'],target:'es2022',bundle:true,minify:true,write:false})
 const app=compiled.outputFiles[0].text
 scan(app,'ReaderSet2312A')
 const active=new Set(ids.map(scope.entrypoint))
 const profiles=scope.source().split('\n').filter(line=>{
  const match=/^export class (Meter\d+) /.exec(line)
  return !match||active.has(match[1])
 }).join('\n')
 check((profiles.match(/^export class Meter/gm)||[]).length===8&&!profiles.includes('_TEST'))
 const routes={},workers=[]
 function worker(name,contents,config={}){
  workers.push({name,compatibilityDate:manifest.compatibility_date,compatibilityFlags:manifest.compatibility_flags,
   modules:[{type:'ESModule',path:name+'.mjs',contents}],...config,
   outboundService:()=>new (require('miniflare').Response)(null,{status:403})})
 }
 worker('closed','export default {fetch(){return new Response(null,{status:403})}}')
 // Preserve every shared ceiling. Only scoped profiles can reach the meter.
 worker('common',scopedMeter(controllers()['capacity.mjs']),{bindings:{READ_LIMITS:shared},
  durableObjects:{READ_BUDGET:{className:'ReadBudget',useSQLite:true}}})
 worker('profiles',profiles,{serviceBindings:{COMMON:'common'}})
 for(const {id,binding,role,chain,proof} of rows){
  const item=items[id-1],name='reader'+binding.slice(-2)
  const entrypoint=proof?'Observation2312A':'Review2312A'
  check(item.binding===binding&&item.network==='mainnet'&&item.chain===chain&&item.role===role&&
   item.entrypoint===entrypoint&&item.file===binding.slice(-2)+'.mjs')
  const code=read(dir,item.file,manifest.sha256[item.file]).toString('utf8')
  scan(code,entrypoint)
  worker(name,code,{serviceBindings:{RPC_CAPACITY:{name:'profiles',entrypoint:scope.entrypoint(id)}}})
  routes[binding]={name,entrypoint}
 }
 worker('readset',app,{serviceBindings:{...routes,ROOM_01:{name:'common',entrypoint:'Window01'},WINDOW_02:{name:'common',entrypoint:'Window02'}}})
 return {workers,router:sha(app),certified:0,deploymentAllowed:false}
}
module.exports={matrix,session,permit,attach,recovery,sandbox,graph,infoRoom,checkedMarket,feeWindow,coordinatedCost}
