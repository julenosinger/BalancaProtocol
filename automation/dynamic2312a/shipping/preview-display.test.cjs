'use strict'
// Explicit publication checks only. Ordinary local and CI tests stay offline.
// Load actual read-only UI resources. No wallet. Only GET and restricted public chain reads.
const a=require('node:assert/strict'),test=require('node:test'),{createHash}=require('node:crypto')
const {mainnetBuild,allowPublic,publicEntry}=require('./mainnet-preview.cjs')
const {build}=require('./mainnet-start.cjs')
const {feeDelay,publicPause,build:reviewBuild}=require('./mainnet-review.cjs')
const root='https://prommx-2312a-preview.julenosinger.workers.dev'
const digest=x=>createHash('sha256').update(x).digest('hex')
const files=["index.html","vault/quote-start2311.js","balances/common.js","monitor.js","vault/forge-reader.js","about","unified-balance.js","multi/registry.js","networks.js","mainnet/setup","market/sources.js","market/analysis.js","multi/reads.js"]
const after=["87e81a5b1b0b8e8c77e6733c44662215bce58c131e9cda6d72822c83ab8ca955","860fde5fccfb669dde8e664b578398eebd9e1f2774d99b2a7b94da69a44fbb13","13bb2cfd466a2e7bc47411f1962c281db854e5b8f0756a12edab48e274868fb5","ac432ee3d99f9222b25bf4599163682479a6526b81ee66f033975561037ed965","8193cdb9c8764856a79bc64112e1118aa24f4642789e3fa91d316a5e56500c8a","b1b6e5245b68edbf851b406127b2007d0c47fca1e6f36b5007490c8ea1201f46","ff2311b9e9ae698a44cc19a01f8f7971142a19044388278ad2df67f5085178f1","75c602cdeb21dd83863303aa9b3ac578c1846f03b676e150e1690a72a45873b5","dad6fd74bca94778d9aeaa112993ea53dee904ae6bb4ae4cfb7ac335de1b20f7","13ad3289ed03dce822fbf8357e869faa4a82499303d9eaba235700f934f651fa","328bc0233d3e97036c3bbaf44e0c00e3bafa7b5a28b3a12399e4df7e4cdbb90e","5ff26e128620d351e7eac4781e2c6f9eca8c2f11df6593290900aa3446cbdd23","c69919264b9a1998d61939ac45ccd1aa5327696daad0b30981f83b09a7a5ea84"],before=["87e81a5b1b0b8e8c77e6733c44662215bce58c131e9cda6d72822c83ab8ca955","860fde5fccfb669dde8e664b578398eebd9e1f2774d99b2a7b94da69a44fbb13","13bb2cfd466a2e7bc47411f1962c281db854e5b8f0756a12edab48e274868fb5","ac432ee3d99f9222b25bf4599163682479a6526b81ee66f033975561037ed965","5fab921891afd13df6fd6b3d67f8b2871208216dfed4a4fa03a71b4f86243a40","b1b6e5245b68edbf851b406127b2007d0c47fca1e6f36b5007490c8ea1201f46","ff2311b9e9ae698a44cc19a01f8f7971142a19044388278ad2df67f5085178f1","75c602cdeb21dd83863303aa9b3ac578c1846f03b676e150e1690a72a45873b5","dad6fd74bca94778d9aeaa112993ea53dee904ae6bb4ae4cfb7ac335de1b20f7","13ad3289ed03dce822fbf8357e869faa4a82499303d9eaba235700f934f651fa","328bc0233d3e97036c3bbaf44e0c00e3bafa7b5a28b3a12399e4df7e4cdbb90e","5ff26e128620d351e7eac4781e2c6f9eca8c2f11df6593290900aa3446cbdd23","c69919264b9a1998d61939ac45ccd1aa5327696daad0b30981f83b09a7a5ea84"]
const online=process.env.GITHUB_ACTIONS==='true'&&process.env.LAB&&
 require('node:child_process').execFileSync('git',['log','-1','--format=%B'],{encoding:'utf8'}).includes('[display-2312a]')
