'use strict'
// Browser regression for the isolated release. Static assets come directly
// from the compiled Worker. Network reads are blocked, never replaced with
// invented market values. No wallet or signing capability is installed.
const {chromium}=require('playwright')
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {pathToFileURL}=require('node:url')
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
const out=process.argv[3]||'network-shots'
const forbidden='#overview,#modelSwapPreview,#modelAmount,#strategyPlot,#modelActivity,#paperMode,#onlineLab,#offlineLab,#protocolLab,#play,#halt,#speed,#scenario,#replay,#reset,#openRouter,[data-env=simulation],option[value=simulation]'
const tabs={overview:'homeTab',liquidity:'readTab',balance:'balanceTab',trading:'tradeTab',risk:'riskTab',activity:'eventsTab'}
async function run(){
 const app=(await import(pathToFileURL(process.argv[2]))).default
 const read=p=>app.fetch(new Request(origin+p),{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},{waitUntil(){}})
 for(const p of ['/engine.js','/strategy.js','/execution/center.js','/execution/replay.js','/multi/protocol.js','/vault/sample.json']){
  a.equal((await read(p)).status,404,p)
 }
 for(const p of ['/simulation','/simulation/','/simulation/overview','/simulator/index.html']){
  const r=await read(p)
  a.equal(r.status,302,p)
  a.equal(r.headers.get('location'),origin+'/')
 }
 const html=await (await read('/')).text()
 a.doesNotMatch(html,/Market simulator|>SIMULATION<|Simulation pair|Isolated paper lab|id="modelReview"|id="scenario"|modelSwapPreview/i)
 a.match(html,/id="hedgeScenario"/)
 a.match(html,/Gas simulation/)
 a.match(html,/id="deskSwapPreview"/)
 a.match(html,/id="deskStrategyPlot"/)
 fs.mkdirSync(out,{recursive:true})
 const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome'})
 try{
  for(const width of [1440,768,390]){
   const page=await browser.newPage({viewport:{width,height:width===390?844:960},serviceWorkers:'block'})
   const errors=[],mainReads=[],submits=[]
   page.on('pageerror',e=>errors.push(e.message.slice(0,130)))
   await page.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==origin)return r.abort()
    if(req.method()!=='GET'){submits.push(u.pathname);return r.abort()}
    if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/intent/')){
     if(u.pathname==='/intent/fees'||u.searchParams.get('network')==='mainnet')mainReads.push(u.pathname)
     return r.fulfill({status:503,json:{error:'UNAVAILABLE'}})
    }
    const response=await read(u.pathname+u.search)
    return r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})
   })
   const until=async(net,tab='overview')=>{
    a.deepEqual(errors,[])
    await page.waitForFunction(([n,t,hash])=>location.hash===hash&&document.body.dataset.env===n.split('-').at(-1)&&
     document.getElementById('netSelect').value===n&&document.getElementById(t).getAttribute('aria-pressed')==='true',
     [net,tabs[tab],'#'+net+'/'+tab],{timeout:5000})
    a.equal(new URL(page.url()).hash,'#'+net+'/'+tab)
    a.equal(await page.locator(forbidden).count(),0)
    a.deepEqual(await page.locator('#netSelect option').evaluateAll(nodes=>nodes.map(x=>x.value)),[
     'testnet','hyperevm-testnet','arc-testnet','mainnet','hyperevm-mainnet','arc-mainnet'])
    a.deepEqual(await page.locator('#netSelect optgroup').evaluateAll(rows=>rows.map(x=>x.label)),['Testnet','Mainnet'])
    a.equal(await page.locator('#netSelect').isVisible(),true)
    a.equal(await page.locator('#monitor').isVisible(),true)
    a.equal(await page.evaluate(()=>typeof Market==='undefined'&&typeof Strategy==='undefined'&&typeof HedgeCenter==='undefined'),true)
    a.deepEqual(errors,[])
   }
   const open=async(url,net,tab)=>{
    await page.goto(origin+url,{waitUntil:'load'})
    await until(net,tab)
   }
   const shot=async label=>page.screenshot({path:path.join(out,width+'-'+label+'.png'),animations:'disabled'})
   try{
    await open('/','mainnet')
    a.equal(await page.locator('#deskSwapPreview').isVisible(),true)
    await shot('mainnet-offline')
    for(const [tab,id]of Object.entries(tabs)){
     await page.locator('#'+id).click({timeout:4000})
     await until('mainnet',tab)
    }
    await page.locator('#homeTab').click()
    await page.locator('#protocolSettings').click()
    a.equal(await page.locator('#settingsDialog').isVisible(),true)
    await page.locator('#closeSettings').click()
    await page.locator('#netSelect').selectOption('testnet')
    await until('testnet')
    mainReads.length=0
    await open('/','testnet')
    await open('/?environment=simulation#simulation/overview','testnet')
    a.equal(new URL(page.url()).searchParams.has('environment'),false)
    await open(new URL((await read('/simulation')).headers.get('location')).pathname,'testnet')
    await open('/#testnet/activity','testnet','activity')
    await page.reload({waitUntil:'load'})
    await until('testnet','activity')
    a.deepEqual(mainReads,[],'Testnet must never consume Mainnet fee or market reads')
    await page.locator('#homeTab').click()
    await page.locator('#theme input[value="Light"]').evaluate(x=>x.click())
    a.equal(await page.evaluate(()=>document.body.classList.contains('light')),true)
    await shot('testnet-light-offline')
    await open('/#mainnet/risk','mainnet','risk')
    await open('/','testnet')
    await page.locator('#netSelect').selectOption('arc-testnet')
    await until('arc-testnet')
    await open('/','arc-testnet')
    await page.evaluate(()=>localStorage.setItem('prommx.2312a.network','simulation'))
    await open('/#simulation','mainnet')
    await open('/?v5=99801','testnet')
    await page.evaluate(()=>{location.hash='simulation'})
    await until('testnet')
    await open('/?v5=99901#testnet/balance','testnet','balance')
    a.equal(new URL(page.url()).searchParams.get('v5'),'99801')
    a.deepEqual(errors,[])
    a.deepEqual(submits,[])
    console.log('NETWORKS_2312A',width,'PASS offline, historical links, tabs, two environments, no page errors or submissions')
   }finally{await page.close()}
  }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
