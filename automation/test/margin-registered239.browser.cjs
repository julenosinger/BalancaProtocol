'use strict'
// Public evidence with a read-only EIP-1193 address adapter, not a live extension or signature.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright')
const {scope}=require('../activation21/route237.cjs')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const dir=process.argv[2]
fs.mkdirSync(dir,{recursive:true})
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 try{
  for(const network of ['mainnet']){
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
   const pending=p.waitForResponse(x=>{const u=new URL(x.url());return u.pathname==='/api/v5/margin'&&u.searchParams.get('network')===network})
   await p.goto(origin+'/?v5='+r.chain+'#'+network+'/liquidity',{waitUntil:'domcontentloaded'})
   await p.waitForFunction(()=>document.getElementById('hmMetrics').textContent.includes('USDC'))
   await p.locator('#hmAdd').click()
   await p.locator('#hmAmount').fill('10,00')
   const d=await (await pending).json()
   console.log('Registration',d.chain,d.verified,d.registered,d.infoRole,d.userExists,d.mode)
   assert(d.chain===r.chain&&d.plan===r.plan&&d.account===r.user&&d.hyper===r.source)
   assert(d.verified===true&&d.registered===true&&d.infoRole===true&&d.userExists===true)
   assert.equal((await p.locator('#hmInfo dt').filter({hasText:/^Account Status$/}).locator('xpath=following-sibling::dd[1]').textContent()).trim(),'Registered')
   const msg=await p.textContent('#hmMessage')
   if(d.mode!=='default')assert.equal(msg,'Verify registration and standard Perps account mode on Hyperliquid.')
   else assert.match(msg,/^Connect the dedicated account to verify control before using Treasury funds\.|^Refresh the current V5 mandate\./)
   assert((await p.textContent('#hmInfo')).includes(r.user))
   assert(await p.isDisabled('#hmReview'))
   assert(await p.isHidden('#hmClaim'))
   const message=await p.textContent('#hmMessage')
   await p.screenshot({path:dir+'/'+network+'-margin-review.png'})
   await p.evaluate(address=>{window.simAccount=address;window.dispatchEvent(new Event('balanca-wallet-session'))},r.amm)
   await p.waitForFunction(()=>!document.querySelector('#hmDialog').open&&document.querySelector('#hmAdd').hidden)
   const methods=await p.evaluate(()=>window.denied)
   assert(!methods.some(x=>/sign|send|requestaccounts/i.test(x)))
   console.log(network,message,'wrong account closed the review, no funds requested')
   await p.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
