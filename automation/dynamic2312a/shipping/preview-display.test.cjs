'use strict'
// Explicit publication checks only. Ordinary local and CI tests stay offline.
// Load actual read-only UI resources. No wallet. Only GET and restricted public chain reads.
const a=require('node:assert/strict'),test=require('node:test'),{createHash}=require('node:crypto')
const {balanceBuild,inputs}=require('./preview-balance.cjs')
const {testnetBuild}=require('./preview-testnet.cjs')
const root='https://prommx-2312a-preview.julenosinger.workers.dev'
const digest=x=>createHash('sha256').update(x).digest('hex')
const files=["multi/reads.js","multi/registry.js","vault/forge-reader.js"]
const after=["c69919264b9a1998d61939ac45ccd1aa5327696daad0b30981f83b09a7a5ea84","ed94a8c3997e103f8c261ba5911f19a0134ee10bc6e50cfdb123a0825423e068","39a838e31c5dfcf24b37fb3456a1f84194c60b950a413dda24d504b7b7d9d05d"],before=["c69919264b9a1998d61939ac45ccd1aa5327696daad0b30981f83b09a7a5ea84","ed94a8c3997e103f8c261ba5911f19a0134ee10bc6e50cfdb123a0825423e068","a429b952744203e16ab105eb22a2ea5fe37d93c2343416cf99aba85c0c51361c"]
const online=process.env.GITHUB_ACTIONS==='true'&&process.env.LAB&&
 require('node:child_process').execFileSync('git',['log','-1','--format=%B'],{encoding:'utf8'}).includes('[display-2312a]')
