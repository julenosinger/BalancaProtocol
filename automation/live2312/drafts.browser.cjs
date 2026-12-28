'use strict'
// Browser, real published frame, two indicative budgets. There is no wallet,
// storage fixture, history injection or path to POST /intent.
const a=require('node:assert/strict'),fs=require('node:fs')
const {chromium}=require('playwright')
const E=require('../../vault/node_modules/ethers')
const origin='https://prommx-2312-preview.julenosinger.workers.dev'
async function main(){
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 const rows=[],errors=[],blocked=[],frames=[]
 try{
  const page=await browser.newPage({viewport:{width:1280,height:960}})
  page.on('pageerror',e=>errors.push(e.message.slice(0,180)))
  page.on('response',async r=>{
   if(r.url()!==origin+'/intent/fees')return
   const obj=await r.json().catch(()=>null)
   frames.push({status:r.status(),error:obj?.error,at:obj?.at,until:obj?.until,fees:obj?.executorFees,hash:obj?.frame?.hash})
  })
  await page.route('**/*',route=>{
   const r=route.request()
   if(['GET','HEAD','OPTIONS'].includes(r.method()))return route.continue()
   const u=new URL(r.url())
   if(['https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org','https://elysium-rpc.publicnode.com'].includes(u.origin)&&
    [].concat(r.postDataJSON()).every(x=>/^eth_(get[A-Z]\w+|chainId|call|blockNumber)$/.test(x.method)))return route.continue()
   if(u.origin==='https://api.hyperliquid.xyz'&&u.pathname==='/info'&&['clearinghouseState','l2Book','allMids','metaAndAssetCtxs'].includes(r.postDataJSON().type))return route.continue()
   blocked.push(u.pathname);return route.abort()
  })
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'})
  a(!await page.evaluate(()=>!!window.ethereum))
  const ready=()=>page.waitForFunction(()=>document.getElementById('liveQuoteStatus').dataset.quote==='Ready'&&!document.getElementById('deskReview').disabled,null,{timeout:14000})
  for(const buy of [false,true]){
   if(buy)await page.click('#deskDownArrow')
   const first=buy?'0.100000':'0.001',dp=buy?6:18
   await page.fill('#deskAmount',first)
   await ready()
   await page.click('#deskRiskText')
   let accepted=false
   for(const second of (buy?['0.1','0.09','0.08']:['0.001','0.0015','0.002'])){
    const row={buy,first,second}
    rows.push(row)
    await page.fill('#secondDraft2312',second)
    row.text=await page.innerText('#draftCost2312')
    row.available=await page.isEnabled('#useDraft2312')
    if(!row.available)continue
    const f=frames.filter(r=>r.status===200).at(-1)
    a(f?.until>Date.now())
    row.hash=f.hash;row.fee=f.fees[+buy]
    row.budget=E.formatUnits(E.parseUnits(first,dp)+E.parseUnits(second,dp)-BigInt(row.fee),dp)
    await page.screenshot({path:'draft-'+buy+'.png'})
    await page.click('#useDraft2312')
    await ready()
    row.value=await page.inputValue('#deskAmount')
    row.received=await page.innerText('#deskReceive')
    a.equal(row.value,row.budget)
    a.match(row.received,/^\d/)
    accepted=true
    break
   }
   if(!accepted)await page.keyboard.press('Escape')
  }
  a.deepEqual(errors,[])
  a.deepEqual(blocked,[])
  a([true,false].every(buy=>rows.some(x=>x.buy===buy&&x.received)))
 }finally{
  const report={indicative:true,rows,errors,blocked,frames}
  console.log('LIVE_DRAFT',JSON.stringify(report))
  fs.writeFileSync('draft.json',JSON.stringify(report,null,2))
  await browser.close()
 }
}
main().catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1})
