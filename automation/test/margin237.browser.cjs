'use strict'
// Historical pre-registration UI case. Synthetic margin observation only.
// margin-registered239.browser.cjs separately checks the live Mainnet response.
// The EIP-1193 adapter only exposes an address and chain, never a signature.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright')
const {scope}=require('../activation21/route237.cjs')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const dir=process.argv[2]
fs.mkdirSync(dir,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 try{
  for(const network of ['mainnet','testnet']){
   const r=scope(network),p=await browser.newPage({ignoreHTTPSErrors:process.env.PROXY_TEST_TLS==='1',viewport:{width:1280,height:960}})
   p.setDefaultTimeout(45000)
   await p.addInitScript(({treasury,chain})=>{
    window.simAccount=treasury
    window.denied=[]
    window.ethereum={on(){},removeListener(){},request:async({method})=>{
     if(method==='eth_accounts')return [window.simAccount]
     if(method==='eth_chainId')return '0x'+chain.toString(16)
     window.denied.push(method);throw Error('No wallet operations')
    }}
   },{treasury:r.treasury,chain:r.chain})
   const historical=new URL('/api/v5/margin?network='+network,origin)
   let reads=0
   await p.route(historical.href,async route=>{
    assert.equal(route.request().method(),'GET')
    const stamp=Date.now()
    reads++
    await route.fulfill({status:200,headers:{'cache-control':'no-store'},json:{
     account:r.user,plan:r.plan,chain:r.chain,hyper:r.source,
     stamp,at:stamp,l1At:stamp,source:'Fixture · pre-registration',
     verified:true,registered:false,userExists:false,infoRole:false,mode:'disabled',
     free:'0',equity:'0',used:'0',maintenance:'0',perp:'0',spotFree:'0',
     operatorAgent:false,issue:'ACCOUNT_NOT_REGISTERED'
    }})
   })
   await p.goto(origin+'/?v5='+r.chain+'#'+network+'/liquidity',{waitUntil:'domcontentloaded'})
   await p.waitForFunction(()=>document.getElementById('hmMetrics').textContent.includes('USDC'))
   await p.locator('#hmAdd').click()
   await p.locator('#hmAmount').fill('10,00')
   await p.waitForFunction(()=>document.querySelector('#hmMessage').textContent.includes('not registered'))
   assert(reads>0,'The historical fixture must supply the margin response')
   assert.equal((await p.locator('#hmInfo dt').filter({hasText:/^Account Status$/}).locator('xpath=following-sibling::dd[1]').textContent()).trim(),'Not registered')
   assert((await p.textContent('#hmInfo')).includes(r.user))
   assert(await p.isDisabled('#hmReview'))
   assert(await p.isHidden('#hmClaim'))
   const message=await p.textContent('#hmMessage')
   await p.screenshot({path:dir+'/'+network+'-margin-review.png'})
   await p.evaluate(address=>{window.simAccount=address;window.dispatchEvent(new Event('balanca-wallet-session'))},r.amm)
   await p.waitForFunction(()=>!document.querySelector('#hmDialog').open&&document.querySelector('#hmAdd').hidden)
   const methods=await p.evaluate(()=>window.denied)
   assert(!methods.some(x=>/sign|send|requestaccounts/i.test(x)))
   console.log(network,'fixture pre-registration',message,'wrong account closed the review, no funds requested')
   await p.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
