'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {matrix,attach,permit,recovery}=require('./mainnet-budget.cjs')
test('preserve sealed identity and use the real reader router in the 99901 subset',async()=>{
 const rows=matrix(),env={},issued=[]
 for(const v of rows)env[v.binding]={[v.proof?'observe':'inspect']:async()=>{issued.push(v.id);return {error:'BUSY'}}}
 const items=require('./readers.cjs').layout()
 const app=attach(items,env)
 a.throws(()=>attach(items.slice(1),env),/MAINNET_SCOPE/)
 a.throws(()=>attach([...items,items[0]],env),/MAINNET_SCOPE/)
 const [first,joined]=await Promise.all([app.reviewCost(),app.read(2),app.market(),app.state(),app.read(5)])
 a.deepEqual(first,joined)
 a.notEqual(first,joined)
 a.deepEqual(issued,[2,1,3,5])
 await app.reviewCost()
 a.deepEqual(issued,[2,1,3,5,2])
 for(const id of [4,6,8,10,12,14])a.throws(()=>app.read(id),/MAINNET_SCOPE/)
 a.deepEqual(rows.filter(x=>x.rank===0).map(x=>x.id),[2,7,9,11,13])
 a.deepEqual(rows.filter(x=>x.proof).map(x=>x.id),[7,9,11,13])
 a.deepEqual(rows.filter(x=>x.archive).map(x=>x.id),[1,5])
 a.ok(rows.every(x=>x.certified===false))
 console.log('MAINNET_READERS eligible=8 r0_proofs=4 executor=02 archive=01,05 certified=0')
})
test('keep unsplittable historical work out of critical classes',async()=>{
 const t={op:'start',id:'00000000-0000-0000-0000-000000000001',source:'HYPER_INFO',rank:3,weight:1,units:120,candle:false}
 for(const i of [1,5])a.equal((await permit(i,t)).rank,3)
 for(const i of [2,3,4,6,7,8,9,10,11,12,13,14])await a.rejects(permit(i,t))
 for(const rank of [0,1,2])await a.rejects(permit(1,{...t,rank}))
})

test('02 respects retry, permits one probe and never blocks independent Mainnet roles',async()=>{
 let time=1000,calls=0,release
 const limit=recovery(()=>time)
 const items=require('./readers.cjs').layout(),env={}
 for(const v of matrix())env[v.binding]={[v.proof?'observe':'inspect']:async()=>({error:'BUSY'})}
 env.READER_02.inspect=async()=>{
  calls++
  if(calls===1)return {error:'RPC_THROTTLED',retryMs:5000}
  return new Promise(done=>{release=done})
 }
 const client=()=>attach(items,env,limit)
 const refusal=await client().reviewCost()
 a.equal(refusal.retryMs,5000)
 a.equal(refusal.executable,false)
 time+=4999
 const denied=await Promise.all(Array.from({length:10},()=>client().reviewCost()))
 a.ok(denied.every(r=>r.retryMs===1&&r.error==='RPC_THROTTLED'&&!r.maySign))
 for(const i of [1,3,5,7,9,11,13])a.equal((await client().read(i)).error,'BUSY')
 a.equal(calls,1)
 time++
 const probe=client().read(2)
 const others=await Promise.all(Array.from({length:10},()=>client().reviewCost()))
 a.equal(calls,2)
 a.ok(others.every(r=>r.error==='BUSY'&&!r.executable))
 release({error:'RPC_THROTTLED',retryMs:2000})
 a.equal((await probe).retryMs,3200)
 a.equal((await client().reviewCost()).retryMs,3200)
 a.equal(calls,2)
 console.log('MAINNET_RETRY reader=02 requests=23 dispatches=2 cooldown=10 overlap=10 subsequent_denied=1')
})
test('late responses cannot release a newer wait and recovered reads do not replay any value',async()=>{
 let now=0,finish
 const limit=recovery(()=>now)
 const old=limit(3,()=>new Promise(done=>{finish=done}))
 await limit(3,async()=>({error:'TIMEOUT'}))
 finish({value:true})
 await old
 a.equal((await limit(3,()=>a.fail())).retryMs,1000)
 now=1000
 await a.rejects(limit(3,async()=>{throw Error('closed')}),/closed/)
 const r=await limit(3,async()=>({value:1}))
 a.equal(r.value,1)
 const fresh=await Promise.all([2,3].map(value=>limit(3,async()=>({value}))))
 a.deepEqual(fresh,[{value:2},{value:3}])
 await a.rejects(limit(7,()=>a.fail()),/MAINNET_SCOPE/)
})

