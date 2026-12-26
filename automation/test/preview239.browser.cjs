'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {plans}=require('../v5/runtime234.cjs')
const origin='https://prommx-239-preview.julenosinger.workers.dev'
async function check(browser,network){
 const pt=network==='testnet'
 const p=plans()[network],owner=p.roles.treasury
 const page=await browser.newPage({viewport:pt?{width:390,height:844}:{width:1440,height:1024},locale:'pt-BR',colorScheme:pt?'light':'dark'})
 const errors=[],writes=[]
 page.setDefaultTimeout(50000)
 page.on('pageerror',e=>errors.push(e.message.slice(0,130)))
 page.on('request',r=>{if(r.url().startsWith(origin)&&r.method()!=='GET')writes.push([r.method(),new URL(r.url()).pathname])})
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

 const snap=async(id,selector)=>{
  const image=await page.locator(selector).screenshot({type:'jpeg',quality:78,animations:'disabled'})
  const data=image.toString('base64')
  for(let j=0;j<data.length;j+=3500)console.log('SHOT239',network+'-'+id,j,data.slice(j,j+3500))
 }
 try{
  await page.goto(origin+'/?v5='+p.chain+(pt?'&lang=pt':'')+'#'+network+'/overview',{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#deskWorkspace[data-atomic] #deskAmount')
  await page.waitForFunction(()=>document.getElementById('deskCosts').textContent.includes('0.1%'))
  assert.equal(await page.evaluate(()=>document.documentElement.lang),pt?'pt-BR':'en')
  const start=Date.now()
  await page.click('#swapConnect')
  await page.waitForFunction(()=>/^\d/.test(document.getElementById('swapWalletWHYPE').textContent))
  const filled=Date.now(),balanceMs=filled-start
  await page.fill('#deskAmount',pt?'0,0005':'0.002')
  const depth=await page.waitForFunction(()=>document.getElementById('deskReceive').title?.includes('VWAP'),null,{timeout:12000}).then(()=>true,()=>false)
  const indicativeMs=depth?Date.now()-filled:null
  console.log('DEPTH239',network,depth,await page.locator('#deskReceive').getAttribute('title'))
  await snap('input','#quoteBox')
  const opened=Date.now()
  await page.click('#deskReview')
  await page.waitForSelector('#txReview[open]')
  console.log('TIMES239',JSON.stringify({network,balanceMs,indicativeMs,openedMs:Date.now()-opened,depth}))
  const heading=await page.innerText('#txHeading')
  console.log('PUBLIC239',network,heading,(await page.innerText('#txReview')).slice(0,590))
  assert.match(heading,/review only|somente revisão/i)
  const readout=await page.locator('#txReview dl dd').allTextContents()
  assert.match(readout[2],/^[0-9][.,0-9]* USDC$/)
  assert.match(readout[3],/^[0-9][.,0-9]* USDC$/)
  assert.match(readout[5],/Not deployed|Sem implantação/)
  assert.equal(await page.isVisible('#txConfirm'),false)
  assert.deepEqual(await page.evaluate(()=>window.transports),[])
  assert.deepEqual(writes,[])
  await snap('review','#txReview')
  await page.click('#txCancel')
  for(const tab of ['balance','read','trade','risk','events','home']){
   await page.click('#'+tab+'Tab')
   await page.waitForFunction(tab=>document.getElementById(tab+'Tab').getAttribute('aria-pressed')==='true',tab)
   if(tab==='events')assert.equal(await page.isVisible('#deskReview'),false)
  }
  assert.deepEqual(errors,[])
  console.log('PUBLIC_PASS',network,'6 tabs, no wallet write, no POST')
 }catch(e){
  console.log('STATE',network,errors,(await page.innerText('#v4Message').catch(()=>'-')).slice(0,200),
   (await page.innerText('#liveQuoteStatus').catch(()=>'-')).slice(0,200))
  throw e
 }finally{await page.close()}
}
async function run(){
 const b=await chromium.launch({executablePath:process.env.CHROME})
 try{for(const key of ['mainnet','testnet']){
  try{await check(b,key)}catch(e){console.error(e.message.slice(0,370));process.exitCode=1}
 }}finally{await b.close()}
}
run().catch(e=>{console.error(e.message);process.exitCode=1})
