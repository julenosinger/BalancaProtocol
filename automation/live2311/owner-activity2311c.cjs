'use strict'
// A new browser with no journal. Require the current receipt in Activity
// when the two RPCs confirm finality. Never inject a transaction record.
const {chromium}=require('playwright'),fs=require('node:fs'),a=require('node:assert/strict')
const receipts=require('../../owner-receipt.json')
const {owner}=receipts[0].rows[0].result
const results={requests:[],records:receipts.map(r=>({hash:r.rows[0].result.hash,stage:r.status,hint:false}))}
async function main(){
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  const page=await browser.newPage()
  await page.addInitScript(address=>{
   window.ethereum={on(){},removeListener(){},isRabby:true,request:async({method})=>{
    if(['eth_accounts','eth_requestAccounts'].includes(method))return [address]
    if(method==='eth_chainId')return '0x'+(99901).toString(16)
    throw Error('Read-only test')
   }}
  },owner)
  await page.route('**/*',r=>{
   const req=r.request()
   if(['GET','OPTIONS','HEAD'].includes(req.method()))return r.continue()
   if(['https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org','https://elysium-rpc.publicnode.com'].includes(new URL(req.url()).origin)&&
    [].concat(req.postDataJSON()).every(x=>/^eth_(get[A-Z]\w+|chainId|call|blockNumber)$/.test(x.method)))return r.continue()
   return r.abort()
  })
  page.on('response',async r=>{
   if(r.url().includes('/intent/activity/')){
    const rows=await r.json().catch(()=>null)
    results.requests.push(r.status())
    for(const record of results.records)if(Array.isArray(rows)&&rows.some(x=>x.hash===record.hash))record.hint=true
   }
  })
  await page.goto('https://prommx-2311c-preview.julenosinger.workers.dev/',{waitUntil:'domcontentloaded'})
  await page.click('#connect')
  await page.waitForFunction(addr=>document.getElementById('address').textContent===addr,owner)
  await page.click('#eventsTab')
  await page.waitForTimeout(8000)
  for(const record of results.records){
   const link=page.locator('#manualHistory a[href$="'+record.hash+'"]')
   if(record.stage==='FINALIZED')await link.first().waitFor({state:'visible',timeout:20000})
   record.shown=await link.count()
  }
  results.swaps=await page.evaluate(()=>[...document.querySelectorAll('#manualHistory div')].filter(x=>x.innerText?.startsWith('Swap · Finalized')).map(x=>x.innerText.slice(0,140)))
  await page.screenshot({path:'owner-activity.png'})
  a(results.requests.includes(200))
  for(const r of results.records){a(r.shown<=1);if(r.stage==='FINALIZED')a.equal(r.shown,1)}
 }finally{console.log('ACTIVITY_C',JSON.stringify(results));fs.writeFileSync('owner-activity.json',JSON.stringify(results,null,2));await browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