test('admit only a complete Mainnet Info tape and preserve both shared guarantees',async()=>{
 const {infoRoom,checkedMarket}=require('./mainnet-budget.cjs')
 const limits=require('./capacity-build.cjs').shared.HYPER_INFO
 const now=60001,debit=(units,rank,time)=>({units,rank,time})
 // Mainnet alone needs 4*(65+21) on a rollover. The other wave
 // cannot be lent to this read. Keep both reserved review snapshots.
 const charges=[debit(344,0,10),debit(65,1,20),debit(120,3,1000),debit(98,2,2000)]
 const s={charges}
 a.deepEqual(infoRoom(s,now,limits),{ready:true,wait:0})
 charges.push(debit(2,2,3000))
 const old=JSON.stringify(s)
 a.deepEqual(infoRoom(s,now,limits),{ready:false,wait:999})
 a.deepEqual(infoRoom(s,61000,limits),{ready:true,wait:0})
 a.equal(JSON.stringify(s),old)
 a.equal(infoRoom({},now,{...limits,critical:344}).ready,false)
 a.equal(infoRoom({until:now+6001},now,limits).wait,6001)
 a.equal(infoRoom({deferred:[{end:now+2000}]},now,limits).ready,false)
 let fired=0
 const show=()=>{fired++;return 'read'}
 for(const f of [()=>infoRoom(s,now,limits),()=>{throw Error('STORAGE')},()=>({ready:true,wait:1})]){
  const r=await checkedMarket(f,show)
  a.ok(r.error==='BUSY'&&!r.executable&&r.retryMs>0)
 }
 a.equal(fired,0)
 a.equal(await checkedMarket(()=>infoRoom(s,61000,limits),show),'read')
 a.equal(fired,1)
})

