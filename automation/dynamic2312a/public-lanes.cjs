'use strict'
// Public unsigned challenge of the compiled observation entries. The only
// outbound transport is the host allowlist below. No customer request,
// account input, private Worker, signing binding, wallet or external log.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const {compile}=require('./read-lanes.cjs')
const {make,decimal}=require('../lab/role-oracle.cjs')
const {bounded}=require('../lab/r0-public.cjs')
const {roles}=require('../v5/quorum23.cjs')
const {plans}=require('../v5/runtime234.cjs')
const cost=new Map(Object.entries({metaAndAssetCtxs:20,l2Book:2,candleSnapshot:21,openOrders:20,clearinghouseState:2}))
const reads=new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'])
const log=(...xs)=>process.stdout.write(xs.join(' ')+'\n')
async function run(){
 const network=process.argv[2],test=network==='testnet'
 a.ok(test||network==='mainnet')
 const plan=plans()[network],account=plan.roles.account
 a.equal(plan.chain,test?99801:99901)
 const root=fs.realpathSync(process.argv[3])
 const {capacity,close}=await require('../lab/integrated-native.cjs').start(root,fs.mkdtempSync(path.join(root,'lanes-')))
 const {Miniflare,Response,Log,LogLevel}=require('miniflare')
 const rows=[],workers=[],suffix=test?'_TEST':'',domain=test?'hyperliquid-testnet.xyz':'hyperliquid.xyz'
 const info='HYPER_INFO'+suffix,hyper='HYPER_EVM'+suffix
 const routes=new Map([['https://api.'+domain+'/info',info],['https://rpc.'+domain+'/evm',hyper]])
 const spent={[info]:0,[hyper]:0},stopped=new Set()
 let mf,cutoff
 try{
  for(const role of roles){
   const index=rows.length,name='r'+index
   const ref=make(network,account),pending=new Map(),seen=new Set()
   const row={role,ref,pending,open:0,ack:0,denied:0,sent:0,bad:0,http:0,minutes:new Set(),types:new Set(),methods:new Set()}
   rows.push(row)
   const reject=()=>{row.bad++;return new Response(null,{status:403})}
   const meter=async req=>{
    try{
     const x=await req.json()
     a.ok([info,hyper].includes(x.source)&&req.method==='POST')
     a.equal(x.lane,role)
     if(x.op==='start'){
      a.ok(x.rank===0&&!seen.has(x.id))
      seen.add(x.id)
     }else a.ok(x.op==='release'&&pending.get(x.id)?.source===x.source)
     const r=await capacity.fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify(x)})
     a.equal(r.status,200)
     const y=await r.json()
     if(x.op==='start'){
      if(y.admit===true){pending.set(x.id,x);row.open++}
      else row.denied++
     }else{
      a.equal(y.closed,true)
      pending.delete(x.id);row.ack++
     }
     return Response.json(y)
    }catch{return reject()}
   }
   const outboundService=async req=>{
    try{
     const source=routes.get(req.url)
     a.ok(source&&!stopped.has(source)&&req.method==='POST'&&!req.headers.has('authorization')&&!req.headers.has('cookie'))
     const body=await req.text()
     a.ok(body.length<=524288)
     const b=JSON.parse(body),batch=[].concat(b),units=source===info?cost.get(b.type):batch.length
     if(source===info){
      a.ok(units)
      if(['clearinghouseState','openOrders'].includes(b.type))a.equal(b.user,account)
      if(b.type==='l2Book')a.equal(b.coin,'HYPE')
      if(b.type==='candleSnapshot'){
       const q=b.req
       a.ok(q.coin==='HYPE'&&q.interval==='1m'&&q.endTime+1===Math.floor(Date.now()/60000)*60000)
       a.ok(q.endTime+1-q.startTime===360000||test&&q.endTime+1-q.startTime===900000)
      }
      row.types.add(b.type)
     }else{
      a.ok(units>0&&units<=8&&batch.every(x=>x.jsonrpc==='2.0'&&reads.has(x.method)))
      for(const m of batch)row.methods.add(m.method)
     }
     const permit=[...pending.values()].find(x=>!x.sent&&x.source===source&&x.units===units&&x.weight===batch.length&&!!x.candle===(b.type==='candleSnapshot'))
     a.ok(permit)
     permit.sent=true
     spent[source]+=units
     a.ok(spent[source]<=(source===info?344:32))
     row.sent++
     const signal=AbortSignal.any([cutoff,req.signal,AbortSignal.timeout(7500)])
     const r=await fetch(req.url,{method:'POST',body,headers:{'content-type':'application/json'},signal,credentials:'omit',redirect:'error'})
     const headers={'content-type':'application/json'}
     if(r.headers.has('retry-after'))headers['retry-after']=r.headers.get('retry-after')
     if(!r.ok||r.headers.has('retry-after')){
      stopped.add(source);row.http=r.status
      await r.body?.cancel()
      return new Response(null,{status:r.ok?503:r.status,headers})
     }
     const {data,response}=await bounded(r,source===info?2097152:524288,signal)
     if(b.type==='candleSnapshot'){
      // Project the wider response onto the original window exclusively
      // for the reference checker. Preserve raw bytes for production code.
      b.req.startTime=b.req.endTime+1-360000
      for(const z of data)if(z.t>=b.req.startTime&&z.t<=b.req.endTime){
       a.ok(Number.isSafeInteger(z.n)&&z.n>0&&decimal(z.v)>0n)
       row.minutes.add(z.t)
      }
     }
     ref.capture(source===info?'INFO':'HYPER',b,data)
     return new Response(await response.arrayBuffer(),{status:r.status,headers})
    }catch(e){
     if(/^REFERENCE_[A-Z_]+$/.test(e.message))row.reference=e.message
     return reject()
    }
   }
   const opts={compatibilityDate:'2026-12-26',compatibilityFlags:['nodejs_als']}
   workers.push({...opts,name,modules:[{type:'ESModule',path:name+'.mjs',contents:await compile(network,role)}],
    serviceBindings:{RPC_CAPACITY:meter},outboundService})
   workers.push({...opts,name:'bridge'+index,modules:[{type:'ESModule',path:'b'+index+'.mjs',
    contents:"export default {async fetch(req,env){try{return Response.json(await env.READ.observe())}catch{return new Response(null,{status:409})}}}"}],
    serviceBindings:{READ:{name,entrypoint:'Observation2312A'}},outboundService:reject})
  }
  mf=new Miniflare({host:'127.0.0.1',port:0,unsafeLocalExplorer:false,logRequests:false,log:new Log(LogLevel.NONE),workers})
  const bridges=await Promise.all(rows.map((_,i)=>mf.getWorker('bridge'+i)))
  if(Date.now()%60000>42000)await wait(61000-Date.now()%60000)
  cutoff=AbortSignal.timeout(24000)
  const results=await Promise.allSettled(rows.map(async(row,i)=>{
   await wait({witness:0,reporter:450,verifier:900,reconciler:1550}[row.role])
   const r=await bridges[i].fetch('https://isolated.invalid/')
   a.equal(r.status,200)
   const x=await r.json()
   a.ok(x.scope==='UNSIGNED'&&x.role===row.role&&x.chain===plan.chain&&x.writes===0&&x.maySign===false&&x.certified===0)
   a.ok(Object.values(row.ref.check(x.value,Date.now())).every(Boolean))
   return x.value
  }))
  let ok=0
  for(const [i,row] of rows.entries()){
   const r=results[i]
   const balanced=row.open===row.ack&&row.sent===row.open&&!row.pending.size&&!row.denied&&!row.bad&&!row.http
   let state='UNVERIFIED'
   if(r.status==='fulfilled'&&balanced&&row.types.size===5&&row.methods.size===4&&row.minutes.size===6&&!cutoff.aborted){
    try{
     if(Object.values(row.ref.check(r.value,Date.now())).every(Boolean)){ok++;state='MATCH'}
    }catch{state='REFERENCE_EXPIRED'}
   }else if(row.reference)state=row.reference
   else if(row.http)state='HTTP_'+row.http
   else if(row.denied)state='BUDGET_DENIAL'
   else if(balanced&&row.types.size===5&&row.methods.size===4&&row.minutes.size<6)state='MISSING_INTERVALS'
   log('NATIVE_OBSERVE',network,row.role,state,'R0='+row.open,'SENT='+row.sent,'ACK='+row.ack,'DENY='+row.denied,'INVALID='+row.bad,
       'INFO='+row.types.size,'HYPER='+row.methods.size,'MINUTES='+row.minutes.size)
  }
  log('OBSERVATIONS',network,'MATCH='+ok+'/4','INFO_UNITS='+spent[info],'HYPER_UNITS='+spent[hyper],'PRIVATE=0 CERTIFIED=0')
  if(ok!==4)process.exitCode=1
  else{
   const shot=Object.fromEntries(rows.map((row,i)=>[row.role,results[i].value]))
   const first=shot.witness.t,second=shot.reconciler.t.external
   const at=Date.now()
   const ordered=BigInt(second.height)>BigInt(first.external.height)&&Math.floor(second.time/1000)>Math.floor(first.account.time/1000)
   const agree=Object.values(shot).every(({t,c})=>!t.stale&&c.end===Math.floor(at/60000)*60000&&
    [t.account.position,t.external.position].every(p=>BigInt(p)===BigInt(second.position))&&
    [t.started,t.account.time,t.external.time,t.orders.at,t.book.time,t.context.received].every(ts=>Number.isSafeInteger(ts)&&ts<=at&&at-ts<15000)&&
    ['oracle','mark'].every(k=>{const x=BigInt(t.context[k]),y=BigInt(second[k]);return (x>y?x-y:y-x)*100n<=y}))
   log('COHORT',network,'ORDERED='+Number(ordered),'CONSISTENT='+Number(agree),'UNSIGNED_ONLY')
   if(!ordered||!agree)process.exitCode=1
  }
 }finally{try{if(mf)await mf.dispose()}finally{await close()}}
}
if(require.main===module)run().catch(()=>{log('RUNTIME_STOP');process.exitCode=1})
