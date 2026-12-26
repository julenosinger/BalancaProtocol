'use strict'
// Isolated public Preview. Inject only a rejecting wallet and use live sources.
// No extension, state overrides, signing credentials or broadcast path.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const E=require('../../vault/node_modules/ethers')
const {plans}=require('../v5/runtime234.cjs')
const {erc}=require('../../vault/operations.cjs')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const root='session-shots'
fs.mkdirSync(root,{recursive:true})
async function inspect(browser,network,pt){
 const p=plans()[network],test=network==='testnet',owner=p.roles.treasury
 const page=await browser.newPage({viewport:{width:1440,height:1024},colorScheme:'dark',reducedMotion:'reduce'})
 page.setDefaultTimeout(70000)
 const errors=[],proofs=[]
 page.on('pageerror',e=>errors.push(e.message.slice(0,200)))
 page.on('response',async r=>{
  if(r.url().endsWith('/api/v5/quote')){
   const data=await r.json().catch(()=>null)
   proofs.push({status:r.status(),signatures:data?.signatures?.length,block:data?.block?.number,error:data?.error})
  }
 })
 await page.addInitScript(({chain,address,rpc})=>{
  const events=new Map()
  window.transports=[]
  window.changeAccount=next=>{address=next;events.get('accountsChanged')?.forEach(fn=>fn([next]))}
  window.ethereum={isRabby:true,on(k,f){if(!events.has(k))events.set(k,new Set());events.get(k).add(f)},
   removeListener(k,f){events.get(k)?.delete(f)},async request({method,params}){
    if(method==='eth_accounts'||method==='eth_requestAccounts')return [address]
    if(method==='eth_chainId')return '0x'+chain.toString(16)
    if(['eth_getBalance','eth_getTransactionCount'].includes(method)){
     const r=await fetch(rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method,params,id:1})})
     return (await r.json()).result
    }
    window.transports.push(method)
    throw Object.assign(Error('Check only, rejected locally'),{code:4001})
   }}
 },{chain:p.chain,address:owner,rpc:p.rpc})
 const capture=async(name,card)=>{
  const file=(process.env.BEFORE?'before-':'after-')+network+'-'+name+(pt?'-pt':'-en')
  const opt={path:root+'/'+file+'.jpg',type:'jpeg',quality:72,animations:'disabled'}
  const img=card?await page.locator('#deskSwapPreview').screenshot(opt):await page.screenshot({...opt,fullPage:false})
  if(process.env.SCREEN_LOG==='1'&&(!test||name==='activity')){
   const data=img.toString('base64')
   for(let i=0;i<data.length;i+=3500)console.log('FRAME',file,i,data.slice(i,i+3500))
  }
 }
 const trace=async()=>console.log(network,JSON.stringify({proofs,errors,view:await page.evaluate(()=>['deskWallet','liveQuoteStatus','v4Message','txHeading','txClock','txBadge','txReview'].map(k=>document.getElementById(k)?.innerText?.slice(0,250)))}))
 const geometry=()=>page.evaluate(()=>['deskStrategyPlot','deskPerformance','deskSwapPreview'].map(k=>document.getElementById(k).getBoundingClientRect().height))
 try{
  await page.goto(origin+'/?v5='+p.chain+(pt?'&lang=pt':'')+'#'+network+'/overview',{waitUntil:'domcontentloaded'})
  await page.click('#swapConnect')
  await page.waitForFunction(()=>document.getElementById('address').innerText.trim().startsWith('0x'))
  await page.waitForFunction(()=>/^\d/.test(document.getElementById('swapWalletWHYPE').textContent)&&document.getElementById('deskCosts').textContent.includes('0.1%'))
  assert.equal(await page.locator('#baseBox #swapWalletWHYPE').count(),1)
  assert.equal(await page.locator('#quoteBox #swapWalletUSDC').count(),1)
  assert.equal(await page.locator('#baseBox .swapParts button').count(),3)
  assert.equal(await page.locator('#deskWallet dl').count(),0)
  if(pt)await page.evaluate(()=>document.querySelector('input[name=theme][value=Light]').click())
  const old=!!process.env.BEFORE
  for(const width of [1440,820,390]){
   await page.setViewportSize({width,height:width===390?844:1100})
   await page.fill('#deskAmount','')
   await page.waitForTimeout(300)
   const start=await geometry()
   await page.focus('#deskAmount')
   await page.keyboard.type(pt?'0,001':'0.001')
   if(!test)await page.waitForFunction(()=>/^\d/.test(document.getElementById('deskReceive').textContent))
   await page.waitForTimeout(500)
   const dims=await page.evaluate(()=>{
    const $=s=>document.getElementById(s)
    const box=s=>$(s).getBoundingClientRect()
    const i=getComputedStyle($('deskAmount'))
    const balances=[...document.querySelectorAll('#deskSwapPreview .swapInline')].map(line=>{
     const t=line.firstElementChild,r=t.getBoundingClientRect(),v=getComputedStyle(t)
     return {height:r.height,font:parseFloat(v.fontSize),line:parseFloat(v.lineHeight),overflow:t.scrollWidth>t.clientWidth+1}
    })
    return {width:innerWidth,body:document.documentElement.scrollWidth,card:box('deskSwapPreview').height,
     pay:box('baseBox').height,receive:box('quoteBox').height,plot:box('deskStrategyPlot').height,
     left:box('deskDecision').bottom-box('deskPerformance').top,
     gap:box('marketSummary').top-box('deskDecision').bottom,outline:i.outlineStyle,focus:i.boxShadow,border:i.borderBottomWidth,decoration:i.textDecorationLine,background:i.backgroundImage,balances}
   })
   console.log('geometry',JSON.stringify({network,pt,old,...dims}))
   await page.evaluate(()=>window.scrollTo(0,Math.max(0,document.getElementById('deskSwapPreview').getBoundingClientRect().top+scrollY-(innerWidth<900?8:200))))
   if(!test)await capture('dashboard-'+width,false)
   if(!old){
    assert.equal(dims.outline,'none')
    assert.equal(dims.focus,'none')
    assert.equal(dims.border,'0px')
    assert.equal(dims.decoration,'none')
    assert.equal(dims.background,'none')
    assert.equal(dims.plot,start[0])
    assert(dims.body<=width+1)
    assert.equal(dims.balances.length,2)
    assert(dims.balances.every(b=>!b.overflow&&b.font<=13&&b.height<=b.line+2))
    assert(dims.card<720)
    if(width>900)assert(dims.gap<100)
   }
   if(!old){
    for(const [id,symbol] of [['quoteBox','USDC'],['baseBox','WHYPE']]){
     await page.click('#deskDownArrow')
     await page.waitForSelector('#'+id+' #deskAmount',{timeout:4000})
     assert.equal(await page.locator('#'+id+' .swapParts button').count(),3)
     assert.equal(await page.locator('#'+id+' #swapWallet'+symbol).count(),1)
    }
    await page.focus('#deskAmount')
   }
   await page.keyboard.press('Control+a')
   await page.keyboard.press('Backspace')
   assert.equal(await page.inputValue('#deskAmount'),'')
  }
  await page.setViewportSize({width:pt?390:1440,height:pt?844:1000})
  const check=async()=>{
   await page.waitForSelector('#activityFeed')
   const visible=await page.evaluate(()=>['deskStrategy','deskWorkspace','deskSwapPreview','deskCosts','marketSummary','deskOperations','activityFeed','protocolHistory'].filter(id=>document.getElementById(id).getClientRects().length))
   console.log('activity',network,pt,JSON.stringify(visible))
   if(!old){
    assert(!visible.some(x=>!['activityFeed','protocolHistory'].includes(x)))
    assert(visible.includes('activityFeed'))
    assert(page.url().endsWith('#'+network+'/activity'))
    const links=await page.locator('#protocolHistory a,#manualHistory a').evaluateAll(ls=>ls.map(a=>a.href))
    assert(links.every(x=>x.startsWith('https://'+(test?'testnet.':'')+'elysium.kinetiq.xyz/tx/')))
   }
  }
  await page.click('#eventsTab')
  await check()
  await page.waitForTimeout(1200)
  await capture('activity',false)
  if(!old){
   await page.click('#homeTab')
   await page.goBack()
   await check()
   await page.goForward()
   assert(await page.isVisible('#deskSwapPreview'))
   await page.goto(origin+'/?v5='+p.chain+(pt?'&lang=pt':'')+'#'+network+'/activity')
   await check()
   await page.reload()
   await check()
   for(const [id,box] of [['homeTab','deskWorkspace'],['balanceTab','unifiedBalance'],['readTab','liquidityManager'],['tradeTab','tradingActions'],['riskTab','riskBoard'],['eventsTab','activityFeed']]){
    await page.click('#'+id)
    await page.waitForSelector('#'+box,{timeout:13000})
    assert.equal(await page.isVisible('#deskSwapPreview'),id==='homeTab')
   }
   await page.selectOption('#netSelect',test?'mainnet':'testnet')
   await page.waitForFunction(()=>document.getElementById('activityFeed').offsetWidth>0)
   assert(page.url().endsWith('#'+(test?'mainnet':'testnet')+'/activity'))
   assert(!await page.isVisible('#deskSwapPreview'))
   console.log('routes verified',network,pt)
  }
  assert.deepEqual(proofs,[])
  assert.deepEqual(errors,[])
  assert.deepEqual(await page.evaluate(()=>window.transports),[])
 }catch(e){await trace();throw e}
 finally{await page.close()}
}
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 try{
  for(const network of process.env.BEFORE?['mainnet']:['mainnet','testnet']){
   try{await inspect(browser,network,process.env.LANG_UI==='pt')}catch(e){console.error(e);process.exitCode=1}
  }
 }finally{await browser.close()}
})()
