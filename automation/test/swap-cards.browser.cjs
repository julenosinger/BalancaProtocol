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
  const file=name+(pt?'-pt':'-en')
  const opt={path:root+'/'+file+'.jpg',type:'jpeg',quality:88,animations:'disabled'}
  const img=card?await page.locator('#deskSwapPreview').screenshot(opt):await page.screenshot({...opt,fullPage:true})
  if(process.env.SCREEN_LOG==='1'){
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
  const original=await geometry()
  for(const [i,width] of [1440,390].entries()){
   await page.setViewportSize({width,height:i?844:1024})
   if(i)await page.click('#deskDownArrow')
   await page.fill('#deskAmount',i?'0,074':'0,001')
   await page.waitForFunction(()=>/^\d/.test(document.getElementById('deskReceive').textContent))
   await page.waitForTimeout(500)
   const stats=await page.evaluate(()=>{
    const $=q=>document.querySelector(q)
    const box=$('#deskAmount').closest('.amountBox'),out=$('#deskReceive').closest('.amountBox')
    const bounds=el=>{const r=el.getBoundingClientRect();return [r.x,r.x+r.width,r.y,r.y+r.height]}
    const inline=(box,node)=>{
     const [l,r,t,b]=bounds(box),[x,y,a,z]=bounds(node)
     return x>=l-1&&y<=r+1&&a>=t&&z<=b+1
    }
    return {pay:box.innerText,receive:out.innerText,gas:$('#deskWallet').innerText,
     card:bounds($('#deskSwapPreview')),body:document.documentElement.scrollWidth,
     fits:inline(box,box.querySelector('.swapInline'))&&inline(out,out.querySelector('.swapInline'))&&
      [...box.querySelectorAll('button')].every(b=>inline(box,b))&&
      bounds(box.querySelector('.swapInline'))[2]>=bounds($('#deskAmount'))[3]-1,
     direction:$('#forgeDirection').value,lang:document.documentElement.lang}
   })
   console.log('layout',width,JSON.stringify(stats))
   await capture('inline-'+width,true)
   if(!i&&!pt)await capture('desktop',false)
   assert.equal(stats.direction,i?'buy':'sell')
   assert.equal(stats.fits,true)
   assert(await page.evaluate(()=>{
    const b=document.getElementById('swapWalletWHYPE'),gas=document.getElementById('swapWalletHYPE')
    return [b,gas].every(el=>getComputedStyle(el).display==='inline'&&parseFloat(getComputedStyle(el).fontSize)<=14)
   }))
   assert(stats.body<=width+1)
   assert.match(stats.pay,pt?/Saldo/:/Balance/)
   assert.match(stats.receive,pt?/Saldo/:/Balance/)
   assert.match(stats.pay,/25%/)
   assert.match(stats.pay,/50%/)
   assert.match(stats.pay,/MAX/)
   assert(!stats.receive.includes('MAX'))
   assert.match(stats.pay,i?/USDC/:/WHYPE/)
   if(!i)assert.deepEqual((await geometry()).slice(0,2),original.slice(0,2))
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
  for(const pt of [false,true]){
   try{await inspect(browser,'mainnet',pt)}catch(e){console.error(e);process.exitCode=1}
  }
 }finally{await browser.close()}
})()