if(process.env.GITHUB_ACTIONS==='true'&&process.env.LAB)test('eight sealed Mainnet workers behind the real SQLite ReadBudget without network egress',{timeout:100000},async()=>{
 const fs=require('node:fs'),path=require('node:path')
 const lab=process.env.LAB,tmp=fs.mkdtempSync(path.join(lab,'scope-mainnet-'))
 require('../audit/compat.cjs').configure(lab,tmp,true)
 const sdk=require('miniflare')
 const {workers,router}=await require('./mainnet-budget.cjs').sandbox(path.join(tmp,'readers'))
 const ids=matrix().map(r=>r.id)
 const bound=workers.find(w=>w.name==='readset').serviceBindings
 a.deepEqual(Object.keys(bound),[...matrix().map(r=>r.binding),'ROOM_01','WINDOW_02'])
 a.deepEqual(bound.WINDOW_02,{name:'common',entrypoint:'Window02'})
 a.deepEqual(bound.ROOM_01,{name:'common',entrypoint:'Window01'})
 for(const v of matrix()){
  const w=workers.find(w=>w.name===bound[v.binding].name)
  a.deepEqual(w.serviceBindings,{RPC_CAPACITY:{name:'profiles',entrypoint:'Meter'+v.binding.slice(-2)}})
 }
 // Private test driver. Its response only exposes denial flags. No raw
 // packets, data, account identifiers or remote delegates enter this test.
 const probe=`export default {async fetch(req,env){
  const id=Number(new URL(req.url).pathname.slice(1))
  if(id===202){
   const a=await Promise.all(Array.from({length:8},()=>env.PRICE_WINDOW.take()))
   const leaders=a.filter(x=>x.ok)
   if(leaders.length!==1)return Response.json({ok:false})
   const done=await env.PRICE_WINDOW.finish(leaders[0].id,'RPC_THROTTLED',4500)
   const stale=await env.PRICE_WINDOW.finish(leaders[0].id,'OTHER',0)
   const cooldown=await env.PRICE_WINDOW.take()
   return Response.json({ok:done.ok&&!stale.ok&&!cooldown.ok&&cooldown.retryMs>0&&
    cooldown.error==='RPC_THROTTLED'&&a.filter(x=>x.error==='BUSY').length===7})
  }
  if(id===0)return Response.json(await env.ROOM.current())
  if(id===120){
   const send=async ticket=>(await env.METER.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(ticket)})).json()
   const id=crypto.randomUUID(),source='HYPER_INFO'
   const start=await send({op:'start',id,source,rank:3,weight:1,units:120,candle:false})
   if(!start.admit)return Response.json({closed:false})
   return Response.json(await send({op:'release',id,source}))
  }
  const r=await (id===2?env.SET.reviewCost():env.SET.read(id))
  return Response.json({closed:(id!==1||r.error==='BUSY'&&r.retryMs>0)&&!!r.error&&r.writes===0&&!r.maySign&&!r.executable&&r.certified===0})
 }}`
 workers.push({name:'check',compatibilityDate:'2026-12-26',modules:[{type:'ESModule',path:'check.mjs',contents:probe}],
  serviceBindings:{ROOM:bound.ROOM_01,PRICE_WINDOW:bound.WINDOW_02,METER:{name:'profiles',entrypoint:'Meter01'},SET:{name:'readset',entrypoint:'ReaderSet2312A'}},outboundService:()=>new sdk.Response(null,{status:403})})
 const mf=new sdk.Miniflare({workers,host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
  log:new sdk.Log(sdk.LogLevel.NONE),durableObjectsPersist:path.join(tmp,'db')})
 try{
  a.equal((await mf.dispatchFetch('https://local.invalid/')).status,403)
  const client=await mf.getWorker('check'),app=await mf.getWorker('readset')
  a.equal((await app.fetch('https://local.invalid/')).status,404)
  const load=async value=>(await client.fetch('https://local.invalid/'+value)).json()
  a.deepEqual(await load(0),{ready:true,wait:0})
  for(let i=0;i<2;i++)a.equal((await load(120)).closed,true)
  const busy=await load(0)
  a.ok(!busy.ready&&busy.wait>0&&busy.wait<=60000)
  console.log('READ_WINDOW_01 remaining=142 required=164 reserved=818 calls_avoided=5')
  for(const id of ids){
   const r=await client.fetch('https://local.invalid/'+id)
   a.equal(r.status,200,'binding '+id)
   a.deepEqual(await r.json(),{closed:true})
  }
  a.deepEqual(await load(202),{ok:true})
  a.ok(!(await load(0)).ready)
  console.log('MAINNET_WINDOW_02 contenders=8 leaders=1 stale_release=denied cooldown=retained external=0')
  console.log('MAINNET_WORKERD bound=8 authenticated=0 public=0 external=0 approved=0 router_sha256='+router)
 }finally{await mf.dispose()}
})

