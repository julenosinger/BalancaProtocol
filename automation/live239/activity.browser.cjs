'use strict'
// DOM-only tests of the asynchronous Activity view. No wallet and no
// settlement evidence. The separate chain audit has neither fixture.
const assert=require('node:assert/strict')
const {build}=require('../../vault/node_modules/esbuild')
const {chromium}=require('playwright')
const path=require('node:path')
async function run(){
 const js=await build({stdin:{resolveDir:path.resolve('vault'),contents:`
  const E=require('ethers')
  const c=require('../automation/live239/release.json'),p=require('../automation/live239/acceptance.json')
  const {iface,erc,predict}=require('./intent239.cjs')
  const client=require('./intent239-ui.cjs'),app=require('./intent-route239.cjs')
  window.example=async(kind)=>{
   const owner=p.addresses[1],id=E.id('fixture'),hash=E.id('hash'),adapter=predict(c.router,c.implementation,owner)
   localStorage.clear()
   const box=document.getElementById('manualHistory')
   box.replaceChildren()
   let current=true,seen=0
   const entry=(address,abi,ev,fields)=>({address,removed:false,...abi.encodeEventLog(abi.getEvent(ev),fields)})
   const logs=[
    entry(c.router,iface,'Settled',[id,E.id('trade'),owner,adapter,c.executor,0,2000000000000000n,140000n,141n,0n]),
    entry(c.tokens[0],erc,'Transfer',[owner,adapter,2000000000000000n]),
    entry(c.tokens[1],erc,'Transfer',[adapter,owner,kind==='amount'?140001n:140000n])
   ]
   window.fetch=async()=>Response.json([{hash,id}])
   client.finalReceipt=async(_c,providers,tx)=>{
    seen++
    if(kind==='switch')current=false
    return tx===hash&&providers.length===2?{t:{to:c.router,value:0n},r:{logs,from:c.executor,status:1}}:null
   }
   app.activity(box,c,owner,true,{},()=>current,()=>{})
   box.hidden=!box.childElementCount
   await new Promise(r=>setTimeout(r,80))
   return {seen,visible:!!box.offsetHeight,links:box.querySelectorAll('a').length,text:box.textContent}
  }
 `},bundle:true,define:{PROMMX_LIVE239:'true'},platform:'browser',write:false})
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
 try{
  const page=await browser.newPage()
  await page.route('https://test.invalid/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><div hidden id="manualHistory"></div>'}))
  await page.goto('https://test.invalid/')
  await page.addScriptTag({content:js.outputFiles[0].text})
  for(const kind of ['empty','switch','amount']){
   const v=await page.evaluate(k=>window.example(k),kind)
   assert.equal(v.seen,1)
   assert.equal(v.visible,kind==='empty')
   assert.equal(v.links,kind==='empty'?1:0)
   if(kind==='empty')assert.match(v.text,/Finalizado.*0\.002 WHYPE.*0\.14 USDC/)
  }
  console.log('PASS_ACTIVITY_DOM fresh history, changed owner and mismatched amount')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
