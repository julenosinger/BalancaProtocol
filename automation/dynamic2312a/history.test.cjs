'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs')
const {integrate}=require('../infra2312a/build-budget.cjs')
const src=fs.readFileSync(require.resolve('../infra2312a/capacity.mjs'),'utf8')
const decision=new Function(integrate(src).split('export default')[0].replaceAll('export ','')+';return decide')()
const mod=import('./history.mjs')
const user='0x'+'a'.repeat(40),hash='0x'+'1'.repeat(64)
const options=(type='userFunding')=>({type,startTime:10,endTime:20,deadline:Date.now()+12000,signal:new AbortController().signal})
function channel(critical=688,wire=async()=>Response.json([]),mutate){
 const state={busy:[],q:[],starts:[],until:0,errors:0},log=[],io=[]
 const apply=x=>decision(state,x,Date.now(),{critical,review:130,unitsPerMinute:1200,starts:10,slots:2})
 const capacity={async fetch(u,init){
  const x=JSON.parse(init.body)
  const y=apply(x)
  log.push({x,y})
  return Response.json(mutate?.(x,y)??y)
 }}
 const send=async(u,init)=>{
  io.push({u,init})
  a.equal(state.busy.length,1)
  return wire(u,init)
 }
 return {state,log,io,apply,capacity,send}
}
async function reader(shared,archive,authorizeIsolation,network='mainnet'){
 const {historyReader}=await mod
 return historyReader({network,user,shared,archive,authorizeIsolation})
}
test('a 520 cannot borrow the 688 + 130 reserve or trust an alias as an archive',async()=>{
 const m=channel(),h=channel(472)
 await a.rejects((await reader(m))(options()),/HISTORY_NO_HEADROOM/)
 await a.rejects(reader(m,h),/ISOLATION/)
 await a.rejects(reader(m,{...h,capacity:m.capacity},()=>true),/ISOLATION/)
 await a.rejects(reader(m,{...h,send:m.send},()=>true),/ISOLATION/)
 await a.rejects((await reader(m,h,()=>false))(options()),/ISOLATION/)
 a.deepEqual(m.log.map(r=>r.y.why||r.x.op),['NO_HEADROOM','cancel','NO_HEADROOM','cancel'])
 a.equal(m.io.length+h.io.length+h.log.length,0)
})
test('only explicit no-headroom with confirmed cancellation reroutes a 520 to its verified service',async()=>{
 for(const network of ['mainnet','testnet']){
  for(const type of ['userFunding','userNonFundingLedgerUpdates']){
   const row={hash,time:10,delta:{type:type==='userFunding'?'funding':'deposit'}}
   const m=channel(),h=channel(472,async()=>Response.json([row]))
   const opts=options(type)
   const run=await reader(m,h,async x=>x.deadline===opts.deadline&&x.main.capacity===m.capacity&&
    x.secondary.capacity===h.capacity&&x.network===network,network)
   const result=await run(opts)
   a.deepEqual(await result.json(),[row])
   a.equal(result.headers.get('cache-control'),'no-store')
   a.equal(m.io.length+m.state.busy.length+h.state.busy.length,0)
   a.equal(h.io.length,1)
   const {u,init}=h.io[0]
   a.equal(u,network==='mainnet'?'https://api.hyperliquid.xyz/info':'https://api.hyperliquid-testnet.xyz/info')
   a.deepEqual(JSON.parse(init.body),{type,user,startTime:10,endTime:20})
   a.equal(init.credentials,'omit')
   a.deepEqual(h.state.charges.map(x=>[x.units,x.rank]),[[520,3]])
   a.equal(h.log[0].x.id,h.log[1].x.id)
   a.equal(h.log[1].y.closed,true)
  }
 }
})
test('fills stay on the shared meter and require no separate service',async()=>{
 const m=channel(),h=channel(472)
 const run=await reader(m,h,()=>{throw Error('UNEXPECTED')})
 a.deepEqual(await (await run(options('userFillsByTime'))).json(),[])
 a.deepEqual(m.state.charges.map(x=>[x.units,x.rank]),[[120,3]])
 a.equal(h.log.length,0)
})
test('bad page, stale response, provider suspension, transport and lost ACK consume exactly one debit',async()=>{
 const replies=[
  ()=>Response.json({}),
  ()=>Response.json([{time:9,hash,delta:{type:'funding'}}]),
  ()=>Response.json([{time:11,hash,delta:{type:'deposit'}}]),
  ()=>Response.json([],{status:206}),
  ()=>Response.json([],{headers:{'retry-after':'80'}}),
  ()=>Response.json([],{status:429,headers:{'retry-after':'80'}}),
  ()=>Response.json([],{status:503}),
  ()=>{throw Error('TRANSPORT')},
  ()=>Response.json([])
 ]
 for(const wire of replies){
  const m=channel(472,wire,x=>wire===replies.at(-1)&&x.op==='release'?{closed:false}:undefined),h=channel(472)
  await a.rejects((await reader(m,h,()=>true))(options()))
  a.equal(m.io.length,1)
  a.equal(m.state.charges.length,1)
  a.equal(m.state.busy.length+h.log.length,0)
  if(wire===replies[4]||wire===replies[5])a.ok(m.state.until>=Date.now()+70000)
 }
})
test('an unknown cancellation or grant outcome never triggers another route',async()=>{
 for(const op of ['cancel','start']){
  const m=channel(op==='cancel'?688:472,undefined,x=>{
   if(x.op===op){
    if(op==='cancel')return {closed:false}
    throw Error('LOST')
   }
  }),h=channel(472)
  await a.rejects((await reader(m,h,()=>true))(options()))
  a.equal(m.io.length+h.log.length,0)
  if(op==='start')a.equal(m.state.charges.length,1)
 }
})
test('blocked credentials, methods, clock or concurrent use never dispatch extra requests',async()=>{
 const deferred=Promise.withResolvers(),start=Promise.withResolvers()
 const m=channel(472,async()=>{start.resolve();await deferred.promise;return Response.json([])})
 const run=await reader(m)
 const abort=new AbortController()
 abort.abort()
 for(const bad of [{type:'order'},{startTime:21},{endTime:Date.now()+100000},
   {deadline:Date.now()+126000},{deadline:1},{signal:abort.signal}])
  await a.rejects(run({...options(),...bad}))
 const first=run(options())
 await start.promise
 try{await a.rejects(run(options()),/BUSY/)}finally{deferred.resolve()}
 a.equal((await first).status,200)
 a.equal(m.io.length,1)
})
test('caller cancellation while isolation is checked cannot switch channels',async()=>{
 const abort=new AbortController(),m=channel(),h=channel(472)
 const run=await reader(m,h,()=>{abort.abort();return true})
 await a.rejects(run({...options(),signal:abort.signal}),e=>e.name==='AbortError')
 a.equal(m.io.length+h.log.length,0)
})
test('a saturated ordinary minute preserves two critical waves plus review and will not retry past deadline',async t=>{
 let now=Date.now()
 t.mock.method(Date,'now',()=>now)
 const m=channel(),h=channel(472),run=await reader(m,h,()=>true)
 const use=(units,rank,i)=>{
  now+=180
  const x={op:'start',units,weight:1,candle:units===21,rank,id:crypto.randomUUID(),source:i%2?'HYPER_INFO_TEST':'HYPER_INFO'}
  a.equal(m.apply(x).admit,true)
  a.equal(m.apply({...x,op:'release'}).closed,true)
 }
 for(let i=0;i<3;i++)await run(options('userFillsByTime'))
 await a.rejects(run(options('userFillsByTime')),/BUSY/)
 a.equal(m.state.deferred.length,0)
 for(let i=0;i<8;i++)for(const u of [20,2,2,20,21,21])use(u,0,i)
 for(const u of [20,20,20,20,20,20,2,2,2,2,2])use(u,1,0)
 a.equal(m.state.charges.reduce((n,x)=>n+x.units,0),1178)
 a.equal(h.log.length,0)
})
