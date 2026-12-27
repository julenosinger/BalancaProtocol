'use strict'
// Browser verification never supplies a wallet or intercepts wallet/RPC requests.
// Read public finalized history with its normal consumer and the two public owners.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const {build}=require('../../vault/node_modules/esbuild')
const c={...require('../live239/release.json'),origin:'https://prommx-2311-preview.julenosinger.workers.dev'}
const expected=[["0x6903eB5d8796f60554f8AD9cfD64C920F6230C57","0xa7c21f3dc2f5866b6dcdd20cef623a79df9b06aa9988de5d860e1882d44c9c19","0x2bf60678f9b5e3ef5ba0cf7b870d4e673a127385a8c69ef56b0358273e0dbc25"],["0x003337e5FC6E292518Fe382F549ea3233e5Cc98a","0xed6b41754c7f58614995f7a74387d93b9d378f0a982d12ed69c7dfd615c7190f","0xe2da1258df8da063655b15f500b0cd579dc02e3f5fd7e07a90e3baf98d27fed8"]]
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'})
 fs.mkdirSync('verified239',{recursive:true})
 const results=[]
 try{
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:width<500?865:960}})
   const errors=[]
   page.on('pageerror',e=>errors.push(e.name))
   await page.goto(c.origin+'/',{waitUntil:'domcontentloaded',timeout:30000})
   assert.equal(new URL(page.url()).origin,c.origin)
   assert.equal(new URL(page.url()).hash,'#mainnet/overview')
   await page.waitForSelector('#deskAmount:visible',{timeout:20000}).catch(async error=>{
    console.log('LANDING_239',(await page.locator('body').innerText()).slice(0,380).replace(/\n/g,' '),errors)
    await page.screenshot({path:'verified239/landing-'+width+'.png',fullPage:true})
    throw error
   })
   assert.equal(await page.locator('#deskWorkspace[data-atomic] #deskAmount').count(),1)
   await page.waitForTimeout(2500)
   await page.screenshot({path:'verified239/swap-'+width+'.png',fullPage:true})
   const view=await page.evaluate(()=>({
     lang:document.documentElement.lang,network:document.querySelector('#netSelect').value,
     text:document.body.innerText.slice(0,4000),overflow:document.documentElement.scrollWidth-innerWidth
   }))
   console.log('VISIBLE_239',width,view.lang,view.network,view.overflow,view.text.slice(0,340).replace(/\n/g,' '))
   assert.equal(view.network,'mainnet')
   assert(/You pay/i.test(view.text)&&/You receive/i.test(view.text))
   assert(!/Review only|Preview only|Settlement disabled|Activation pending/i.test(view.text))
   assert(view.overflow<=1)
   await page.locator('#deskAmount').fill('0.002')
   await page.waitForTimeout(2000)
   await page.screenshot({path:'verified239/input-'+width+'.png',fullPage:true})
   await page.locator('#eventsTab').click()
   await page.waitForSelector('#deskAmount',{state:'hidden'})
   await page.screenshot({path:'verified239/activity-disconnected-'+width+'.png',fullPage:true})
   assert.equal(errors.length,0)
   results.push({width,network:view.network,lang:view.lang,overflow:view.overflow,uncaught:errors.length})
   await page.close()
  }
  const page=await browser.newPage()
  const problems=[]
  page.on('response',r=>{
   if(!r.ok()){
    const url=new URL(r.url())
    if(c.rpc.map(x=>new URL(x).host).includes(url.host)||url.origin===c.origin){
     problems.push([url.host,r.status()])
     console.log('READ_ERROR2311',url.host,r.status())
    }
   }
  })
  page.on('requestfailed',r=>{const u=new URL(r.url());if(c.rpc.includes(u.origin))console.log("READ_ABORT2311",u.host)})
  await page.goto(c.origin+'/?v5=99901#mainnet/activity',{waitUntil:'domcontentloaded'})
  const code=await build({plugins:[{name:'site',setup(app){app.onLoad({filter:/live239[/\\]release\.json$/},()=>({contents:JSON.stringify(c),loader:'json'}))}}],stdin:{resolveDir:process.cwd(),contents:"window.historyProbe239=require('./vault/intent-route239.cjs').activity"},define:{PROMMX_LIVE239:'true',PROMMX_PARALLEL2311:'true'},platform:'browser',format:'iife',bundle:true,write:false,minify:true})
  await page.evaluate(code.outputFiles[0].text)
  const holder='0x24a6a82A5018ac9dBc67B4fa0E60D6591bE8E749',sample='0xc7d9a1f3a9c2da358f58599b99551adf51579ec2af7918de2b60ac92de558e3b'
  const sampleId=await page.evaluate(async({holder,sample})=>{
    const reply=await fetch('/intent/activity/'+holder,{cache:'no-store'})
    if(!reply.ok)throw Error('history status '+reply.status)
    const matches=(await reply.json()).filter(x=>x.hash===sample)
    if(matches.length!==1)throw Error('reference history count '+matches.length)
    return matches[0].id
  },{holder,sample})
  assert.match(sampleId,/^0x[0-9a-f]{64}$/)
  expected.push([holder,sampleId,sample])
  for(const [owner,id,hash] of expected){
   const report=await page.evaluate(async({owner,id,hash})=>{
    const get=async p=>{const r=await fetch(p,{cache:'no-store'});if(!r.ok)throw Error('missing');return r.json()}
    const [rows,entry]=await Promise.all([get('/intent/activity/'+owner),get('/intent/'+id)])
    const box=document.createElement('div')
    box.hidden=true
    document.body.append(box)
    window.historyProbe239(box,{chain:99901},owner,false,{},()=>true,()=>{})
    for(let i=0;i<100&&!box.querySelector('a');i++)await new Promise(r=>setTimeout(r,180))
    const data={hash,found:rows.filter(x=>x.hash===hash&&x.id===id).length,stage:entry.stage,matched:entry.hash===hash,
      links:box.querySelectorAll('a').length,href:box.querySelector('a')?.href,text:box.textContent}
    box.remove()
    return data
   },{owner,id,hash})
   console.log('FINAL_ACTIVITY_READ',JSON.stringify(report))
   assert.equal(report.found,1)
   assert(report.matched&&report.stage==='FINALIZED'&&report.links===1&&report.href==='https://elysium.kinetiq.xyz/tx/'+hash)
   assert.match(report.text,/Gas used \/ limit/);assert.match(report.text,/Effective price/)
   assert.match(report.text,/Finalized/);assert.match(report.text,/Pool fee/);assert.match(report.text,/Executor gas/)
   if(hash===sample){
    for(const value of ['0.059775 USDC','0.00008347813220248 WHYPE','0.000006 USDC','0.0539 USDC','0.000376254507 HYPE'])assert(report.text.includes(value))
   }
   results.push(report)
   await page.waitForTimeout(1250)
  }
  const status=await page.evaluate(async()=>{
   const get=async p=>{const r=await fetch(p,{cache:'no-store'});if(!r.ok)throw Error(p+' status '+r.status);return r.json()}
   const a=await get('/api/intent/status')
   const q=await get('/intent/fees')
   return {a,market:q.frame?.market,router:q.router,fees:q.executorFees,chain:q.chain,until:q.until,at:Date.now()}
  })
  assert(status.a.execution&&status.a.approval&&status.a.relayer&&status.chain===99901&&status.market===c.amm&&status.router===c.router&&status.until>status.at)
  console.log('PUBLIC_FEE_READ',JSON.stringify(status))
  fs.writeFileSync('verified239/verified.json',JSON.stringify({results,status},null,2))
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message.slice(0,300),e.stack?.split('\n').find(s=>s.includes('activity.cjs:')));process.exitCode=1})
