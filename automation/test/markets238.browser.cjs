'use strict'
// Cold browser measurements. Stop at the indicative price or the Testnet
// pause. Never invoke a signature or send method, even with the local adapter.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {plans}=require('../v5/runtime234.cjs')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
async function inspect(browser,network,buy,i){
 const p=plans()[network],test=network==='testnet',owner=p.roles.treasury
 const page=await browser.newPage({viewport:i%2?{width:390,height:844}:{width:1440,height:1024},colorScheme:'dark',reducedMotion:'reduce'})
 page.setDefaultTimeout(70000)
 const errors=[],proofs=[]
 page.on('pageerror',e=>errors.push(e.message.slice(0,200)))
 page.on('response',async r=>{
  if(r.url().endsWith('/api/v5/quote')){
   const data=await r.json().catch(()=>null)
   proofs.push({status:r.status(),signatures:data?.signatures?.length,block:data?.block?.number,error:data?.error})
  }
 })
 await page.addInitScript(({chain,address,rpc,mobile})=>{
  const events=new Map(),start=performance.now()
  const m=window.timed={envelopes:0,methods:0,throttles:0}
  const now=()=>Math.round(performance.now()-start)
  const f=window.fetch
  window.fetch=async function(url,o){
   let count=0
   try{count=[JSON.parse(o.body)].flat().filter(x=>x?.jsonrpc==='2.0').length}catch{}
   if(count){m.methods+=count;m.envelopes++}
   const r=await f(url,o)
   if(r.status===429)m.throttles++
   return r
  }
  document.addEventListener('click',e=>{
   if(e.target.closest('button')?.id==='swapConnect')m.start=now()
   if(e.target.closest('button')?.id==='deskReview')m.review=now()
  },true)
  document.addEventListener('input',e=>{if(e.target.id==='deskAmount')m.input=now()},true)
  const watch=()=>{
   const tx=k=>document.getElementById(k)?.innerText||''
   if(m.start&&m.balance==null&&['WHYPE','USDC','HYPE'].every(k=>/^\d/.test(tx('swapWallet'+k))))m.balance=now()-m.start
   if(m.input&&m.indicative==null&&/^\d/.test(tx('deskReceive')))m.indicative=now()-m.input
   if(m.review&&m.blocked==null&&/paused|pausado/i.test(tx('v4Message')))m.blocked=now()-m.review
   requestAnimationFrame(watch)
  }
  requestAnimationFrame(watch)
  window.transports=[]
  window.changeAccount=next=>{address=next;events.get('accountsChanged')?.forEach(fn=>fn([next]))}
  window.ethereum={isRabby:!mobile,isMetaMask:mobile,on(k,f){if(!events.has(k))events.set(k,new Set());events.get(k).add(f)},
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
 },{chain:p.chain,address:owner,rpc:p.rpc,mobile:i%2})
 try{
  const lang=i%2?'pt':'en'
  await page.goto(origin+'/?v5='+p.chain+'&lang='+lang+'#'+network+'/overview',{waitUntil:'domcontentloaded'})
  await page.click('#swapConnect')
  await page.waitForFunction(()=>window.timed.balance!=null&&document.querySelector('#deskCosts')?.innerText.includes('0.1%'))
  if(buy)await page.click('#deskDownArrow')
  await page.fill('#deskAmount',buy?'0.074':'0.001')
  if(test){
   // A market previously paused may have been reopened. No proof requests
   // are required for this test. Stop on drift, before requesting review.
   await page.waitForFunction(()=>/paused|pausado/i.test(document.getElementById('liveQuoteStatus')?.innerText))
   await page.click('#deskReview')
   await page.waitForFunction(()=>window.timed.blocked!=null)
   assert(!await page.isVisible('#txConfirm'))
  }else await page.waitForFunction(()=>window.timed.indicative!=null)
  const info=await page.evaluate(()=>({...window.timed,methodsOther:window.transports,display:document.getElementById('liveQuoteStatus').innerText.slice(0,150)}))
  console.log('latencyRead',JSON.stringify({chain:p.chain,lang,i,buy,...info}))
  if(test&&lang==='pt'){
   assert.doesNotMatch(info.display,/Indicative|insufficient depth|Paused/)
   assert.doesNotMatch(await page.innerText('#v4Message'),/Mark \/ oracle gap above 1%/)
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(info.methodsOther,[])
  assert.deepEqual(proofs,[])
 }finally{await page.close()}
}
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 try{
  for(let i=0;i<4;i++)for(const network of ['mainnet','testnet']){
   await inspect(browser,network,i>=2,i)
   await new Promise(resolve=>setTimeout(resolve,1700))
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
