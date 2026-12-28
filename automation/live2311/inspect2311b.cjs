'use strict'
const {pathToFileURL}=require('node:url'),a=require('node:assert/strict')
const origin='https://prommx-2311b-preview.julenosinger.workers.dev'
;(async()=>{
 let seq=0,app
 const reset=async()=>{app=(await import(pathToFileURL(process.argv[2])+'?test='+seq++)).default}
 await reset()
 const fixture=()=>{
  const at=Date.now(),until=at+8500
  return {secretMarker:'never',chain:99901,units:['1200000','980000'],price:'507000000',at,until,
   router:'0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633',executorFees:['700000000000000','53900'],
   frame:{at,until,chain:99901,market:'0xC80648b76312C2F0D8867811e0a4488F6CA001F6',height:100,hash:'0x'+'a'.repeat(64),
   plan:'0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68',
   state:{target:'40000000000000000',whype:'10000000000000000',usdc:'700000',economicExposure:'10000000000000000',maxSize:'5000000000000000'},
   feed:{mark:'70000000',oracle:'70000000',depth:'1000000000000000000',spread:'1',volatility:'1',slippage:'1',time:String(Math.floor(at/1000)),funding:'0'}}}
 }
 const hits=[]
 const env={EXECUTOR:{async fetch(url,o){
  hits.push([url,o?.method||'GET'])
  return Response.json(fixture())
 }}}
 const get=(u,opts)=>app.fetch(new Request(origin+u,opts),env,{waitUntil:()=>{}})
 const root=await get('/')
 a.equal(root.status,200)
 a.equal(root.headers.get('location'),null)
 a.match(await root.text(),/capitalPair/)
 const page=await get('/?v5=99901')
 a.equal(hits.length,0,'page loads must not reserve an executor slot')
 a.equal(page.status,200);a.match(await page.text(),/capitalPair/)
 const bundle=await get('/vault/forge-reader.js')
 a.equal(bundle.status,200)
 a.equal(bundle.headers.get('X-Prommx-Release'),'2311B.2')
 a.equal(root.headers.get('X-Prommx-Release'),null)
 a.equal((await get('/vault/forge-reader.js',{method:'HEAD'})).headers.get('X-Prommx-Release'),null)
 a.equal((await get('/vault/quote-start2311.js')).headers.get('X-Prommx-Release'),null)
 const js=await bundle.text()
 a(js.includes(origin));a(js.includes('capitalBase')||js.includes('capitalPair'))
 a.equal((await app.fetch(new Request('https://prommx-swap.julenosinger.workers.dev/intent/fees'),env)).status,404)
 a.equal((await get('/intent',{method:'POST',body:'{}'})).status,403)
 a.equal((await get('/intent/fees',{method:'POST'})).status,404)
 a.equal((await get('/intent/fees?bypass=1')).status,404)
 a.equal((await get('/intent/activity/invalid')).status,404)
 a.match(await (await get("/vault/quote-start2311.js")).text(),/prommxEarly2311/)
 a(js.includes("lpPool2311"))
 const batch=await Promise.all(Array.from({length:100},()=>get("/intent/fees")))
 a(batch.every(r=>r.ok));a.equal((await get("/api/intent/status").then(r=>r.json())).execution,true);a.equal(hits.length,1)
 const fees=await (await get('/intent/fees')).json()
 a.deepEqual(fees.gasEstimateWei,['608400000000000','496860000000000'])
 a(!('secretMarker' in fees)&&!('price' in fees)&&!('units' in fees))
 a(hits.every(([url,m])=>m==='GET'&&url==='https://private.invalid/intent/fees'))
 console.log('SCOPE2311 PASS',hits.length)
 await reset()
 const seen=[]
 let status=409,reason='SOURCE_IDENTITY'
 env.EXECUTOR.fetch=async(url,o)=>{
  seen.push([url,o?.method||'GET'])
  return Response.json({error:reason,secretMarker:'never'},{status})
 }
 const failed=await get('/intent/fees')
 a.equal(failed.status,409);a.deepEqual(await failed.json(),{error:'INCONSISTENT'})
 a.equal(seen.length,1)
 await reset()
 reason='STATE_CHANGED'
 a.equal((await get('/api/intent/status').then(r=>r.json())).execution,false)
 a.equal(seen.length,3)
 await reset()
 status=429
 a.equal((await get('/intent/fees')).status,429);a.equal(seen.length,4)
 status=409
 const post=await get('/intent',{method:'POST',headers:{origin,'content-type':'application/json','content-length':'2'},body:'{}'})
 a.equal(post.status,409)
 a.deepEqual(seen.slice(4),[['https://private.invalid/intent','POST']])
 await reset()
 let n=0
 env.EXECUTOR.fetch=async()=>++n===1?Response.json({error:'STATE_CHANGED'},{status:409}):Response.json(fixture())
 a.equal((await get('/intent/fees')).status,200)
 a.equal(n,2)
 await reset()
 env.EXECUTOR.fetch=async()=>Response.json({...fixture(),until:Date.now()-1})
 a.equal((await get('/api/intent/status').then(r=>r.json())).execution,false)
 for(const error of ['WRONG_CHAIN','UNKNOWN','REORG','INVALID_SIGNATURE']){
  await reset()
  let attempts=0
  env.EXECUTOR.fetch=async()=>{attempts++;return Response.json({error},{status:409})}
  a.equal((await get('/intent/fees')).status,409);a.equal(attempts,1)
 }
 for(const mutate of [v=>v.until=Date.now()-1,v=>v.frame.feed.time='1',v=>v.chain=99801,v=>v.frame.hash='',v=>v.executorFees[1]='80001',v=>v.frame.feed.mark='1']){
  await reset()
  const value=fixture();mutate(value)
  env.EXECUTOR.fetch=async()=>Response.json(value)
  a.equal((await get('/intent/fees')).status,409)
 }
 await reset()
 env.EXECUTOR.fetch=async()=>Response.json({error:'RPC_THROTTLED',secretMarker:'never'},{status:409})
 a.deepEqual(await get('/intent/fees').then(x=>x.json()),{error:'THROTTLED'})
 a.equal((await get('/intent/fees')).status,429)
 console.log('RETRY2311 PASS read-only, single POST, 429, conflict, recovery')
 // Recover an otherwise well-formed frame delivered at the renewal boundary.
 await reset()
 let reads=0
 const short=()=>{const v=fixture();v.until=v.frame.until=v.at+1250;return v}
 env.EXECUTOR.fetch=async()=>Response.json(++reads===1?short():fixture())
 const renewed=await get('/intent/fees')
 a(renewed.ok);a.equal(renewed.headers.get('X-Quote-Source'),'recovered')
 a.equal(reads,2)
 await reset()
 reads=0
 env.EXECUTOR.fetch=async()=>{
  if(++reads===1)return Response.json(short())
  const v=fixture()
  v.frame.height--
  return Response.json(v)
 }
 a.equal((await get('/intent/fees')).status,409)
 a.equal(reads,2)
 await reset()
 const pool='/api/v5/pool?network=mainnet',live='/api/v5/live?network=mainnet'
 const fixed='https://prommx-237-preview.julenosinger.workers.dev'
 const sample=path=>{
  const time=Date.now(),meta={chain:99901,network:'mainnet',writes:0,maySign:false,planHash:fixture().frame.plan}
  const amm=fixture().frame.market,account='0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF'
  const mandate='0xaD83788CcAE7A419D91CF4D3b76073641f0E571E'
  return path===pool?{...meta,row:{stamp:time,height:32500123,hash:fixture().frame.hash,
   chain:99901,account,address:amm,paused:false,state:{amm,account,paused:false,roleEpoch:'1',epoch:'1',
   maxSize:'5000000000000000',target:'40000000000000000',hedgeMandate:mandate,mandate}}}:
   {...meta,tape:{started:time,completed:time,key:'mainnet',chain:99901,coin:'HYPE',index:159,
   context:{received:time},book:{time,bids:[{}],asks:[{}]},errors:{}}}
 }
 const cache={'Cache-Control':'public, max-age=4'}
 const publicCalls=[]
 env.PUBLIC_READ={fetch:async request=>{
  const dest=request.url.slice(fixed.length)
  a([pool,live].includes(dest));a.equal(request.url,fixed+dest);a.equal(request.method,'GET')
  for(const h of ['cookie','authorization','x-identity'])a.equal(request.headers.get(h),null)
  publicCalls.push(dest)
  await new Promise(r=>setTimeout(r,45))
  return Response.json(sample(dest),{headers:cache})
 }}
 const shared=await Promise.all(Array.from({length:80},(_,i)=>get(i%2?live:pool,
  {headers:{cookie:'test-only','x-identity':'ignored',authorization:'not-a-credential'}})))
 a(shared.every(r=>r.ok));a.equal(publicCalls.length,2)
 a(shared.some(r=>r.headers.get('X-Market-Source')==='joined'))
 for(const path of [pool,live]){
  const hit=await get(path)
  a.equal(hit.headers.get('X-Market-Source'),'memory')
  a.equal(hit.headers.get('Cache-Control'),'no-store')
  const v=await hit.json()
  a.equal(v.chain,99901);a(path===pool?!!v.row:!!v.tape)
 }
 a.equal(publicCalls.length,2)
 const settings={method:'POST',headers:{origin,'content-type':'application/json','content-length':'2'},body:'{}'}
 let settlements=0
 env.EXECUTOR.fetch=async(url,o)=>{
  a.equal(o.method,'POST');settlements++
  return Response.json({error:'STATE_CHANGED'},{status:409})
 }
 a.equal((await get('/intent',settings)).status,409)
 a.equal(settlements,1)
 a.equal((await get(pool)).headers.get('X-Market-Source'),'upstream')
 a.equal(publicCalls.length,3)
 const abandoned=get(live)
 a.equal((await get('/intent',settings)).status,409)
 a.equal((await abandoned).status,503)
 a.equal((await get(live)).headers.get('X-Market-Source'),'upstream')
 a.equal(settlements,2)
 console.log('PUBLIC2311B PASS 80 overlapping GETs, one per source, no cross-wallet headers, write invalidation')
 for(const [path,change,extra] of [
  [pool,v=>{v.row.stamp-=16000},{}],[live,v=>{v.tape.errors.book='TIMEOUT'},{}],
  [live,v=>{v.tape.context.received-=16000},{}],[pool,v=>v,{Age:'6'}],
  [pool,v=>v,{'Cache-Control':'no-store'}],[live,v=>v,{'Cache-Control':'private, max-age=4'}]
 ]){
  await reset()
  let calls=0
  env.PUBLIC_READ.fetch=async()=>{
   calls++
   const v=sample(path);change(v)
   return Response.json(v,{headers:{...cache,...extra}})
  }
  await get(path);await get(path)
  a.equal(calls,2)
 }
 for(const statusCode of [409,429,503]){
  await reset()
  let calls=0
  env.PUBLIC_READ.fetch=async()=>{
   calls++
   return Response.json({secretMarker:'no'},{status:statusCode,headers:{'Retry-After':'7'}})
  }
  for(let i=0;i<2;i++){
   const r=await get(live)
   a.equal(r.status,statusCode)
   a.equal(r.headers.get('Retry-After'),'7')
   a.deepEqual(await r.json(),{error:'SOURCE_UNAVAILABLE'})
  }
  a.equal(calls,1)
 }
 for(const change of [v=>v.chain=99801,v=>v.planHash='wrong',v=>v.maySign=true,v=>v.writes=1]){
  await reset()
  env.PUBLIC_READ.fetch=async()=>{
   const v=sample(pool);change(v)
   return Response.json(v,{headers:cache})
  }
  a.equal((await get(pool)).status,503)
 }
 const partial=()=>{
  const v=sample(live),t=v.tape,user='0x9dfF4dD62158C4ff7783bee5c0819bAb117a37aF'
  const mark='70000000000000000000',oracle=mark,time=t.started
  t.errors={fills:'RPC_THROTTLED'}
  t.account={time,user,position:'0',free:'1'}
  t.orders={user,at:time,all:0,hype:0}
  t.external={time,account:user,index:159,chain:999,hash:fixture().frame.hash,mark,oracle}
  t.context={received:time,index:159,szDecimals:2,mark,oracle,issues:[]}
  t.book={time,bids:[{price:'69',size:'1'}],asks:[{price:'71',size:'1'}]}
  return v
 }
 for(const [allowed,change,extra] of [
  [true,()=>{},{}],[true,t=>{delete t.orders;t.errors.orders='INFO_FAILED'},{}],
  [false,t=>t.errors.book='TIMEOUT',{}],[false,t=>t.errors.external='RPC_UNAVAILABLE',{}],
  [false,t=>t.errors.fills='SOURCE_IDENTITY',{}],[false,t=>t.context.issues.push('mark'),{}],
  [false,t=>t.external.account='wrong',{}],[false,t=>t.started-=10000,{}],
  [false,t=>t.book.asks[0].price='68',{}],[false,t=>t.book.time-=16000,{}],
  [false,()=>{},{Age:'4'}],[false,()=>{},{'Cache-Control':'private, max-age=4'}],
  [false,()=>{},{'Cache-Control':'no-store'}],[false,()=>{},{'Set-Cookie':'discard=true'}]
 ]){
  await reset()
  let calls=0
  env.PUBLIC_READ.fetch=async()=>{
   calls++
   const v=partial();change(v.tape)
   return Response.json(v,{headers:{...cache,...extra}})
  }
  const leader=get(live),followers=Array.from({length:9},()=>get(live))
  const original=await leader
  a.equal(original.status,200)
  const payload=await original.text()
  for(const client of await Promise.all(followers)){
   a.equal(client.status,allowed?200:503)
   if(allowed){
    a.equal(client.headers.get('X-Market-Source'),'overlap')
    a.equal(client.headers.get('Cache-Control'),'no-store')
    a.equal(await client.text(),payload)
   }
  }
  a.equal(calls,1)
  await get(live)
  a.equal(calls,2,'partial response must not be cached for subsequent GETs')
 }
 await reset()
 env.PUBLIC_READ.fetch=async()=>Response.json(partial(),{headers:cache})
 const first=get(live),waiting=get(live)
 a.equal((await first).status,200)
 a.equal((await get('/intent',settings)).status,409)
 a.equal((await waiting).status,503)
 a.equal(settlements,3)
 console.log('OVERLAP2311B PASS ancillary errors preserved, revocation, no reuse after completion')
 console.log('MARKET2311B PASS age, scope, expiry, Retry-After, strict chain and release')
})().catch(e=>{console.error(e.message.slice(0,180),e.stack.split('\n').find(l=>l.includes('inspect2311b.cjs')));process.exitCode=1})
