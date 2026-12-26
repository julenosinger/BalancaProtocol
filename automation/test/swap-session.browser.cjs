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
async function archive(){
 const p=plans().mainnet,owner=p.roles.treasury,to=p.tokens[0]
 const data=erc.encodeFunctionData('balanceOf',[owner])
 for(const url of [p.rpc,'https://elysium-rpc.publicnode.com']){
  let id=0
  const read=async(method,...params)=>{
   assert(['eth_chainId','eth_getBlockByNumber','eth_call'].includes(method))
   const req={jsonrpc:'2.0',id:++id,method,params}
   const r=await fetch(url,{method:'POST',body:JSON.stringify(req),redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'}})
   const v=await r.json()
   if(v.error)throw Error('HTTP '+r.status+' · '+v.error.code)
   assert.equal(v.id,req.id)
   return v.result
  }
  try{
   assert.equal(+await read('eth_chainId'),99901)
   for(const height of [31513001,31533246,31536208,31536624]){
    const b=E.toQuantity(height)
    const [header,balance,allowance]=await Promise.all([read('eth_getBlockByNumber',b,false),read('eth_call',{to,data},b),
     read('eth_call',{to,data:erc.encodeFunctionData('allowance',[owner,p.amm])},b)])
    assert(header.number===b&&/^0x[0-9a-f]{64}$/i.test(balance)&&/^0x[0-9a-f]{64}$/i.test(allowance))
    console.log('archive',url,height,header.hash,'balance',E.formatEther(balance),'allowance',E.formatEther(allowance))
   }
  }catch(e){console.log('archive unavailable',url,e.message.slice(0,80))}
 }
}
async function inspect(browser,network){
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
 const capture=name=>page.screenshot({path:root+'/'+network+'-'+name+'.png',animations:'disabled',fullPage:true})
 const trace=async()=>console.log(network,JSON.stringify({proofs,errors,view:await page.evaluate(()=>['deskWallet','liveQuoteStatus','v4Message','txHeading','txClock','txBadge','txReview'].map(k=>document.getElementById(k)?.innerText?.slice(0,250)))}))
 const geometry=()=>page.evaluate(()=>['deskStrategyPlot','deskPerformance','deskSwapPreview'].map(k=>document.getElementById(k).getBoundingClientRect().height))
 try{
  await page.goto(origin+'/?v5='+p.chain+(test?'&lang=pt':'')+'#'+network+'/overview',{waitUntil:'domcontentloaded'})
  await page.click('#swapConnect')
  await page.waitForFunction(()=>document.getElementById('address').innerText.trim().startsWith('0x'))
  await page.waitForFunction(()=>/^\d/.test(document.getElementById('swapWalletWHYPE').textContent)&&document.getElementById('deskCosts').textContent.includes('0.1%'))
  assert.equal(await page.locator('#baseBox #swapWalletWHYPE').count(),1)
  assert.equal(await page.locator('#quoteBox #swapWalletUSDC').count(),1)
  assert.equal(await page.locator('#baseBox .swapParts button').count(),3)
  assert.equal(await page.locator('#deskWallet dl').count(),0)
  if(!test){
   for(const [id,f] of [['#swap25',0.25],['#swap50',0.50],['#swapMax',1]]){
    await page.click(id)
    const n=Number(await page.inputValue('#deskAmount'))
    const wallet=Number(await page.innerText('#swapWalletWHYPE'))
    assert(n>0&&n<=wallet*f&&n<=0.005)
   }
   await page.fill('#deskAmount','')
   await page.waitForTimeout(100)
  }
  const before=await geometry()
  await page.fill('#deskAmount','0,001')
  await page.click('#quickRefresh')
  if(test){
   await page.click('#deskReview')
   await page.waitForFunction(()=>/paused|pausado/i.test(document.getElementById('v4Message').textContent))
   assert(!await page.isVisible('#txConfirm'))
   if(await page.isVisible('#txCancel'))await page.click('#txCancel')
   await page.evaluate(()=>document.querySelector('input[name=theme][value=Light]').click())
   await page.setViewportSize({width:390,height:844})
   await page.waitForTimeout(200)
   assert(await page.evaluate(()=>document.documentElement.lang==='pt-BR'&&document.body.classList.contains('light')))
   await capture('paused-pt-light')
   console.log('Testnet pause verified',proofs)
  }else{
   await page.waitForFunction(()=>/^\d/.test(document.querySelector('#deskReceive').textContent))
   await page.waitForTimeout(1500)
   assert.equal(proofs.length,0,'typing must not reserve a signed order')
   // Open a contract quote explicitly without starting the review.
   await page.click('#tradeTab')
   await page.fill('#forgeSize','0.001')
   await page.click('#forgeQuote')
   await page.waitForSelector('#v4Result dd')
   // Verify the actual expanded Overview layout in a separate review below.
   assert(proofs.some(x=>x.signatures===4))
   await page.waitForFunction(()=>/expired/i.test(document.getElementById('quoteClock').textContent))
   await page.waitForTimeout(6500)
   await page.click('#homeTab')
   await page.fill('#deskAmount','0.001')
   await page.waitForTimeout(450)
   const after=await geometry()
   assert(after[2]>before[2])
   assert.deepEqual(after.slice(0,2),before.slice(0,2))
   console.log('quote expanded, chart fixed',before,after)
   await capture('quote-desktop')
   await page.setViewportSize({width:390,height:844})
   await page.waitForTimeout(300)
   await capture('quote-mobile')
   await page.click('#deskDownArrow')
   await page.waitForSelector('#quoteBox #swapMax')
   assert.equal(await page.locator('#quoteBox #deskAmount').count(),1)
   assert.equal(await page.locator('#baseBox #deskReceive').count(),1)
   await page.fill('#deskAmount','0.074')
   await page.waitForFunction(()=>/^\d/.test(document.getElementById('deskReceive').textContent))
   await capture('buy-mobile')
   await page.click('#deskDownArrow')
   await page.fill('#deskAmount','0.001')
   await page.setViewportSize({width:1440,height:1024})
   // Request fresh evidence after the expired contract quote.
   await page.click('#deskReview')
   await page.waitForSelector('#txConfirm',{state:'visible'})
   assert.equal(await page.innerText('#txBadge'),'Swap')
   assert(new Set(proofs.filter(x=>x.signatures===4).map(x=>x.block)).size>=2)
   await capture('fresh-review')
   await page.evaluate(next=>window.changeAccount(next),E.getAddress(E.id('PROMMX change account test').slice(-40)))
   await page.waitForFunction(()=>document.getElementById('txConfirm').hidden&&/Cancelled/.test(document.getElementById('txReview').textContent))
   await capture('account-changed')
   console.log('Proof refreshed, review cancelled on account change',JSON.stringify(proofs))
  }
  await trace()
  assert.deepEqual(await page.evaluate(()=>window.transports),[])
  assert.deepEqual(errors,[])
 }catch(e){await trace();await capture('diagnostic');throw e}
 finally{await page.close()}
}
;(async()=>{
 await archive()
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 try{
  for(const network of ['testnet','mainnet']){
   try{await inspect(browser,network)}catch(e){console.error(e.message.slice(0,350),e.stack.split('\n').slice(1,3));process.exitCode=1}
  }
 }finally{await browser.close()}
})()
