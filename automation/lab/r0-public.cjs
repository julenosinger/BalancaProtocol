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
const origin=url=>new URL(url).href
const role=new AsyncLocalStorage(),request=globalThis.fetch
for(const k of ['log','warn','info','debug','error'])console[k]=()=>{}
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
 let breach=false
 const guard=ok=>{if(!ok){breach=true;check(false)}}
 globalThis.fetch=async (url,opts)=>{
   const href=origin(url),host=hosts.get(href),k=role.getStore(),who=counters[k]
   guard(host&&opts.method==='POST'&&typeof opts.body==='string')
   const body=JSON.parse(opts.body),batch=[].concat(body)
   if(host==='INFO'){
      guard(who&&cost.has(body.type))
      if(['clearinghouseState','openOrders'].includes(body.type))guard(body.user===p.roles.account)
      if(body.type==='l2Book')guard(body.coin==='HYPE')
      if(body.type==='candleSnapshot')guard(body.req.coin==='HYPE'&&body.req.interval==='1m')
   }else guard(batch.length&&batch.every(x=>methods.has(x.method)&&
       (x.method!=='eth_getBlockByNumber'||x.params[1]===false)))
   const weight=host==='INFO'?cost.get(body.type):batch.length
   const signal=AbortSignal.any([deadline,...(opts.signal?[opts.signal]:[])])
   const job=async()=>{
     signal.throwIfAborted()
     check(!closed.has(host))
     const used=(calls.get(host)||0)+weight
     if(used>limits[host]){closed.add(host);failures.set(host,'LAB_LIMIT');check(false)}
     calls.set(host,used)
     if(who&&host==='INFO')who.info++
     if(who&&host==='HYPER')who.hyper+=weight
     try{
       const r=await request(href,{method:'POST',body:opts.body,headers:{'content-type':'application/json'},redirect:'error',credentials:'omit',signal})
       if(!r.ok){
         failures.set(host,'HTTP_'+r.status)
         if([401,403,429,503].includes(r.status)||r.headers.has('retry-after'))closed.add(host)
       }
       return r
     }catch(e){failures.set(host,signal.aborted?'ABORTED':'TRANSPORT');throw e}
   }
   const pending=(delays.get(host)||Promise.resolve()).then(job)
   delays.set(host,pending.catch(()=>{}).then(()=>wait(['INFO','HYPER'].includes(host)?120:65)))
   return pending
 }
 const samples={},services=Object.fromEntries(Q.roles.map(k=>[k,{observe:()=>role.run(k,async()=>{
   const {t,c}=await S.collect(p,true,k)
   counters[k].complete=!!(t.external&&t.orders&&t.account&&t.book&&c)
   return Q.copy({t,c})
 })}]))
 let phase='evidence',both=0
 try{
   const s=await O.collectState(Q.roles,services,{purpose:'SWAP_ATOMIC'},samples,wait,()=>M.state(p,cp,trader),true,true)
   const block=s.block
   check(!breach&&s.verified&&Q.roles.every(k=>counters[k].complete&&counters[k].info>=5&&counters[k].hyper>=4))
   phase='anchor'
   const signal=AbortSignal.timeout(7200)
   const g={finalized_hash:cp.hash,finalized_number:'0x'+cp.height.toString(16)}
   check(await P.anchors({...C.clients(signal,undefined,p.network),live235:true,direct:M.direct(p,true,signal)},p,block,samples,g))
   phase='assembly'
   for(const buy of [true,false]){
     // This challenge is scoped by the original verify235 entrypoint. No order
     // uses the probe bounds and no user amount or execution right is inferred.
     const v={purpose:'SWAP_ATOMIC',trader,buy,size:'500000000000000',minOut:'1',maxIn:String((1n<<128n)-1n),
       revision:String(s.revision),sequence:String(BigInt(s.sequence)+1n),nonce:String(s.nonce),end:Date.now()+30000}
     try{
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
   if(both!==2||breach||failures.size)process.exitCode=1
 }
}
if(require.main===module){
 const network=process.argv[2]
 check(['mainnet','testnet'].includes(network))
 collect(network).catch(()=>{log('STOP_SETUP');process.exitCode=1})
}
