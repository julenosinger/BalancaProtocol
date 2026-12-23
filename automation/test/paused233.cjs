'use strict'
// Published V5, read-only. No wallet, connected account or state override.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const url='https://balanca-automation-preview.julenosinger.workers.dev/?v5=99801#testnet/overview'
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 const page=await browser.newPage({viewport:{width:1440,height:960},ignoreHTTPSErrors:process.env.PROXY_TEST_TLS==='1'})
 const file=process.argv[2],observed={url,at:new Date().toISOString(),orders:[],unexpected:[]}
 try{
  page.setDefaultTimeout(105000)
  page.on('request',req=>{
   if(req.url().includes('/api/v5/quote')||req.postData()?.includes('eth_send'))observed.unexpected.push(req.method())
  })
  const progress=setInterval(async()=>{
   try{console.log(await page.evaluate(()=>['protocolSource','forgeSize','v4Message','deskAmount','liveQuoteStatus','forgeStatus'].map(id=>{
    const el=document.getElementById(id);return el?.value??el?.textContent
   })))}catch{}
  },10000)
  progress.unref()
  page.on('close',()=>clearInterval(progress))
  page.on('pageerror',e=>{console.error(e.name,e.message.slice(0,120));observed.unexpected.push(e.name)})
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>document.querySelector('#protocolSource')?.textContent.includes('V5 · Elysium RPC'))
  for(const buy of [false,true]){
   if(buy)await page.click('#deskDownArrow')
   await page.fill('#deskAmount','0.000001')
   await page.waitForFunction(b=>{
    const text=document.getElementById('v4Message')?.textContent||''
    return text.includes('Market paused')&&text.includes(b?'Insufficient WHYPE':'Insufficient USDC')
   },buy)
   const status=await page.textContent('#v4Message')
   observed.orders.push({buy,status})
   await page.locator('#deskSwapPreview').screenshot({path:file+(buy?'-buy':'-sell')+'.png'})
  }
  assert.deepEqual(observed.unexpected,[])
 }finally{
  console.log(await page.evaluate(()=>document.querySelector('#v4Message')?.textContent))
  fs.writeFileSync(file+'.json',JSON.stringify(observed,null,2)+'\n')
  await browser.close()
 }
}
run().catch(e=>{console.error(e.message.slice(0,220));process.exitCode=1})
