'use strict'
// Public smoke. No wallet, no injected responses, no financial writes.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const out=process.argv[2]
fs.mkdirSync(out,{recursive:true})
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 try{
  for(const [key,chain] of [['mainnet',99901],['testnet',99801]]){
   const p=await b.newPage({ignoreHTTPSErrors:process.env.PROXY_TEST_TLS==='1',viewport:{width:1440,height:1000}})
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.setDefaultTimeout(80000)
   const capture=async name=>p.screenshot({path:out+'/'+key+'-'+name+'.png',fullPage:true,animations:'disabled'})
   try{
    await p.goto(origin+'/?v5='+chain+'#'+key+'/liquidity',{waitUntil:'domcontentloaded'})
    await p.waitForSelector('#hedgeMargin')
    await p.waitForFunction(()=>document.querySelector('#hmMetrics').textContent.includes('10.0 USDC')&&document.querySelector('#hmSource').textContent.includes('HyperEVM'))
    assert.match(await p.title(),/PROMMX/)
    assert(!await p.isVisible('#hmAdd'))
    assert(!/Balança/.test(await p.innerText('body')))
    for(const [w,h] of [[1440,1000],[768,1024],[390,844]]){
     await p.setViewportSize({width:w,height:h})
     await p.waitForTimeout(250)
     const geometry=await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,document.getElementById('hedgeMargin').getBoundingClientRect().right])
     console.log(key,geometry,await p.innerText('#hmHealth'))
     assert(geometry[2]<=w+1)
     await capture('liquidity-'+w)
     await p.locator('#hmAccount').click()
     assert((await p.innerText('#hmInfo')).includes(require('../v5/releases234.cjs').record(chain).input.account))
     await p.screenshot({path:out+'/'+key+'-account-'+w+'.png',animations:'disabled'})
     await p.keyboard.press('Escape')
    }
    await p.setViewportSize({width:1440,height:1000})
    await p.click('#hmHistory')
    await p.waitForFunction(()=>document.querySelector('#hmMessage').textContent.includes('24h'))
    await capture('funding')
    await p.keyboard.press('Escape')
    for(const tab of ['home','balance','trade','events','risk']){
     await p.click('#'+tab+'Tab')
     await p.waitForTimeout(800)
     assert.equal(await p.getAttribute('#'+tab+'Tab','aria-pressed'),'true')
     await capture(tab)
    }
    await p.click('#hmRisk')
    assert(await p.isVisible('#hedgeMargin'))
    assert.deepEqual(errors,[])
    console.log(key,'public access, six tabs and risk shortcut PASS')
   }catch(e){
    console.error(key,errors,(await p.innerText('#hedgeMargin').catch(()=>'' )).slice(0,430),e.message)
    await capture('failure')
    process.exitCode=1
   }finally{await p.close()}
  }
 }finally{await b.close()}
})()