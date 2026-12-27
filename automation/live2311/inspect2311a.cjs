'use strict'
const {pathToFileURL}=require('node:url'),a=require('node:assert/strict')
const origin='https://prommx-2311a-preview.julenosinger.workers.dev'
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
 a.equal((await get('/')).status,302)
 const page=await get('/?v5=99901')
 a.equal(hits.length,0,'page loads must not reserve an executor slot')
 a.equal(page.status,200);a.match(await page.text(),/capitalPair/)
 const js=await (await get('/vault/forge-reader.js')).text()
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
})().catch(e=>{console.error(e.message.slice(0,180),e.stack.split('\n').find(l=>l.includes('inspect2311a.cjs')));process.exitCode=1})
