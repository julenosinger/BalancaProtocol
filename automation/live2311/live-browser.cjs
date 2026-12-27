'use strict'
// Chrome against the actual preview. No provider injection, signatures or RPC interception.
const fs=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright')
const origin='https://prommx-2311-preview.julenosinger.workers.dev'
const money=require('../../vault/node_modules/ethers')
const out='browser2311'
fs.mkdirSync(out,{recursive:true})
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'})
 const results=[]
 try{
  for(const width of [1440,768,390]){
   const page=await browser.newPage({viewport:{width,height:width===390?864:1000},locale:'pt-BR',colorScheme:'dark'})
   page.on('response',async r=>{
   if(r.url().endsWith('/intent/fees')){
    const value=await r.json().catch(()=>({}))
    console.log('OFFER2311',width,r.status(),value.error||'-',value.until?value.until-Date.now():'-')
   }
  })
   const errors=[]
   page.setDefaultTimeout(30000)
   page.on('pageerror',e=>errors.push(e.message.slice(0,148)))
   try{
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'})
    await page.waitForSelector('#deskAmount:visible')
    assert.equal(await page.getAttribute('html','lang'),'en')
    const flags=await page.evaluate(async()=>Promise.all(['/api/intent/status','/intent/fees'].map(async path=>{const r=await fetch(path,{cache:'no-store'});return r.json()})))
    console.log('FLAGS2311',width,flags[0].phase,flags[0].execution,flags[1].chain,flags[1].gasEstimateWei,flags[1].error)
    assert.equal(flags[0].phase,'2.3.11')
    assert(flags[0].execution&&flags[0].approval&&flags[0].relayer)
    assert.equal(flags[1].chain,99901)
    await page.locator('#deskDownArrow').click()
    await page.fill('#deskAmount','0,06')
    await page.waitForFunction(()=>document.querySelector('#deskCosts').textContent.includes('Executor included')&&document.querySelector('#liveQuoteStatus').textContent.includes('High fee'))
    const swap=await page.locator('#deskCosts').innerText()
    console.log('COST2311',width,swap.replaceAll('\n',' '))
    assert.match(swap,/To AMM/);assert.match(swap,/Est. total debit/)
    assert.match(swap,/Est. executor gas\s+[0-9.]+ HYPE/)
    await page.screenshot({path:out+'/fees-'+width+'.png',fullPage:true})
    await page.click('#readTab')
    await page.waitForSelector('#lpPool2311:visible')
    assert.equal(await page.innerText('#lpLive2311'),'Not deployed')
    assert.equal(await page.locator('#lpPool2311 button').count(),0)
    await page.screenshot({path:out+'/liquidity-'+width+'.png',fullPage:true})
    await page.click('#lpAdd')
    await page.waitForSelector('#capitalPair:visible')
    assert.equal(await page.inputValue('#lpMethod'),'dual')
    assert(await page.isVisible('#lpAmount')&&await page.isVisible('#capitalQuote'))
    assert(await page.isDisabled('#lpSubmit')&&await page.isDisabled('#capitalQuoteMax'))
    await page.waitForFunction(()=>document.getElementById('capitalSummary').textContent.includes('ratio'))
    await page.fill('#lpAmount','0.001')
    const value=await page.inputValue('#capitalQuote')
    assert(money.parseUnits(value,6)>0n)
    await page.fill('#lpAmount','0,001')
    assert.equal(await page.inputValue('#capitalQuote'),value)
    const observed=await page.evaluate(()=>{
     const input=document.querySelector('#capitalQuote'),other=document.querySelector('#lpAmount'),data=[]
     for(let i=0;i<100;i++){
      const v=String(50000+i).padStart(6,'0'),start=performance.now()
      input.value='0,'+v;input.dispatchEvent(new Event('input',{bubbles:true}))
      data.push({ms:performance.now()-start,base:other.value,quote:input.value})
     }
     const reserves=Array.from(document.querySelectorAll('#lpEstimate dd')).slice(0,2).map(e=>e.textContent.split(' ')[0])
     return {reserves,data}
    })
    const b=money.parseUnits(observed.reserves[0],18),q=money.parseUnits(observed.reserves[1],6)
    for(const row of observed.data){
     const n=money.parseUnits(row.quote.replace(',','.'),6)
     assert.equal(money.parseUnits(row.base,18),(n*b+q-1n)/q)
    }
    assert.equal(money.parseUnits(value,6),(1000000000000000n*q+b-1n)/b)
    const times=observed.data.map(r=>Math.round(1000*r.ms)).sort((a,b)=>a-b)
    console.log('BILATERAL2311',width,JSON.stringify({reserves:observed.reserves,output:value,n:times.length,p50us:times[49],p95us:times[94],p99us:times[98]}))
    for(const mode of ['Dark','Light','System']){
     await page.evaluate(m=>document.querySelector('input[name=theme][value='+m+']').click(),mode)
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
     await page.locator('#lpForm').screenshot({path:out+'/add-'+width+'-'+mode+'.png',animations:'disabled'})
    }
    await page.fill('#capitalQuote','0.0000001')
    assert.equal(await page.inputValue('#lpAmount'),'')
    assert(await page.isDisabled('#lpSubmit'))
    await page.selectOption('#lpMethod','single')
    assert(await page.isHidden('#capitalPair')&&await page.isVisible('#lpAmount'))
    await page.click('#lpRemove')
    assert(await page.isHidden('#capitalPair')&&await page.isVisible('#lpAmount'))
    await page.fill('#lpAmount','0.0005')
    assert(await page.isDisabled('#lpSubmit'))
    await page.locator('#lpForm').screenshot({path:out+'/remove-'+width+'.png'})
    await page.click('#eventsTab');assert(await page.isHidden('#deskAmount')&&await page.isHidden('#capitalPair'))
    if(width===390){
     await page.evaluate(()=>document.querySelector('[data-language=pt]').click())
     await page.waitForFunction(()=>document.documentElement.lang==='pt-BR')
     await page.reload({waitUntil:'domcontentloaded'})
     await page.waitForFunction(()=>document.documentElement.lang==='pt-BR')
     await page.click('#readTab');await page.click('#lpAdd')
     await page.waitForSelector('#capitalPair:visible')
     assert.match(await page.innerText('#lpMethodNote'),/dois|Dois/)
     await page.locator('#lpForm').screenshot({path:out+'/pt-mobile.png'})
    }
    assert.deepEqual(errors,[])
    results.push({width,swap,observed})
   }catch(e){
    console.log('FAIL2311',width,e.message.slice(0,165),errors.slice(-2),await page.evaluate(()=>['lpNotice','lpBlock','lpMethodNote','capitalSummary','capitalHint','liveQuoteStatus','deskCosts','lpStatus','address'].map(id=>document.getElementById(id)?.textContent?.slice(0,350))))
    await page.screenshot({path:out+'/failure-'+width+'.png',fullPage:true}).catch(()=>{})
    throw e
   }finally{await page.close()}
  }
  const direct=await browser.newPage({viewport:{width:390,height:864}})
  await direct.goto(origin+'/?v5=99901#mainnet/liquidity',{waitUntil:'domcontentloaded'})
  await direct.click('#lpAdd')
  await direct.waitForSelector('#capitalPair:visible')
  assert.equal(await direct.inputValue('#netSelect'),'mainnet')
  console.log('LINK2311',direct.url())
  await direct.close()
  fs.writeFileSync(out+'/live.json',JSON.stringify(results,null,2))
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message.slice(0,200),e.stack.split('\n').filter(l=>l.includes('live-browser.cjs:')).slice(-2));process.exitCode=1})
