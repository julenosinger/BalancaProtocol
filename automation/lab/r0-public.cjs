'use strict'
// Historical unsigned preflight only. Never construct a wallet, authorization,
// journal, signature, transaction, quote offer or write interface.
const {AsyncLocalStorage}=require('node:async_hooks')
const {setTimeout:wait}=require('node:timers/promises')
const O=require('../v5/operations232.cjs'),Q=require('../v5/quorum23.cjs')
const M=require('../v5/manual234a.cjs'),S=require('../v5/state23.cjs')
const P=require('../v5/private23.cjs'),D=require('../v5/failure235.cjs')
const C=require('../chain.cjs'),{profiles}=require('../networks.cjs')
const plans=require('../v5/runtime234.cjs').plans()
const log=(...args)=>process.stdout.write(args.join(' ')+'\n')
const check=ok=>{if(!ok)throw Error('SCOPE')}
const cost=new Map(Object.entries({metaAndAssetCtxs:20,l2Book:2,candleSnapshot:21,openOrders:20,clearinghouseState:2}))
const methods=new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'])
const {make}=require('./role-oracle.cjs')
const origin=url=>new URL(url).href
const role=new AsyncLocalStorage(),request=globalThis.fetch
if(require.main===module)for(const k of ['log','warn','info','debug','error'])console[k]=()=>{}
function risk(s,samples){
 const abs=x=>x<0n?-x:x
 const a=samples.witness.t.account,b=samples.reconciler.t.external
 const position=BigInt(b.position),now=BigInt(s.economicExposure)+position
 check(position===BigInt(a.position))
 const deficit=[a,b].some(v=>BigInt(v.free)<BigInt(s.minMargin))
 const positionLimit=abs(position)>BigInt(s.maxPosition)
 const residualLimit=abs(now)>BigInt(s.maxResidual)
 const reduction=delta=>abs(now+delta)<abs(now)&&now*(now+delta)>=0n
 return {deficit,positionLimit,residualLimit,reduceBuy:reduction(-500000000000000n),reduceSell:reduction(500000000000000n)}
}
// Global within this public process only. One serial workflow, two Info
// permits, and rolling accounting for every method inside an RPC envelope.
function rolling(clock=Date.now,pause=wait){
 const ledgers=new Map()
 return async (host,n,signal)=>{
   const cap=host==='INFO'?10:8
   check(Number.isSafeInteger(n)&&n>0&&n<=cap)
   if(!ledgers.has(host))ledgers.set(host,[])
   const times=ledgers.get(host)
   for(;;){
     signal.throwIfAborted()
     const now=clock()
     while(times.length&&times[0]<=now-1000)times.shift()
     if(times.length+n<=cap){
       for(let i=0;i<n;i++)times.push(now)
       return
     }
     await pause(Math.max(1,1000+times[times.length+n-cap-1]-now),undefined,{signal})
   }
 }
}
function infoQueue(pause=wait){
 const list=[]
 let active=0
 function next(){
   while(active<2&&list.length){
     const item=list.shift()
     if(item.signal.aborted){item.no(Error('ABORTED'));continue}
     active++
     Promise.resolve().then(item.job).then(item.yes,item.no).finally(async()=>{
       await pause(240)
       active--;next()
     })
   }
 }
 return (job,signal,candle)=>new Promise((yes,no)=>{
   check(list.length<24)
   list.push({job,signal,yes,no,candle})
   list.sort((a,b)=>Number(b.candle)-Number(a.candle))
   next()
 })
}
async function bounded(r,limit,signal){
 const parts=[]
 let length=0
 for await(const bytes of r.body){
   signal.throwIfAborted()
   length+=bytes.length
   check(length<=limit)
   parts.push(bytes)
 }
 const raw=Buffer.concat(parts)
 return {data:JSON.parse(raw),response:new Response(raw,{status:r.status,headers:r.headers})}
}
// Only before creating a challenge. No renewal of consent, signed content
// or age of the other observations. Never mix rows from different windows.
async function refresh(samples,read,verify,clock=Date.now){
 const boundary=()=>Math.floor(clock()/60000)*60000
 const end=boundary(),roles=Q.roles
 const due=roles.filter(k=>samples[k].c.end!==end)
 if(!due.length)return 0
 if(!due.every(k=>samples[k].c.end===end-60000))throw Error('STALE_CANDLES')
 const all=await Promise.allSettled(due.map(k=>read(k)))
 const failed=all.find(x=>x.status==='rejected')
 if(failed)throw failed.reason
 const updates=Object.fromEntries(due.map((k,i)=>[k,all[i].value]))
 for(const k of roles){
   const t=samples[k].t,c=Object.hasOwn(updates,k)?updates[k]:samples[k].c
   if(!c||c.count!==6||c.end!==end||c.key!==t.key||boundary()!==end)throw Error('STALE_CANDLES')
   if(![t.started,t.context.received,t.book.time,t.account.time,t.orders.at,t.external.time].every(
      n=>Number.isSafeInteger(n)&&n<=clock()&&clock()-n<15000))throw Error('STALE_SOURCE')
   if(verify(k,{t,c})!==true)throw Error('INVALID_PROOF')
 }
 if(boundary()!==end)throw Error('CANDLE_ROLLOVER')
 for(const k of due)samples[k]={...samples[k],c:updates[k]}
 return due.length
}
async function collect(network){
 const p=plans[network],trader=p.roles.treasury,cp=require('../v5/releases234.cjs').pinned(p.chain,p).finalized
 const spec=profiles[network]
 const hosts=new Map([[origin(spec.network.infoURL),'INFO'],[origin(spec.hyper.rpcURL),'HYPER'],[origin(spec.network.rpcURL),'KINETIQ']])
 if(p.chain===99901){
   hosts.set(origin('https://elysium-rpc.publicnode.com'),'PUBLICNODE')
   hosts.set(origin('https://elysium.drpc.org'),'DRPC')
 }
 const deadline=AbortSignal.timeout(25000),closed=new Set(),calls=new Map(),delays=new Map(),failures=new Map()
 const counters=Object.fromEntries(Q.roles.map(k=>[k,{info:0,hyper:0,complete:false}]))
 const limits={INFO:390,HYPER:46,PUBLICNODE:115,DRPC:10,KINETIQ:115}
 const start=rolling(),info=infoQueue()
 let breach=false,referenceError=false
 console.warn=msg=>{
   try{
     const e=JSON.parse(msg)
     const safe=['TIMEOUT','RPC_THROTTLED','INFO_FAILED','INCOMPLETE_CANDLES','BAD_CANDLES','CONFLICTING_CANDLES','CANDLE_ROLLOVER','SOURCE_ERROR']
     if(e.event==='candle238'&&Q.roles.includes(e.role)&&safe.includes(e.status))log('CANDLE',network,e.role,e.status)
   }catch{}
 }
 const guard=ok=>{if(!ok){breach=true;check(false)}}
 globalThis.fetch=async (url,opts)=>{
   const href=origin(url),host=hosts.get(href),{k,ref}=role.getStore()||{},who=counters[k]
   guard(host&&opts.method==='POST'&&typeof opts.body==='string')
   const body=JSON.parse(opts.body),batch=[].concat(body)
   if(host==='INFO'){
      guard(who&&cost.has(body.type))
      if(['clearinghouseState','openOrders'].includes(body.type))guard(body.user===p.roles.account)
      if(body.type==='l2Book')guard(body.coin==='HYPE')
      if(body.type==='candleSnapshot')guard(body.req.coin==='HYPE'&&body.req.interval==='1m'&&
          Number.isSafeInteger(body.req.endTime)&&(body.req.endTime+1)%60000===0&&body.req.startTime===body.req.endTime+1-360000)
   }else guard(batch.length&&new Set(batch.map(x=>x.id)).size===batch.length&&batch.every(x=>x.jsonrpc==='2.0'&&
       (typeof x.id==='string'||Number.isSafeInteger(x.id))&&methods.has(x.method)&&
       (x.method!=='eth_getBlockByNumber'||x.params[1]===false)))
   const weight=host==='INFO'?cost.get(body.type):batch.length
   const signal=AbortSignal.any([deadline,...(opts.signal?[opts.signal]:[])])
   const job=async()=>{
     signal.throwIfAborted()
     check(!closed.has(host))
     await start(host,batch.length,signal)
     signal.throwIfAborted()
     check(!closed.has(host))
     const used=(calls.get(host)||0)+weight
     if(used>limits[host]){closed.add(host);failures.set(host,'LAB_LIMIT');check(false)}
     calls.set(host,used)
     if(who&&host==='INFO')who.info++
     if(who&&host==='HYPER')who.hyper+=weight
     try{
       let data,r=await request(href,{method:'POST',body:opts.body,headers:{'content-type':'application/json'},redirect:'error',credentials:'omit',signal})
       if(r.ok&&who&&['INFO','HYPER'].includes(host)){
         const copy=await bounded(r,host==='INFO'?2097152:524288,signal)
         data=copy.data;r=copy.response
         try{ref.capture(host,body,data)}
         catch{referenceError=true;log('REFERENCE_CAPTURE_ERROR',network,k,host)}
       }
       if(r.ok&&host==='INFO'&&body.type==='candleSnapshot'){
         try{
           const rows=data,times=new Set()
           for(const row of rows)if(Number.isSafeInteger(row.t)&&row.t>=body.req.startTime&&row.t<=body.req.endTime&&row.t%60000===0)times.add(row.t)
           log('CLOSED_MINUTES',network,k,times.size,Math.floor(Date.now()/60000)*60000===body.req.endTime+1?'SAME':'ROLLOVER')
         }catch{log('CLOSED_MINUTES',network,k,'INVALID')}
       }
       if(!r.ok){
         failures.set(host,'HTTP_'+r.status)
         if([401,403,429,503].includes(r.status)||r.headers.has('retry-after'))closed.add(host)
       }
       return r
     }catch(e){failures.set(host,signal.aborted?'ABORTED':'TRANSPORT');throw e}
   }
   if(host==='INFO')return info(job,signal,body.type==='candleSnapshot')
   const pending=(delays.get(host)||Promise.resolve()).then(job)
   delays.set(host,pending.catch(()=>{}).then(()=>wait(130)))
   return pending
 }
 const refs={},samples={},services=Object.fromEntries(Q.roles.map(k=>[k,{observe:()=>role.run({k,ref:make(network,p.roles.account)},async()=>{
   refs[k]=role.getStore().ref
   const {t,c}=await S.collect(p,true,k)
   const missing=['external','orders','account','book','context'].filter(n=>!t[n])
   if(!c||c.count!==6)missing.push('CANDLES')
   if(missing.length)log('MISSING',network,k,...missing)
   counters[k].complete=missing.length===0
   if(!missing.length){
     try{
       const flags=role.getStore().ref.check({t,c},Date.now())
       log('REFERENCE_CHECK',network,k,...Object.entries(flags).map(([id,b])=>id+'='+b))
       if(!Object.values(flags).every(Boolean))referenceError=true
     }catch(e){
       const code=/^REFERENCE_[A-Z_]{1,16}$/.test(e?.message)?e.message:'REFERENCE_STRUCTURE'
       log('REFERENCE_STOP',network,k,code)
       referenceError=true
     }
   }
   return Q.copy({t,c})
 })}]))
 let phase='evidence',both=0
 try{
   const s=await O.collectState(Q.roles,services,{purpose:'SWAP_ATOMIC'},samples,wait,()=>M.state(p,cp,trader),true,true)
   const block=s.block
   check(!breach&&s.verified)
   if(!Q.roles.every(k=>counters[k].complete&&counters[k].info>=5&&counters[k].hyper>=4))throw Error('EVIDENCE_UNAVAILABLE')
   phase='anchor'
   const g={finalized_hash:cp.hash,finalized_number:'0x'+cp.height.toString(16)}
   const anchor=async()=>{
     const signal=AbortSignal.timeout(7200)
     check(await P.anchors({...C.clients(signal,undefined,p.network),live235:true,direct:M.direct(p,true,signal)},p,block,samples,g))
   }
   await anchor()
   if(referenceError)throw Error('INVALID_PROOF')
   const due=Q.roles.filter(k=>samples[k].c.end!==Math.floor(Date.now()/60000)*60000)
   if(due.length){
     phase='evidence'
     log('ROLLOVER_BEFORE_ASSEMBLY',network,due.length)
     const n=await refresh(samples,k=>role.run({k,ref:refs[k]},()=>require('../live.cjs').candles(network,fetch)),
       (k,row)=>Object.values(refs[k].check(row,Date.now())).every(Boolean))
     if(breach||referenceError)throw Error('INVALID_PROOF')
     log('NEW_WINDOWS',network,n)
     phase='anchor'
     await anchor()
   }
   phase='assembly'
   if(!Q.roles.every(k=>samples[k].c.end===Math.floor(Date.now()/60000)*60000))throw Error('STALE_CANDLES')
   const riskFlags=risk(s,samples)
   log('POSITION_CHECK',network,...Object.entries(riskFlags).map(([k,b])=>k+'='+b))
   for(const buy of [true,false]){
     // This challenge is scoped by the original verify235 entrypoint. No order
     // uses the probe bounds and no user amount or execution right is inferred.
     const v={purpose:'SWAP_ATOMIC',trader,buy,size:'500000000000000',minOut:'1',maxIn:String((1n<<128n)-1n),
       revision:String(s.revision),sequence:String(BigInt(s.sequence)+1n),nonce:String(s.nonce),end:Date.now()+30000}
     try{
       // Verify source age and interval a final time at use, including when
       // no renewal was needed. The raw observations never cross roles.
       const now=Date.now()
       for(const k of Q.roles){
         if(samples[k].c.end!==Math.floor(now/60000)*60000)throw Error('STALE_CANDLES')
         if(!Object.values(refs[k].check(samples[k],now)).every(Boolean))throw Error('INVALID_PROOF')
       }
       const d=O.derive(p,v,s,samples,block,Date.now())
       const digests=Q.roles.map(k=>d.typed[k].digest)
       check(!breach&&d.maySign===false&&d.writes===0&&new Set(digests).size===4&&digests.every(x=>/^0x[0-9a-f]{64}$/.test(x)))
       log('DERIVE',network,buy?'BUY':'SELL','UNSIGNED');both++
     }catch(e){log('DERIVE',network,buy?'BUY':'SELL',D.failure(e,'coordinator',phase).error)}
   }
 }catch(e){const x=D.failure(e,'coordinator',phase);log('STOP_R0',network,x.stage,x.role,x.error)}
 finally{
   await Promise.allSettled([...delays.values()])
   for(const [k,v] of Object.entries(counters))log('READ_SET',network,k,v.info,v.hyper,+v.complete)
   for(const [host,n] of calls)log('READ_UNITS',network,host,n,failures.get(host)||'NO_HTTP_FAILURE')
   log('PUBLIC_ONLY',network,'SIDES='+both,'SCOPE_BREACH='+breach,'CERTIFIED=0')
   if(both!==2||breach||failures.size||referenceError)process.exitCode=1
 }
}
module.exports={risk,rolling,infoQueue,bounded,refresh}
if(require.main===module){
 const network=process.argv[2]
 check(['mainnet','testnet'].includes(network))
 // An explicit challenge across a real minute boundary. No adjusted clock.
 const offset=network==='mainnet'&&process.argv[3]==='boundary'?(56500-Date.now()%60000+60000)%60000:0
 wait(offset).then(()=>collect(network)).catch(()=>{log('STOP_SETUP');process.exitCode=1})
}
