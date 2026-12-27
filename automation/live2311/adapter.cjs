'use strict'
// Real public data with a deliberately read-only EIP-1193 adapter.
// The browser can cancel a review but cannot request a signature or submit a transaction.
const fs=require('node:fs'),a=require('node:assert/strict')
const {chromium}=require('playwright')
const site='https://prommx-2311-preview.julenosinger.workers.dev'
const sell='0x6903eB5d8796f60554f8AD9cfD64C920F6230C57',buy='0x003337e5FC6E292518Fe382F549ea3233e5Cc98a'
const E=require('../../vault/node_modules/ethers')
const out='adapter2311'
fs.mkdirSync(out,{recursive:true})
async function test(browser,id,width){
 const page=await browser.newPage({viewport:{width,height:900}})
 page.on('response',async r=>{
   if(r.url().endsWith('/intent/fees')){
    const value=await r.json().catch(()=>({}))
    console.log('OFFER2311',width,r.status(),value.error||'-',value.until?value.until-Date.now():'-')
   }
  })
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message.slice(0,140)))
 await page.addInitScript(({id,sell})=>{
  let user=sessionStorage.getItem('test-viewer')||sell,chain=99901
  const listeners=new Map(),on=(k,f)=>{if(!listeners.has(k))listeners.set(k,new Set());listeners.get(k).add(f)}
  window.attempted=[]
  const provider={on,removeListener:(k,f)=>listeners.get(k)?.delete(f),isRabby:id==='Rabby',isMetaMask:id==='MetaMask',request:async({method})=>{
   if(method==='eth_accounts'||method==='eth_requestAccounts')return [user]
   if(method==='eth_chainId')return '0x'+chain.toString(16)
   window.attempted.push(method)
   throw Error('Read adapter rejected '+method)
  }}
  window.ethereum=provider
  window.scopeChange=(address,n)=>{
   const accountChanged=user!==address
   user=address;sessionStorage.setItem('test-viewer',user);chain=n
   for(const fn of listeners.get(accountChanged?'accountsChanged':'chainChanged')||[])fn(accountChanged?[user]:'0x'+chain.toString(16))
  }
 },{id,sell})
 try{
  await page.goto(site+'/',{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#deskAmount:visible')
  const connectedAt=Date.now()
  await page.click('#connect')
  await page.waitForFunction(a=>document.getElementById('address').textContent===a,sell)
  console.log('WALLET_SCOPE2311',id,Date.now()-connectedAt)
  await page.click('#deskDownArrow')
  await page.fill('#deskAmount','0.100000')
  await page.waitForFunction(()=>document.querySelector('#deskCosts').textContent.includes('Est. total debit'))
  const elapsed=await page.evaluate(async()=>{
   const now=performance.now()
   document.getElementById('deskReview').click()
   while(performance.now()-now<30000){
    const d=document.querySelector('#txReview[open]')
    if(d&&d.querySelector('#txConfirm')?.offsetWidth>0&&d.innerText.includes('Executor share of debit'))
     return Math.ceil(performance.now()-now)
    await new Promise(r=>setTimeout(r,20))
   }
   return null
  })
  a(elapsed!==null,'Review did not open')
  const review=await page.locator('#txReview').innerText()
  a.match(review,/Approve|approval/i)
  await page.locator('#txReview').screenshot({path:out+'/'+id+'-review.png'})
  await page.click('#txCancel')
  a(await page.isHidden('#txReview'))
  console.log('ADAPTER2311 review',JSON.stringify({id,width,elapsed,action:'cancel',walletSignature:false}))
  await page.click('#readTab');await page.click('#lpAdd')
  await page.waitForFunction(()=>!document.querySelector('#capitalBaseMax').disabled)
  for(const part of ['Base','Quote']){
   await page.click('#capital'+part+'Max')
   const fields=await page.evaluate(()=>['lpAmount','capitalQuote','capitalBaseBalance','capitalQuoteBalance','capitalHint','lpEstimate'].map(i=>{
     const x=document.getElementById(i)
     if(i==='lpEstimate')return [...x.querySelectorAll('dd')].slice(0,2).map(o=>o.textContent.split(' ')[0])
     return x.value??x.textContent
   }))
   const [b,q,w,u,h,[rb,rq]]=fields
   const wh=E.parseUnits(w.split(' ').at(-1),18),us=E.parseUnits(u.split(' ').at(-1),6)
   const base=E.parseUnits(b,18),quote=E.parseUnits(q,6)
   const B=E.parseUnits(rb,18),Q=E.parseUnits(rq,6)
   a(base>0n&&base<=wh&&quote>0n&&quote<=us&&(base===wh||quote===us))
   a(base*Q-quote*B<Q&&base*Q-quote*B> -B)
   a.match(h,/Treasury/);a(await page.isDisabled('#lpSubmit'))
   console.log('MAX2311',id,part,b,q,h)
  }
  await page.locator('#lpForm').screenshot({path:out+'/'+id+'-max.png'})
  await page.evaluate(address=>window.scopeChange(address,99901),buy)
  await page.waitForFunction(a=>document.getElementById('address').textContent===a,buy)
  a(await page.isHidden('#lpForm'));a.equal(await page.inputValue('#lpAmount'),'')
  await page.evaluate(address=>window.scopeChange(address,99801),buy)
  await page.waitForFunction(()=>document.getElementById('accountMenu').classList.contains('wrong'))
  a(await page.isHidden('#lpForm'))
  await page.evaluate(address=>window.scopeChange(address,99901),buy)
  await page.waitForFunction(a=>document.getElementById('address').textContent===a,buy)
  a(!(await page.evaluate(()=>window.attempted)).some(n=>/sign|send|wallet_/i.test(n)))
  await page.reload({waitUntil:'domcontentloaded'})
  await page.waitForFunction(a=>document.getElementById('address').textContent===a,buy)
  a.deepEqual(errors,[])
  console.log('ADAPTER2311 scoped',id,'reconnected')
 }catch(e){
  await page.screenshot({path:out+'/'+id+'-problem.png'}).catch(()=>{});console.log('ADAPTER2311 failed',id,e.message.slice(0,180),errors,await page.evaluate(()=>['address','liveQuoteStatus','txHeading','txBadge','txReview','deskCosts','deskReview','v4Message','lpBlock','lpNotice','capitalHint','walletState'].map(i=>document.getElementById(i)?.textContent.slice(0,160)).concat([document.querySelector('#txReview [role=status]')?.textContent?.slice(0,180)])))
  throw e
 }finally{
  const attempted=await page.evaluate(()=>window.attempted||[]);await page.close()
  a(!attempted.some(n=>/sign|send|wallet_/i.test(n)))
 }
}
;(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'})
 let fails=0
 try{for(const [id,width] of [['Rabby',390],['MetaMask',1440]]){
   try{await test(browser,id,width)}catch(e){console.log('UNSUCCESSFUL',id,e.stack.split('\n').filter(s=>s.includes('adapter.cjs:')).slice(0,2));fails++}
 }}finally{await browser.close()}
 a.equal(fails,0)
})().catch(e=>{console.error(e.message.slice(0,150));process.exitCode=1})