test('reader 02 serializes across sessions, rejects expired completion and honours cooldown after restart',async()=>{
 const {feeWindow,coordinatedCost}=require('./mainnet-budget.cjs')
 let now=0,state,seq=0,reads=0,finish
 function apply(request){
  const step=feeWindow(state,request,now)
  if(step.state)state=structuredClone(step.state)
  return step.reply
 }
 const connect=()=>({
  take:()=>apply({op:'take',id:String(++seq)}),
  finish:(id,reason,wait)=>apply({op:'finish',id,reason,wait})
 })
 const stalled=coordinatedCost(connect(),()=>new Promise(done=>{reads++;finish=done}))
 await Promise.resolve()
 const first=await coordinatedCost(connect(),()=>a.fail())
 a.equal(first.error,'BUSY')
 for(now of [12001,13500,19999]){
  const stillBusy=await coordinatedCost(connect(),()=>a.fail())
  a.equal(stillBusy.error,'BUSY')
 }
 now=20001
 const refusal=await coordinatedCost(connect(),async()=>{reads++;return {error:'RPC_THROTTLED',retryMs:23000}})
 a.equal(refusal.retryMs,23000)
 finish({value:true})
 a.equal((await stalled).error,'BUSY')
 now+=22999
 a.equal((await coordinatedCost(connect(),()=>a.fail())).retryMs,1)
 now++
 a.equal((await coordinatedCost(connect(),async()=>{reads++;return {error:'TIMEOUT'}})).retryMs,2000)
 a.equal(reads,3)
 a.deepEqual(Object.keys(state).sort(),['checked','count','id','reason','stop','until'])
})

test('a stale 409 cannot stampede provider 02 and a financial refusal is never a recovery probe',async()=>{
 const {feeWindow,coordinatedCost}=require('./mainnet-budget.cjs')
 let state,now=1000,seq=0,calls=0
 const update=request=>{
  const out=feeWindow(state,request,now)
  state=out.state||state
  return out.reply
 }
 const control={take:()=>update({op:'take',id:String(++seq)}),
  finish:(id,reason,wait)=>update({op:'finish',id,reason,wait})}
 const read=error=>coordinatedCost(control,async()=>{calls++;return {error}})
 for(const error of ['STATE_CHANGED','STALE_BLOCK','BUSY']){
  const first=await read(error)
  a.ok(first.retryMs>0)
  const before=calls
  for(let i=0;i<8;i++)a.equal((await read('TIMEOUT')).error,error)
  a.equal(calls,before)
  now+=first.retryMs
 }
 const result=await read('FEE_CAP')
 a.equal(result.error,'FEE_CAP')
 a.equal(result.retryMs,0)
 a.equal(calls,4)
 a.equal(state.count,0)
})

test('gas preflight shares only a fresh two-source header, never an order or a refusal',async()=>{
 const {buffer}=require('./fee-buffer.cjs')
 let now=1700000000000,reads=0,live=true,retry=false,block=11n
 const set={async gasHeader(){
  ++reads
  if(retry)return {error:'RPC_THROTTLED',retryMs:3700}
  return {scope:'GAS_ONLY_02',chain:99901,executable:false,maySign:false,
   writes:0,certified:0,deploymentAllowed:false,value:{at:now,chain:99901,block,
    hash:'0x'+'1'.repeat(64),maxFee:3n,sources:['PUBLICNODE','DRPC']}}
 }}
 const b=buffer(set,async()=>a.ok(live),()=>now,3n)
 const [timer,h]=await Promise.all([b.prepare(),b.read(),b.read()])
 a.equal(timer,10000);a.equal(reads,1);a.ok(Object.isFrozen(h.sources))
 now+=9999;a.equal(await b.read(),h)
 now++;retry=true
 a.equal(await b.prepare(),3700);a.equal(reads,2)
 retry=false;now+=3699;await a.rejects(b.read(),/RPC_THROTTLED/);a.equal(reads,2)
 now++;block=10n;await a.rejects(b.read(),/STATE_CHANGED/)
 now+=1000;block=12n;a.equal((await b.read()).block,block)
 live=false;a.equal(await b.prepare(),0)
 live=true;await a.rejects(b.read(),/Session changed/);a.equal(reads,4)
})

