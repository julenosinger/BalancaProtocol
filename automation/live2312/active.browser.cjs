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
  const app=process.argv[2]?(await import(require('node:url').pathToFileURL(process.argv[2]))).default:null
  results.localWithPublicRead=!!app
  await page.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url())
   if(app&&url.origin==='https://prommx-2312-preview.julenosinger.workers.dev'&&req.method()==='GET'&&!url.pathname.startsWith('/intent/')&&!url.pathname.startsWith('/api/')){
    const asset=await app.fetch(new Request(req.url()),{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},{waitUntil(){}})
    return r.fulfill({status:asset.status,headers:Object.fromEntries(asset.headers),body:Buffer.from(await asset.arrayBuffer())})
   }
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
  await page.goto('https://prommx-2312-preview.julenosinger.workers.dev/#mainnet/activity',{waitUntil:'domcontentloaded'})
  await page.click('#connect')
  await page.waitForFunction(addr=>document.getElementById('address').textContent===addr,owner)
  await page.click('#eventsTab')
  await page.waitForTimeout(8000)
  for(const record of results.records){
   const link=page.locator('#manualHistory a[href$="'+record.hash+'"]')
   if(record.stage==='FINALIZED')await link.first().waitFor({state:'visible',timeout:20000})
   record.shown=await link.count()
  }
  results.samples=await page.evaluate(async records=>{
   const links=()=>records.map(r=>document.querySelectorAll('#manualHistory a[href$="'+r.hash+'"]').length)
   const out=[]
   for(let i=0;i<15;i++){
    window.dispatchEvent(new StorageEvent('storage',{key:'prommx-repaint-check'}))
    await new Promise(resolve=>requestAnimationFrame(resolve))
    out.push(links())
    await new Promise(resolve=>setTimeout(resolve,260))
   }
   return out
  },results.records)
  console.log('REPAINT',JSON.stringify(results.samples))
  a(results.samples.every(r=>r.length===3&&r.every(n=>n===1)))
  results.swaps=await page.evaluate(()=>[...document.querySelectorAll('#manualHistory div')].filter(x=>x.innerText?.startsWith('Swap · Finalized')).map(x=>x.innerText.slice(0,140)))
  await page.screenshot({path:'owner-activity.png'})
  a(results.requests.includes(200))
  for(const r of results.records){a(r.shown<=1);if(r.stage==='FINALIZED')a.equal(r.shown,1)}
 }finally{console.log('ACTIVITY_2312',JSON.stringify(results));fs.writeFileSync('owner-activity.json',JSON.stringify(results,null,2));await browser.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