test('restrict the display build to three public browser files',()=>{
 for(const name of ['index.js','index.html','v5/deploy.js','review.js','api/intent/status','mainnet/setup'])
  a.throws(()=>balanceBuild(name,'',{}),/ASSET_SCOPE/)
 a.throws(()=>testnetBuild('index.js',''),/ASSET_SCOPE/)
 a.throws(()=>testnetBuild(files[2],''),/DISPLAY_SECTION/)
 a.throws(()=>balanceBuild(files[2],'',inputs()),/DISPLAY_SECTION/)
})
if(online)test('verify the exact preview graph on both networks and isolated public getter packets',{timeout:185000},async()=>{
 const {chromium}=require('playwright')
 const patches=new Map()
 let state
 for(const [i,name] of files.entries()){
  const r=await fetch(root+'/'+name,{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(16000)})
  a.equal(r.status,200)
  const body=await r.text(),id=digest(body),mode=id===after[i]?'live':'staged'
  console.log('DISPLAY_INPUT',name,id,mode)
  if(name===files[2])state=mode
  else a.equal(mode,'live')
  a.equal(id,mode==='live'?after[i]:before[i])
  const out=mode==='live'?body:testnetBuild(name,body)
  a.equal(digest(out),after[i])
  if(name==='vault/forge-reader.js')a.match(out,/await displayHeader2312\.packet\(u,f,x\)/)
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
    if(p==='/intent/fees'){
     const h=r.headers(),get=k=>String(h['x-quote-'+k]||'').slice(0,22)
     console.log('READ_WINDOW',r.status(),JSON.stringify({source:get('source'),category:get('class'),
      attempts:get('attempts'),retry:h['retry-after']||'',left:Number(get('until'))>0?Number(get('until'))-Date.now():null}))
    }
   })
   try{
    const r=await page.goto(root+'/#'+key+'/overview',{waitUntil:'domcontentloaded',timeout:24000})
    a.equal(r.status(),200)
    await page.waitForSelector('#deskAmount:visible',{timeout:8500})
    a.equal(await page.inputValue('#netSelect'),key)
    if(key==='testnet'){
     await page.waitForSelector('#liveQuoteStatus a',{timeout:9000})
     a.equal(await page.getAttribute('#liveQuoteStatus a','href'),'/?v5=99801#testnet/overview')
     a.equal(await page.isDisabled('#deskReview'),true)
     await page.click('#liveQuoteStatus a',{timeout:8000})
     await page.waitForURL(root+'/?v5=99801#testnet/overview',{timeout:18000})
     await page.waitForSelector('#deskAmount:visible',{timeout:8500})
     a.equal(await page.inputValue('#netSelect'),'testnet')
     a.equal(await page.locator('#liveQuoteStatus a').count(),0)
     console.log('TESTNET_NAVIGATION',state,'EXPLICIT_V5')

    }
    await page.fill('#deskAmount','0.002')
    await page.waitForTimeout(8300)
    const inspect=()=>page.evaluate(()=>{
     const el=k=>document.getElementById(k)
     const c=el('deskCosts').children
     return {constraint:el('liveQuoteStatus').dataset.constraint||'',
      boundary:el('liveQuoteStatus').dataset.constraint==='V5_BOOK_LIMIT'?Array.from(c).slice(-6).map(k=>k.textContent):[],
      phase:el('liveQuoteStatus').dataset.quote||'display',text:el('liveQuoteStatus').textContent.slice(0,128),
      quoted:/\d/.test(el('deskReceive').textContent),blocked:el('deskReview').disabled}
    })
    async function review(){
     const result=await page.evaluate(()=>{
      const el=id=>document.getElementById(id),b=el('deskReview')
      if(window.ethereum||/^0x[0-9a-f]{40}$/i.test(el('address').textContent.trim())||el('forgeTrader').value)throw Error('Unexpected account')
      let invoked=0
      const count=()=>invoked++
      el('forgeQuote').addEventListener('click',count,true)
      const blocked=b.disabled
      b.click()
      el('forgeQuote').removeEventListener('click',count,true)
      return {invoked,blocked,dialog:!!el('txReview').open,disabled:b.disabled,hint:/Connect wallet to review|Conecte a carteira para revisar/.test(el('liveQuoteStatus').textContent)}
     })
     console.log('DISPLAY_REVIEW',key,JSON.stringify(result))
     a.equal(result.invoked,0)
     a.equal(result.dialog,false)
     if(!result.blocked)a.ok(result.hint||result.disabled)
    }
    const first=await inspect()
    if(key==='mainnet'){
     await review()
     await page.waitForTimeout(6800)
     console.log('DISPLAY_RENEW',JSON.stringify(await inspect()))
    }
    await page.click('#deskDownArrow',{timeout:3000})
    const repaint=await page.evaluate(async()=>{
     const el=id=>document.getElementById(id),input=el('deskAmount')
     const t=performance.now()
     input.value='0.15'
     input.dispatchEvent(new Event('input',{bubbles:true}))
     await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
     return {paint:Math.ceil(performance.now()-t),visible:/\d/.test(el('deskReceive').textContent)}
    })
    console.log('DISPLAY_PAINT',key,JSON.stringify(repaint))
    await page.waitForTimeout(4200)
    const second=await inspect()
    console.log('PREVIEW_DISPLAY_2312A',JSON.stringify({state,key,first,second,status,errors,blocked}))
    if(key==='mainnet'){
     if(second.phase!=='Ready'){
      await page.waitForSelector('#liveQuoteStatus[data-quote="Ready"]',{timeout:11800}).catch(()=>{})
      console.log('DISPLAY_BUY_RECHECK',JSON.stringify(await inspect()))
     }
     await review()
    }
    a.equal(new Set(seen).size,files.length)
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
  const failed=[]

 // Separate page, no wallet provider. Only the network's public WHYPE
 // contract is used as the address. Never print a balance or an address.
 const common=await fetch(root+'/balances/common.js',{credentials:'omit',redirect:'error'}).then(r=>r.text())
 a.equal(digest(common),'7b38f358f02fbced95fcffd74f7579dfa337c9f82810cbe80bfceacb30cbab77')
 for(const key of ['mainnet','testnet']){
  const page=await browser.newPage({serviceWorkers:'block'})
  const batch=[],faults=[]
  const origins=key==='mainnet'?['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz']:['https://testnet-rpc.elysium.kinetiq.xyz']
  try{
   await page.route('**/*',async route=>{
    const r=route.request(),u=new URL(r.url())
    if(r.isNavigationRequest()&&u.href===root+'/')return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Read only</title>'})
    if(!origins.includes(u.origin)||u.pathname!=='/'||u.search||r.method()!=='POST')return route.abort()
    const rows=[].concat(r.postDataJSON())
    if(!rows.length||rows.length>5||rows.some(q=>!['eth_chainId','eth_getBlockByNumber','eth_getBalance','eth_getCode','eth_call'].includes(q.method))){
     faults.push('method');return route.abort()
    }
    batch.push(rows.length)
    const started=performance.now()
    r.response().then(res=>console.log('DISPLAY_HOP',key,rows.length,Math.ceil(performance.now()-started),res?.status()||0)).catch(()=>{})
    return route.continue()
   })
   await page.goto(root+'/')
   // Keep the production modules and skip the dashboard boot in this isolated page.
   for(const data of [common,patches.get('/multi/reads.js'),patches.get('/multi/registry.js')])await page.addScriptTag({content:data})
   const bundle=patches.get('/vault/forge-reader.js')
   a.ok(bundle.trimEnd().endsWith('G10();})();'))
   const isolated=bundle.slice(0,bundle.lastIndexOf('G10();})();')).replace('ZD.exports={mount:s10','globalThis.preparePublic=displayHeader2312.warm;ZD.exports={mount:s10')+
    "globalThis.checkpoint=XD().refresh;})();"
   await page.addScriptTag({content:isolated})
   a.equal(await page.evaluate(()=>typeof globalThis.checkpoint),'function')
   for(const prepared of [false,true]){
    batch.length=0
    const data=await page.evaluate(async({key,prepared})=>{
     const c=ChainRegistry.get(key),r={...ChainRegistry,groupWallet:true}
     const start=performance.now()
     let joined=start
     try{
      if(prepared){await globalThis.preparePublic(r,c);joined=performance.now()}
      const v=await checkpoint(r,c,c.wrapped,AbortSignal.timeout(7400))
      const ok=v.chain===c.chain&&v.block.chain===c.chain&&v.owner.toLowerCase()===c.wrapped.toLowerCase()&&
        [v.native,v.base.balance,v.quote.balance,v.base.allowance,v.quote.allowance].every(n=>typeof n==='bigint'&&n>=0n)
      return {ok,total:Math.ceil(performance.now()-start),read:Math.ceil(performance.now()-joined)}
     }catch(e){return {ok:false,total:Math.ceil(performance.now()-start),reason:e.name,kind:/checkpoint|Invalid|Wrong|Timeout|Cancelled|network|rate limit/i.exec(e.message)?.[0]||'unavailable'}}
    },{key,prepared})
    console.log('DISPLAY_BALANCE',JSON.stringify({key,state,prepared,...data,batch}))
    if(!data.ok)failed.push(key+' '+prepared)
    await page.waitForTimeout(640)
   }
   if(key==='testnet'){
    const support=await page.evaluate(async()=>{
     const c=ChainRegistry.get('testnet'),signal=AbortSignal.timeout(6000)
     const rpc=ChainRegistry.rpc(c,signal,undefined,'wallet')
     try{
      const b=await ChainRegistry.block(c,rpc),ref={blockHash:b.hash,requireCanonical:true}
      const [code,decimals,balance,header]=await Promise.all([rpc('eth_getCode',[c.wrapped,ref]),
       rpc('eth_call',[{to:c.wrapped,data:'0x313ce567'},ref]),rpc('eth_getBalance',[c.wrapped,ref]),rpc('eth_getBlockByNumber',[b.tag,false])])
      return code.length>4&&BigInt(decimals)===18n&&BigInt(balance)>=0n&&header.hash===b.hash&&header.number===b.tag
     }catch(e){return 'unsupported or unavailable '+(Number.isInteger(e.rpcCode)?e.rpcCode:e.name)}
    })
    console.log('TESTNET_CANONICAL_SELECTOR',support)
   }
   a.deepEqual(faults,[])
  }finally{await page.close()}
 }
 a.deepEqual(failed,[])

 }finally{await browser.close()}
})