function gasFixture(at,hash='0x'+'1'.repeat(64)){
 const head={hash,number:'0x64',timestamp:'0x'+Math.floor(at/1000).toString(16),
  parentHash:'0x'+'2'.repeat(64),baseFeePerGas:'0x10'}
 return {eth_chainId:'0x1863d',eth_getBlockByNumber:head,eth_gasPrice:'0x15',
  eth_feeHistory:{oldestBlock:'0x60',baseFeePerGas:[...Array(5).fill('0x10'),'0x14'],
   reward:['0x8','0x1','0x2','0x4','0x3'].map(x=>[x])}}
}
test('paired gas preserves startup cost and refuses stale or inconsistent anchors',async()=>{
 const {pairedGas}=require('./paired-gas.cjs')
 const at=1700000000000,clock=()=>at
 const data=[gasFixture(at),gasFixture(at)]
 const rows=data.map((v,i)=>({origin:['PUBLICNODE','DRPC'][i],rpc:{async send(method){return v[method]}}}))
 const h=await pairedGas(rows,clock)
 a.equal(h.maxFee,23n)
 a.deepEqual(h,await require('../startup.cjs').observeFees(rows,clock))
 await a.rejects(pairedGas(rows,()=>at+15000),/stale/)
 data[1].eth_getBlockByNumber.parentHash='0x'+'3'.repeat(64)
 await a.rejects(pairedGas(rows,clock),/reorg/)
})

if(process.env.GITHUB_ACTIONS==='true'&&process.env.LAB)test('gas preparation crosses Window02, Meter02 and the SQLite authority with no network',{timeout:100000},async()=>{
 const fs=require('node:fs'),path=require('node:path')
 const lab=process.env.LAB,tmp=fs.mkdtempSync(path.join(lab,'gas-mainnet-'))
 require('../audit/compat.cjs').configure(lab,tmp,true)
 const sdk=require('miniflare')
 const {workers}=await require('./mainnet-budget.cjs').sandbox(path.join(tmp,'readers'))
 const fixture=gasFixture(Date.now()-1000),calls=new Map()
 workers.find(w=>w.name==='reader02').outboundService=async req=>{
  const body=await req.json(),key=new URL(req.url).hostname
  const methods=calls.get(key)||[]
  calls.set(key,methods)
  function reply({method,params,id}){
   methods.push(method)
   if(method==='eth_feeHistory')a.deepEqual(params,['0x5','0x64',[50]])
   return {id,jsonrpc:'2.0',result:fixture[method]}
  }
  return sdk.Response.json(Array.isArray(body)?body.map(reply):reply(body))
 }
 const probe=`export default {async fetch(req,env){
  const h=await env.SET.gasHeader()
  return Response.json({status:h.error||h.scope,ok:h.value?.maxFee===23n&&h.value.block===100n&&
    h.writes===0&&!h.maySign&&!h.executable&&!h.deploymentAllowed})
 }}`
 workers.push({name:'warm',compatibilityDate:'2026-12-26',modules:[{type:'ESModule',path:'warm.mjs',contents:probe}],
  serviceBindings:{SET:{name:'readset',entrypoint:'ReaderSet2312A'}},outboundService:()=>new sdk.Response(null,{status:403})})
 const mf=new sdk.Miniflare({workers,host:'127.0.0.1',port:0,logRequests:false,unsafeLocalExplorer:false,
  log:new sdk.Log(sdk.LogLevel.NONE),durableObjectsPersist:path.join(tmp,'db')})
 try{
  const client=await mf.getWorker('warm')
  const data=await (await client.fetch('https://local.invalid/')).json()
  a.deepEqual(data,{status:'GAS_ONLY_02',ok:true})
  a.deepEqual([...calls.keys()].sort(),['elysium-rpc.publicnode.com','elysium.drpc.org'])
  for(const row of calls.values())a.deepEqual(row,['eth_chainId','eth_getBlockByNumber','eth_gasPrice','eth_feeHistory','eth_getBlockByNumber'])
  console.log('MAINNET_GAS_02 origins=2 metered_methods=10 external=0 issued=0')
 }finally{await mf.dispose()}
})
