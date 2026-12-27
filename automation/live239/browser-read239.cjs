'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const c=require('./release.json')
const hashes=["0x2bf60678f9b5e3ef5ba0cf7b870d4e673a127385a8c69ef56b0358273e0dbc25","0xe2da1258df8da063655b15f500b0cd579dc02e3f5fd7e07a90e3baf98d27fed8"]
async function run(){
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true})
 try{
  const page=await browser.newPage()
  await page.goto(c.source+'/about',{waitUntil:'domcontentloaded'})
  assert.equal(new URL(page.url()).origin,c.source)
  const results=await page.evaluate(async({urls,hashes})=>Promise.all(urls.map(async(url,i)=>{
   const before=performance.now(),request=[['eth_chainId',[]],...hashes.map(h=>['eth_getTransactionReceipt',[h]])].map(([method,params],j)=>({id:j+1,method,params,jsonrpc:'2.0'}))
   const ask=async body=>{
    const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},redirect:'error',credentials:'omit',body:JSON.stringify(body),signal:AbortSignal.timeout(5500)})
    if(!r.ok)throw Error('HTTP_'+r.status)
    return r.json()
   }
   try{
    const x=i===0?await ask(request):await Promise.all(request.map(ask))
    const get=n=>x.find(q=>q.id===n).result
    return {i,chain:Number(get(1)),checks:hashes.map((h,k)=>get(k+2)?.transactionHash===h&&get(k+2)?.status==='0x1'),ms:Math.round(performance.now()-before)}
   }catch(e){return {i,issue:/^HTTP_/.test(e.message)?e.message:'BROWSER_READ',ms:Math.round(performance.now()-before)}}
  })),{urls:c.rpc,hashes})
  console.log('BROWSER_RPC_239',JSON.stringify(results))
  assert(results.length===2&&results.every(v=>v.chain===99901&&v.checks.every(Boolean)))
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message.slice(0,160));process.exitCode=1})