test('mainnet routing and immutable network guard',()=>{
 const ok=p=>allowPublic(new URL(p,root))
 for(const p of ['/api/v5/pool?network=testnet','/v5/testnet','/v5/manifest.json','/trading.js','/vault/sample.json',
  '/api/v5/live?network=mainnet&network=testnet','/api/live?network=%74estnet','/api/v5/history','/api/market?network=mainnet&chain=99801','/operations?network=testnet'])a.equal(ok(p),false)
 for(const p of ['/api/intent/status','/api/v5/guardian-receipt','/api/v5/pool?network=mainnet',
  '/api/v5/fee-receipt?network=mainnet&hash=0x01','/api/market?network=mainnet&buy=1&size=20','/intent/fees','/','/about'])a.equal(ok(p),true)
 a.throws(()=>mainnetBuild('index.js',''),/ASSET_SCOPE/)
 a.throws(()=>publicEntry(''),/ENTRY_SCOPE/)
})
test('upstream wait, preload age and no duplicate penalty on an edge-only refusal',()=>{
 const issue=(status,source,attempts,retry,early=undefined)=>{
  const r=new Response(null,{status,headers:{'X-Quote-Source':source,'X-Quote-Attempts':attempts,'Retry-After':retry}})
  return {message:'QUOTE_THROTTLED',retryMs:3000,...publicPause(r,early,9000)}
 }
 const first=issue(409,'upstream',1,3,8000)
 a.deepEqual(feeDelay(first,3,9000,0),{attempts:4,stop:11000})
 const local=issue(429,'edge-backoff',0,3)
 a.deepEqual(feeDelay(local,4,9000,0),{attempts:4,stop:12000})
 a.equal(feeDelay({...local,retryMs:60000},4,9000,0).stop,69000)
 a.equal(feeDelay(issue(429,'unknown',0,3),4,9000,0).stop,39000)
 a.equal(issue(429,'backoff',0,'Fri, 01 Jan 2027 00:00:00 GMT',2000).elapsed,0)
 a.throws(()=>reviewBuild('index.html',''),/REVIEW_ASSET/)
 a.throws(()=>build('index.html',''),/READER_ONLY/)
})
test('a failed market source keeps a single anonymous fee owner after cooldown without releasing a quote',()=>{
 const source=require('./mainnet-review.cjs').unavailableDepth.toString()
 // Same pure scheduler as the published bundle, with no wallet, prices, or external transport.
 let wait=4100,renew=0
 const delays=[]
 const missing=require('node:vm').runInNewContext('('+source+')',{
  route:{schedule:()=>null,nextRead:()=>wait},config:{},phase:'',retained:false,
  visible:()=>true,canInspect:()=>true,out:{dataset:{}},pending:false,retry:0,
  plan:ms=>delays.push(ms),refresh:()=>renew++
 })
 const market={chain:99901,errors:{book:'UNAVAILABLE'}}
 missing(market,'0.15',true,50,'')
 a.equal(renew,0)
 a.ok(delays.at(-1)>0&&delays.at(-1)<=2400)
 wait=0
 missing(market,'0.15',true,5000,'')
 a.equal(renew,1)
 missing({...market,market:{paused:true}},'0.15',true,5100,'')
 missing({...market,chain:99801},'0.15',true,5100,'')
 a.equal(renew,1)
})
if(online)test('Mainnet desktop and mobile, canonical migration, wrong-chain refusal and read-only balances',{timeout:215000},async()=>{
 const {chromium}=require('playwright')
 const patches=new Map()
 let state
 for(const [i,name] of files.entries()){
  const path=name==='index.html'?'/':'/'+name
  const r=await fetch(root+path,{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(16000)})
  a.equal(r.status,200,name)
  const body=await r.text(),id=digest(body),mode=id===after[i]?'live':'staged'
  console.log('DISPLAY_INPUT',name,id,mode)
  if(i===4)state=mode
  if(before[i]!==after[i])a.equal(mode,state,name)
  a.equal(id,mode==='live'?after[i]:before[i],name)
  const out=mode==='live'?body:build(name,body)
  a.equal(digest(out),after[i],name)
  if(name.endsWith('.js'))new (require('node:vm').Script)(out,{filename:name})
  if(name!=='vault/forge-reader.js')a.doesNotMatch(out,/testnet|99801/i,name)
  patches.set(path,out)
 }
 if(state==='live'){
  // Removed static paths are served locally by the Preview guard. Never
  // request a legacy upstream or an actual test-network RPC.
  for(const p of ['/trading.js','/v5/testnet','/v5/manifest.json','/vault/sample.json']){
   const r=await fetch(root+p,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(9000)})
   a.equal(r.status,404,p);await r.body?.cancel()
  }
  console.log('MAINNET_ROUTES legacy_static=4 status=404')
 }
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true})
 try{
  for(const width of [1440,390]){
   const key='mainnet'
   const page=await browser.newPage({viewport:{width,height:970},serviceWorkers:'block'})
   const errors=[],seen=[],calls=[],blocked=[],unexpected=[]
   if(width===390)await page.addInitScript(()=>{
    localStorage.setItem('prommx.2312a.network','testnet')
    localStorage.setItem('balanca-env','testnet')
   })
   page.on('pageerror',e=>{errors.push(e.name+' '+e.message.slice(0,96))})
   await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname
    if(/testnet|99801/i.test(u.hostname+p+u.search)||p==='/trading.js'){unexpected.push('legacy');return route.abort()}
    if(req.method()!=='GET'||u.origin!==root){blocked.push(req.method());return route.abort()}
    if(patches.has(p)){
     seen.push(p)
     if(state==='staged')return route.fulfill({status:200,contentType:p==='/'?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:patches.get(p)})
    }
    if(p.startsWith('/api/')||p.startsWith('/intent')){
     if(!allowPublic(u)){unexpected.push('scope');return route.abort()}
     if(p!=='/intent/fees'&&!/^\/api\/v5\/(pool|history|live)$/.test(p))return route.abort()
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
    const r=await page.goto(root+(width===390?'/#testnet/overview':'/#mainnet/overview'),{waitUntil:'domcontentloaded',timeout:24000})
    a.equal(r.status(),200)
    await page.waitForSelector('#deskAmount:visible',{timeout:8500})
    a.equal(await page.inputValue('#netSelect'),key)
    const scope=await page.evaluate(()=>({
     keys:Object.keys(Networks),options:Array.from(document.querySelectorAll('#netSelect option'),o=>o.value),
     hash:location.hash,saved:localStorage.getItem('prommx.2312a.network'),
     legacy:!!document.querySelector('#trading,[href*="testnet" i],script[src="trading.js"]')||/testnet|99801/i.test(document.body.innerText),
     chain:ChainRegistry.get('mainnet').chain
    }))
    console.log('MAINNET_SCOPE',width,JSON.stringify(scope))
    a.deepEqual(scope,{keys:['mainnet'],options:['mainnet'],hash:'#mainnet/overview',saved:'mainnet',legacy:false,chain:99901})
    a.deepEqual(unexpected,[])
    await page.evaluate(()=>{
     const amount=document.getElementById('deskAmount'),output=document.getElementById('deskReceive'),label=document.getElementById('liveQuoteStatus')
     window.paintSamples=[]
     amount.addEventListener('input',()=>{
      const t=performance.now(),sample={display:null,review:null}
      paintSamples.push(sample)
      function check(){
       if(paintSamples.at(-1)!==sample)return
       const ms=Math.ceil(performance.now()-t)
       if(sample.display===null&&/\d/.test(output.textContent)&&output.dataset.frameOnly!=='true')sample.display=ms
       if(label.dataset.quote==='Ready'&&!document.getElementById('deskReview').disabled)sample.review=ms
       if(ms<30000&&sample.review===null)requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
     },true)
    })
    await page.fill('#deskAmount','0')
    a.ok(await page.isDisabled('#deskReview'))
    await page.fill('#deskAmount',width===390?'0.001':'0.002')
    await review(true)
    await page.waitForTimeout(8300)
    const inspect=()=>page.evaluate(()=>{
     const el=k=>document.getElementById(k)
     const c=el('deskCosts').children
     return {constraint:el('liveQuoteStatus').dataset.constraint||'',
      boundary:el('liveQuoteStatus').dataset.constraint==='V5_BOOK_LIMIT'?Array.from(c).slice(-6).map(k=>k.textContent):[],
      phase:el('liveQuoteStatus').dataset.quote||'display',text:el('liveQuoteStatus').textContent.slice(0,128),
      quoted:/\d/.test(el('deskReceive').textContent),blocked:el('deskReview').disabled}
    })
    async function review(hold=false){
     const result=await page.evaluate(hold=>{
      const el=id=>document.getElementById(id),b=el('deskReview')
      if(window.ethereum||/^0x[0-9a-f]{40}$/i.test(el('address').textContent.trim())||el('forgeTrader').value)throw Error('Unexpected account')
      const probe=window.reviewCheck={invoked:0,disabled:0,missing:0,frames:0,closed:0}
      const count=()=>probe.invoked++
      el('forgeQuote').addEventListener('click',count,true)
      const blocked=b.disabled,t=performance.now()
      b.click()
      const dialog=el('swapReview2312'),ms=Math.ceil(performance.now()-t)
      const result={blocked,ms,open:!!dialog?.open,finance:!!el('txReview')?.open,invoked:probe.invoked,
       locked:!!el('swapVerify2312')?.disabled,estimate:/Estimate only|Somente estimativa/.test(el('swapNote2312')?.textContent||'')}
      let shown=false
      function sample(){
       if(probe.done)return
       if(b.disabled)probe.disabled++
       if(!dialog?.open)probe.closed++
       const present=/\d/.test(el('deskReceive').textContent)
       if(shown&&!present)probe.missing++
       if(present)shown=true
       probe.frames++
       requestAnimationFrame(sample)
      }
      sample()
      if(!hold){probe.done=true;el('swapClose2312')?.click()}
      return result
     },hold)
     console.log('MAINNET_OPEN',width,JSON.stringify(result))
     a.equal(result.blocked,false)
     a.equal(result.invoked,0)
     a.equal(result.finance,false)
     a.ok(result.open&&result.locked&&result.estimate)
     a.ok(result.ms<=500)
    }
    async function closeReview(){
     const result=await page.evaluate(()=>{
      const p=window.reviewCheck
      p.done=true
      document.getElementById('swapClose2312')?.click()
      return {...p,open:!!document.getElementById('swapReview2312')?.open,financial:!!document.getElementById('txReview')?.open}
     })
     console.log('MAINNET_CONTINUOUS',width,JSON.stringify(result))
     a.ok(result.frames>2&&!result.closed&&!result.disabled&&!result.missing&&!result.invoked&&!result.financial&&!result.open)
    }
    const first=await inspect()
    if(key==='mainnet'){
     await page.waitForTimeout(6800)
     await closeReview()
     console.log('DISPLAY_RENEW',JSON.stringify(await inspect()))
    }
    await page.click('#deskDownArrow',{timeout:3000})
    const repaint=await page.evaluate(async()=>{
     const el=id=>document.getElementById(id),input=el('deskAmount')
     const t=performance.now()
     input.value=window.innerWidth<500?'0.10':'0.15'
     input.dispatchEvent(new Event('input',{bubbles:true}))
     await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
     return {paint:Math.ceil(performance.now()-t),visible:/\d/.test(el('deskReceive').textContent)}
    })
    console.log('DISPLAY_PAINT',key,JSON.stringify(repaint))
    await review(true)
    await page.waitForTimeout(4200)
    const second=await inspect()
    console.log('PREVIEW_DISPLAY_2312A',JSON.stringify({state,key,width,first,second,status,errors,blocked}))
    if(key==='mainnet'){
     if(second.phase!=='Ready'){
      await page.waitForSelector('#liveQuoteStatus[data-quote="Ready"]',{timeout:11800}).catch(()=>{})
      console.log('DISPLAY_BUY_RECHECK',JSON.stringify(await inspect()))
     }
    }
    a.ok(new Set(seen).size>=files.length-2)
    a.ok(calls.includes('/api/v5/pool')&&calls.includes('/api/v5/live')&&calls.includes('/intent/fees'))
    for(const sample of [first,second]){
     if(sample.phase==='Ready')a.match(sample.text,/Estimate|Estimativa/)
     a.equal(sample.blocked,false)
    }
    // Exercise a refusal using a test double without keys or transport.
    if(width===1440){
     for(let i=1;i<=6;i++){
      await page.waitForTimeout(5200)
      const sample=await inspect()
      console.log('MAINNET_RENEWAL',i,JSON.stringify(sample))
      a.equal(sample.blocked,false)
     }
    }
    await closeReview()
    console.log('MAINNET_VISIBLE_MS',width,JSON.stringify(await page.evaluate(()=>paintSamples)))
    if(width===1440){
     // Record denial as a sample too. Give the existing background owner
     // one opportunity to recover before probing reuse at other sizes.
     console.log('GRID_INITIAL',JSON.stringify(await inspect()))
     await page.waitForSelector('#liveQuoteStatus[data-quote="Ready"]',{timeout:11000}).catch(()=>{})
     // Reuse the current projection. No wallet, signing or requests for proofs.
     for(const [side,inputs] of [['buy',['0.02','0.15','0.35','0.6']],['sell',['0.0001','0.001','0.005','0.0051','0.006']]]){
      if(side==='sell')await page.click('#deskDownArrow',{timeout:3000})
      for(const amount of inputs){
       const sample=await page.evaluate(async n=>{
        const el=id=>document.getElementById(id),field=el('deskAmount'),out=el('deskReceive'),s=el('liveQuoteStatus')
        field.value=n
        const t=performance.now()
        field.dispatchEvent(new Event('input',{bubbles:true}))
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
        return {ms:Math.ceil(performance.now()-t),state:s.dataset.quote,reason:s.dataset.constraint||'',
         value:out.textContent.slice(0,34),estimateOnly:out.dataset.frameOnly==='true',disabled:el('deskReview').disabled}
       },amount)
       console.log('MAINNET_GRID',side,amount,JSON.stringify(sample))
       a.equal(sample.disabled,false)
      }
     }
    }
    if(width===390){
     await page.evaluate(()=>{
      const methods=[]
      window.readOnlyCheck=methods
      window.ethereum={on(){},removeListener(){},async request({method,params}){
       methods.push([method,method==='wallet_switchEthereumChain'?params[0].chainId:null])
       if(method==='eth_chainId')return '0x1'
       if(['eth_accounts','eth_requestAccounts'].includes(method))return [ChainRegistry.get('mainnet').wrapped]
       throw Object.assign(Error('Declined'),{code:4001})
      }}
      document.getElementById('connect').click()
     })
     await page.waitForSelector('#accountMenu.wrong',{state:'attached',timeout:3500})
     const click=id=>page.evaluate(id=>document.getElementById(id).click(),id)
     a.ok(await page.isDisabled('#deskReview'))
     a.equal(await page.textContent('#address'),'')
     await click('switchChain')
     await page.waitForSelector('#txReview[open]',{timeout:3000})
     a.match(await page.textContent('#txReview'),/99901/)
     await click('txCancel')
     a.equal(await page.evaluate(()=>readOnlyCheck.some(q=>q[0].startsWith('wallet_'))),false)
     await click('switchChain')
     await page.waitForSelector('#txReview[open]',{timeout:3000})
     await click('txConfirm')
     await page.waitForFunction(()=>readOnlyCheck.some(q=>q[0]==='wallet_switchEthereumChain'),null,{timeout:3500})
     const other=await page.evaluate(()=>readOnlyCheck.filter(q=>!['eth_chainId','eth_requestAccounts','eth_accounts'].includes(q[0])))
     a.deepEqual(other,[['wallet_switchEthereumChain','0x'+(99901).toString(16)]])
     console.log('MAINNET_WRONG_CHAIN',state,'REJECTED_SWITCH_ONLY')
    }
    a.deepEqual(unexpected,[])
    a.deepEqual(errors,[])
   }finally{await page.close()}
  }
  // Denials only. No synthetic quote, book or balance is ever provided.
  // Do not include these isolated responses in the public metrics.
  const fault=await browser.newPage({serviceWorkers:'block'})
  try{
   const starts=[],unexpected=[]
   await fault.route('**/*',async r=>{
    const q=r.request(),u=new URL(q.url()),p=u.pathname
    if(q.method()!=='GET'||u.origin!==root){unexpected.push('outbound');return r.abort()}
    if(patches.has(p))return r.fulfill({status:200,contentType:p==='/'?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:patches.get(p)})
    if(p==='/intent/fees'){
     const i=starts.length
     starts.push(performance.now())
     return r.fulfill({status:[409,429,503][Math.min(2,i)],headers:{
      'Retry-After':i===1?'2':'1','X-Quote-Source':i===1?'edge-backoff':'upstream',
      'X-Quote-Class':'rpc','X-Quote-Attempts':i===1?'0':'1'
     },json:{error:i<2?'THROTTLED':'UNAVAILABLE'}})
    }
    if(p.startsWith('/api/'))return r.fulfill({status:503,json:{error:'SOURCE_UNAVAILABLE'}})
    if(/\.(js|css|svg|ico|woff2?)$/.test(p))return r.continue()
    return r.abort()
   })
   await fault.goto(root+'/#mainnet/overview',{waitUntil:'domcontentloaded',timeout:22000})
   await fault.waitForSelector('#deskAmount:visible',{timeout:8500})
   for(let i=0;i<36&&starts.length<2;i++)await fault.waitForTimeout(100)
   console.log('INITIAL_RECOVERY',starts.length)
   a.ok(starts.length>=2,'first fee denial should recover before typing')
   await fault.fill('#deskAmount','0.002')
   const start=await fault.evaluate(()=>{
    const btn=document.getElementById('deskReview')
    const t=performance.now()
    btn.click()
    const view=document.getElementById('swapReview2312')
    let glitches=0
    const check=()=>{
     if(btn.disabled||!view?.open||!document.getElementById('swapVerify2312')?.disabled||document.getElementById('txReview')?.open)glitches++
    }
    check()
    const timer=setInterval(check,25)
    window.doneWaiting=()=>{clearInterval(timer);check();return glitches}
    return {opened:!!view?.open,ms:Math.ceil(performance.now()-t)}
   })
   a.ok(start.opened&&start.ms<=500)
   await fault.waitForTimeout(6600)
   const glitches=await fault.evaluate(()=>window.doneWaiting())
   const gaps=starts.slice(1).map((n,i)=>Math.round(n-starts[i]))
   console.log('OFFLINE_WAIT_2312A',JSON.stringify({start,glitches,gaps}))
   a.equal(glitches,0)
   a.ok(gaps.length>=2&&gaps[0]>=980&&gaps[1]>=1980)
   await fault.keyboard.press('Escape')
   await fault.waitForSelector('#swapReview2312',{state:'detached',timeout:2000})
   await fault.fill('#deskAmount','')
   a.ok(await fault.isDisabled('#deskReview'))
  }finally{await fault.close()}
  const failed=[]
  const common=patches.get('/balances/common.js')
  for(const key of ['mainnet']){
  const page=await browser.newPage({serviceWorkers:'block'})
  const batch=[],faults=[]
  const origins=['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz']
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
   a.deepEqual(faults,[])
  }finally{await page.close()}
 }
 a.deepEqual(failed,[])

 }finally{await browser.close()}
})
