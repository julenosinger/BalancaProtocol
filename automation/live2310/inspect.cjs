'use strict'
const {pathToFileURL}=require('node:url'),a=require('node:assert/strict')
const origin='https://prommx-2310-preview.julenosinger.workers.dev'
;(async()=>{
 const app=(await import(pathToFileURL(process.argv[2]))).default
 const hits=[]
 const env={EXECUTOR:{async fetch(url,o){
  hits.push([url,o?.method||'GET'])
  return Response.json({secretMarker:'never',chain:99901,units:['1200000','980000'],price:'507000000',frame:{state:{},feed:{}}})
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
 const fees=await (await get('/intent/fees')).json()
 a.deepEqual(fees.gasEstimateWei,['608400000000000','496860000000000'])
 a(!('secretMarker' in fees)&&!('price' in fees)&&!('units' in fees))
 a(hits.every(([url,m])=>m==='GET'&&url==='https://private.invalid/intent/fees'))
 console.log('SCOPE2310 PASS',hits.length)
 const seen=[]
 let status=409,reason='SOURCE_IDENTITY'
 env.EXECUTOR.fetch=async(url,o)=>{
  seen.push([url,o?.method||'GET'])
  return Response.json({error:reason,secretMarker:'never'},{status})
 }
 const failed=await get('/intent/fees')
 a.equal(failed.status,409);a.deepEqual(await failed.json(),{error:'INCONSISTENT'})
 a.equal(seen.length,1)
 reason='STATE_CHANGED'
 a.equal((await get('/api/intent/status').then(r=>r.json())).execution,false)
 a.equal(seen.length,3)
 status=429
 a.equal((await get('/intent/fees')).status,429);a.equal(seen.length,4)
 status=409
 const post=await get('/intent',{method:'POST',headers:{origin,'content-type':'application/json','content-length':'2'},body:'{}'})
 a.equal(post.status,409)
 a.deepEqual(seen.slice(4),[['https://private.invalid/intent','POST']])
 let n=0
 env.EXECUTOR.fetch=async()=>++n===1?Response.json({error:'STATE_CHANGED'},{status:409}):Response.json({chain:99901,frame:{state:{},feed:{}}})
 a.equal((await get('/intent/fees')).status,200)
 a.equal(n,2)
 a.equal((await get('/api/intent/status').then(r=>r.json())).execution,false)
 for(const error of ['WRONG_CHAIN','UNKNOWN','REORG','INVALID_SIGNATURE']){
  let attempts=0
  env.EXECUTOR.fetch=async()=>{attempts++;return Response.json({error},{status:409})}
  a.equal((await get('/intent/fees')).status,409);a.equal(attempts,1)
 }
 console.log('RETRY2310 PASS read-only, single POST, 429, conflict, recovery')
})().catch(e=>{console.error(e.message.slice(0,180),e.stack.split('\n').find(l=>l.includes('inspect.cjs')));process.exitCode=1})
