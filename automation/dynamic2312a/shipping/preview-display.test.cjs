'use strict'
// Explicit publication checks only. Ordinary local and CI tests stay offline.
// Load actual read-only UI resources. No provider injection, POST or user data.
const a=require('node:assert/strict'),test=require('node:test'),{createHash}=require('node:crypto')
const {displayBuild,inputs}=require('./preview-display.cjs')
const root='https://prommx-2312a-preview.julenosinger.workers.dev'
const digest=x=>createHash('sha256').update(x).digest('hex')
const files=['vault/forge-reader.js','vault/quote-start2311.js']
const after=["61c59e686da2552177db54d326c8f5bd72f029e9169fdb0e55a09081ab0cb3d1","51da76c2822377ee692a4505e645bc3a3a519352a213a41855fd779facfe5cda"],before=["f7d3ae0496e579668e96370f8cefed9d50e05d19433c95fa0fb4623104247d11","0c551e95b9593c2f3030bdb6cc60050ff1842224e0f911cadda5cbe662a62990"]
const online=process.env.GITHUB_ACTIONS==='true'&&process.env.LAB&&
 require('node:child_process').execFileSync('git',['log','-1','--format=%B'],{encoding:'utf8'}).includes('[display-2312a]')
test('restrict the display build to two public browser files',()=>{
 for(const name of ['index.js','index.html','v5/deploy.js','review.js','api/intent/status','mainnet/setup'])
  a.throws(()=>displayBuild(name,'',{}),/ASSET_SCOPE/)
 a.throws(()=>displayBuild(files[0],'',inputs()),/DISPLAY_SECTION/)
})
if(online)test('verify the exact preview graph on both networks with GET only',{timeout:105000},async()=>{
 const {chromium}=require('playwright')
 const patches=new Map(),source=inputs()
 let state
 for(const [i,name] of files.entries()){
  const r=await fetch(root+'/'+name,{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(16000)})
  a.equal(r.status,200)
  const body=await r.text(),id=digest(body),mode=id===after[i]?'live':'staged'
  console.log('DISPLAY_INPUT',name,id,mode)
  if(state)a.equal(mode,state)
  state=mode
  a.equal(id,mode==='live'?after[i]:before[i])
  const out=mode==='live'?body:displayBuild(name,body,source)
  a.equal(digest(out),after[i])
  new (require('node:vm').Script)(out,{filename:name})
  patches.set('/'+name,out)
 }
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true})
 try{
  for(const key of ['mainnet','testnet']){
   const page=await browser.newPage({viewport:{width:key==='mainnet'?1440:390,height:970},serviceWorkers:'block'})
   const errors=[],seen=[],calls=[],blocked=[]
   page.on('pageerror',e=>{errors.push(e.name+' '+e.message.slice(0,96))})
   await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname
    if(req.method()!=='GET'||u.origin!==root){blocked.push(req.method());return route.abort()}
    if(patches.has(p)){
     seen.push(p)
     if(state==='staged')return route.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:patches.get(p)})
    }
    if(p.startsWith('/api/')||p.startsWith('/intent')){
     if(p!=='/intent/fees'&&!/^\/api\/v5\/(pool|history|live)$/.test(p))return route.abort()
     if(p!=='/intent/fees')a.equal(u.searchParams.get('network'),key)
     if(p==='/intent/fees')a.equal(key,'mainnet')
     calls.push(p)
    }else if(p!=='/'&&!/\.(js|css|svg|ico|woff2?)$/.test(p))return route.abort()
    return route.continue()
   })
   const status=[]
   page.on('response',r=>{
    const p=new URL(r.url()).pathname
    if(calls.includes(p))status.push([p,r.status()])
   })
   try{
    const r=await page.goto(root+'/#'+key+'/overview',{waitUntil:'domcontentloaded',timeout:24000})
    a.equal(r.status(),200)
    await page.waitForSelector('#deskAmount:visible',{timeout:8500})
    a.equal(await page.inputValue('#netSelect'),key)
    await page.fill('#deskAmount','0.002')
    await page.waitForTimeout(8300)
    const inspect=()=>page.evaluate(()=>{
     const el=k=>document.getElementById(k)
     return {phase:el('liveQuoteStatus').dataset.quote||'display',text:el('liveQuoteStatus').textContent.slice(0,128),
      quoted:/\d/.test(el('deskReceive').textContent),blocked:el('deskReview').disabled}
    })
    const first=await inspect()
    await page.click('#deskDownArrow',{timeout:3000})
    await page.fill('#deskAmount','0.15')
    await page.waitForTimeout(4200)
    const second=await inspect()
    console.log('PREVIEW_DISPLAY_2312A',JSON.stringify({state,key,first,second,status,errors,blocked}))
    a.equal(new Set(seen).size,2)
    a.ok(calls.includes('/api/v5/pool')&&calls.includes('/api/v5/live'))
    a.equal(calls.includes('/intent/fees'),key==='mainnet')
    a.deepEqual(errors,[])
    for(const sample of [first,second]){
     if(key==='testnet'){if(sample.phase==='Unavailable')a.equal(sample.blocked,true);continue}
     if(sample.phase==='Ready')a.match(sample.text,/Estimate|Estimativa/)
     else a.equal(sample.blocked,true)
    }
   }finally{await page.close()}
  }
 }finally{await browser.close()}
})
