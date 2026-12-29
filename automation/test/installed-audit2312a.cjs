'use strict'
// No wallets. Do not generate traffic from the navigation check. Only the
// explicit spaced GETs below contact the pricing service.
const a=require('node:assert/strict'),fs=require('node:fs')
const {chromium}=require('playwright'),{createHash}=require('node:crypto')
const baseline=require('../../reports/prommx-2312a/expiration/measurements.json')
const {normalize,boundary}=require('../../market/candles238.cjs')
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
const pin='7924e337bc8fcead1ad98fe9d9f02c215287180de8d5ea0ea78e1f741f8da18d'
const data={start:new Date().toISOString(),reader:pin,nav:[],protected:[],candles:[]}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const digest=x=>createHash('sha256').update(x instanceof ArrayBuffer?new Uint8Array(x):x).digest('hex')
const get=(url,headers)=>fetch(url,{headers,signal:AbortSignal.timeout(9000),redirect:'manual',cache:'no-store'})
const waitFor=r=>{
 const s=r.headers.get('retry-after')
 if(!s)return r.status===429?60000:0
 const ms=/^\d+$/.test(s)?Number(s)*1000:Date.parse(s)-Date.now()
 return Number.isSafeInteger(ms)?Math.max(0,ms):Infinity
}
const failure=e=>['ERR_ASSERTION','ERR_INVALID_ARG_TYPE','ECONNRESET'].includes(e?.code)?e.code:e?.name==='TimeoutError'?'TIMEOUT':'CHECK_FAILED'
async function navigation(){
 const r=await get(origin+'/vault/forge-reader.js')
 a.equal(r.status,200)
 data.actualReader=digest(await r.arrayBuffer())
 a.equal(data.actualReader,pin)
 const page=await get(origin+'/')
 a.equal(page.status,200)
 const html=await page.text()
 a.doesNotMatch(html,/Market simulator|>SIMULATION<|Simulation pair|Isolated paper lab|id="modelReview"|id="scenario"|modelSwapPreview/i)
 a.match(html,/id="hedgeScenario"/)
 a.match(html,/Gas simulation/)
 data.html=digest(html)
 for(const p of ['/engine.js','/strategy.js','/execution/center.js','/execution/replay.js','/multi/protocol.js','/vault/sample.json']){
  a.equal((await get(origin+p)).status,404)
 }
 for(const p of ['/simulation','/simulation/','/simulation/overview','/simulator/index.html']){
  const redir=await get(origin+p)
  a.equal(redir.status,302)
  a.equal(redir.headers.get('location'),origin+'/')
 }
 data.legacyPaths=true
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  for(const width of [1440,768,390]){
   const p=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'})
   const row={width,errors:0,writes:0,mainOnTest:0,checks:0,ok:false}
   data.nav.push(row)
   let testOnly=false
   p.on('pageerror',()=>row.errors++)
   await p.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==origin)return r.abort()
    if(req.method()!=='GET'){row.writes++;return r.abort()}
    if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/intent/')){
     if(testOnly&&(u.pathname==='/intent/fees'||u.searchParams.get('network')==='mainnet'))row.mainOnTest++
     return r.abort()
    }
    return r.continue()
   })
   async function check(value){
    await p.waitForFunction(v=>document.querySelector('#netSelect')?.value===v&&document.body.dataset.env===v,value,{timeout:7000})
    a.equal(await p.locator('#overview,#modelAmount,#paperMode,#play,#halt,#speed,#scenario,#replay,#reset,[data-env=simulation],option[value=simulation]').count(),0)
    a.deepEqual(await p.locator('#netSelect optgroup').evaluateAll(arr=>arr.map(x=>x.label)),['Testnet','Mainnet'])
    row.checks++
   }
   try{
    await p.goto(origin+'/',{waitUntil:'load'})
    await check('mainnet')
    await p.locator('#netSelect').selectOption('testnet')
    await check('testnet')
    testOnly=true
    await p.goto(origin+'/?env=simulation#simulation/overview',{waitUntil:'load'})
    await check('testnet')
    await p.reload({waitUntil:'load'})
    await check('testnet')
    testOnly=false
    await p.evaluate(()=>localStorage.setItem('prommx.2312a.network','simulation'))
    await p.goto(origin+'/simulator/index.html',{waitUntil:'load'})
    await check('mainnet')
    a.equal(row.errors+row.writes+row.mainOnTest,0)
    row.ok=true
   }catch(e){row.failure=failure(e);row.failedAfter=row.checks}
   finally{await p.close();console.log('NAV',JSON.stringify(row))}
  }
 }finally{await browser.close()}
}
async function compare(){
 let next=0
 for(const b of baseline.protected){
  const {id}=b
  a.match(id,/^prommx-(swap|23(?:10|11[a-c]?|12)-preview)$/)
  const host='https://'+id+'.julenosinger.workers.dev'
  const row={id,staticOK:false,offer:false,status:0}
  data.protected.push(row)
  try{
   let page=await get(host+'/')
   if(data.protected.length<=4){
    a.equal(page.status,302)
    const path='/?v5=99901#mainnet/overview'
    a.equal(page.headers.get('location'),path)
    page=await get(host+path)
   }
   const reader=await get(host+'/vault/forge-reader.js')
   row.hash=digest(await reader.arrayBuffer())
   row.staticOK=page.ok&&reader.ok&&row.hash===b.readerAfter&&(await page.text()).length>1000
   if(!row.staticOK)continue
   if(next-Date.now()>60000){row.deferred=true;continue}
   await sleep(Math.max(0,next-Date.now()))
   const start=Date.now()
   const r=await get(host+'/intent/fees',{'X-Standard-Price':'1'})
   row.status=r.status
   next=Date.now()+Math.max(15000,waitFor(r)+200)
   const v=await r.json().catch(()=>null)
   row.ms=Date.now()-start
   row.offer=!!(r.ok&&v?.chain===99901&&v.router==='0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633'&&
    v.until>Date.now()&&v.policy!=='2312A'&&v.executorFees?.length===2&&v.executorFees.every((x,i)=>/^[1-9][0-9]*$/.test(x)&&BigInt(x)<=[800000000000000n,80000n][i]))
  }catch(e){row.failure=failure(e);row.failed=true;next=Math.max(next,Date.now()+15000)}
  finally{console.log('HISTORICAL',JSON.stringify(row))}
 }
 return next
}
async function atOffset(offset){
 const delta=(offset-Date.now()%60000+60000)%60000
 await sleep(delta+30)
 const now=Date.now(),end=boundary(now)
 const row={second:Math.floor((now-end)/1000),status:0,valid:false}
 data.candles.push(row)
 let hint=0
 try{
  const r=await fetch('https://api.hyperliquid.xyz/info',{method:'POST',redirect:'error',signal:AbortSignal.timeout(2700),
   headers:{'content-type':'application/json'},body:JSON.stringify({type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}})})
  row.status=r.status;hint=waitFor(r)
  if(r.ok){
   const normalized=normalize(await r.json(),end)
   row.closed=normalized.length
   row.valid=normalized.length===6&&boundary(Date.now())===end
  }
 }catch(e){row.error=/^(BAD_CANDLES|INCOMPLETE_CANDLES|CONFLICTING_CANDLES)$/.test(e.message)?e.message:'READ_FAILED'}
 row.ms=Date.now()-now
 console.log('CLOSED',JSON.stringify(row))
 return hint
}
;(async()=>{
 fs.mkdirSync('audit',{recursive:true})
 try{await navigation()}catch(e){data.navigationFailed=true;data.failure=failure(e)}
 const next=await compare()
 if(next-Date.now()<=60000){
  await sleep(Math.max(0,next-Date.now()))
  const gap=await atOffset(51000)
  if(gap<=60000){
   if(gap)await sleep(gap+200)
   await atOffset(9000)
  }
 }
 data.verified=!data.navigationFailed&&data.nav.length===3&&data.nav.every(x=>x.ok)&&
  data.protected.length===7&&data.protected.every(x=>x.staticOK&&x.offer)&&
  data.candles.length===2&&data.candles.every(x=>x.valid)
 if(!data.verified)process.exitCode=1
})().catch(()=>{data.incomplete=true;process.exitCode=1}).finally(()=>{
 data.end=new Date().toISOString()
 fs.writeFileSync('audit/report.json',JSON.stringify(data,null,2))
 console.log('CHECKED',JSON.stringify(data))
})
