'use strict'
// Public smoke test. No provider injection, wallet or write calls.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const root=(process.env.PROMMX_PREVIEW==='1'?'https://prommx-237-preview.julenosinger.workers.dev/':'https://balanca-automation-preview.julenosinger.workers.dev/')
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 try{
  const results=[]
  for(const [key,chain] of [['mainnet',99901],['testnet',99801]]){
   const page=await browser.newPage({ignoreHTTPSErrors:process.env.PROXY_TEST_TLS==='1',viewport:{width:1440,height:1080}})
   page.setDefaultTimeout(65000)
   const errors=[],seen=[]
   page.on('pageerror',e=>errors.push(e.name))
   page.on('response',r=>{if(r.url().includes('/api/v5/history'))seen.push(r.status())})
   await page.goto(root+'?v5='+chain+'#'+key+'/overview',{waitUntil:'domcontentloaded'})
   const view=()=>page.evaluate(()=>{
    const el=document.querySelector('#deskStrategyPlot'),s=el.querySelector('[data-series=observed]')
    return {description:el.getAttribute('aria-label'),type:s?.nodeName,painted:s&&el.getClientRects().length>0&&s.getTotalLength()>0&&getComputedStyle(s).visibility==='visible',segments:s?.getAttribute('d')?.length,empty:s?null:el.textContent.slice(0,65)}
   })
   const check=async()=>{const x=await view();assert(x.type&&x.painted,'Expected measured series '+JSON.stringify(x));return x}
   try{
    // A flat SVG path has zero bounding box height. Verify the actual
    // length, painted stroke, and visible SVG viewport for equal-value samples.
    await page.waitForSelector('#deskStrategyPlot')
    await page.waitForFunction(()=>{const s=document.querySelector('#deskStrategyPlot [data-series=observed]')
     return s&&s.getTotalLength()>0&&(s.tagName==='circle'?getComputedStyle(s).fill!=='none':getComputedStyle(s).stroke!=='none')})
    const series=[]
    for(const b of await page.locator('#deskPeriods button').all()){
     await b.click()
     series.push(await check())
    }
    assert.equal(series.length,3)
    for(const id of ['plotHedge','deskExposure','deskRatio','plotPool']){
     await page.locator('#'+id).click()
     series.push(await view())
    }
    assert(series[3].type&&series[4].type)
    if(key==='mainnet')assert(series[5].painted)
    else if(!series[5].painted)assert.match(series[5].empty,/No inventory to hedge|Waiting for verified hedge ratio/)
    assert(seen.includes(200))
    await page.locator('#deskAmount').fill('0,001')
    const input=()=>page.evaluate(()=>({asset:document.getElementById('deskAmount').closest('#baseBox,#quoteBox')?.id,
      unit:document.getElementById('deskAmount').ariaLabel,direction:document.getElementById('forgeDirection').value,
      stage:document.getElementById('liveQuoteStatus').textContent,receive:document.getElementById('deskReceive').textContent}))
    const observed=async()=>page.waitForFunction(()=>/^\d/.test(document.querySelector('#deskReceive').textContent))
    await observed()
    const sell=await input()
    assert.equal(sell.asset,'baseBox')
    await page.locator('#deskDownArrow').click()
    await page.locator('#deskAmount').fill('0.070268')
    await observed()
    const buy=await input()
    assert.equal(buy.asset,'quoteBox');assert.equal(buy.direction,'buy')
    assert.equal(+sell.receive>0,true)
    assert.equal(+buy.receive>0,true)
    assert.deepEqual(errors,[])
    results.push({key,chain,series,sell,buy,seen,errors})
   }catch(e){console.error(key,seen,await view(),errors);throw e}
   await page.close()
  }
  return results
 }finally{await browser.close()}
}
if(require.main===module)run().then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e);process.exitCode=1})
