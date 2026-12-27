'use strict'
// Time only real public reads. No wallet, forced result, or financial action.
const {chromium}=require('playwright')
const c={...require('../live239/release.json'),origin:'https://prommx-2310-preview.julenosinger.workers.dev'},p=require('../live239/acceptance.json')
const assert=require('node:assert/strict')
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'})
 try{
  for(const width of [1440,390,768,1440,390,768]){
   const page=await browser.newPage({viewport:{width,height:920}})
   page.on('response',async r=>{
   if(r.url().endsWith('/intent/fees')){
    const value=await r.json().catch(()=>({}))
    console.log('OFFER2310',width,r.status(),value.error||'-',value.until?value.until-Date.now():'-')
   }
  })
   await page.goto(c.origin+'/',{waitUntil:'domcontentloaded'})
   await page.waitForSelector('#deskAmount:visible')
   for(const n of ['0.002','0.001','0.0015']){
    const requestCount=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/intent/fees')).length)
    const result=await page.evaluate(async amount=>{
     const input=document.querySelector('#deskAmount'),read=()=>document.querySelector('#deskReceive').textContent.trim()
     const before=read(),start=performance.now()
     input.value=amount
     input.dispatchEvent(new Event('input',{bubbles:true}))
     while(performance.now()-start<8000){
      await new Promise(requestAnimationFrame)
      const x=read()
      if(x!==before&&/^\d/.test(x)&&Number.parseFloat(x.replace(',','.'))>0)
       return {ok:true,ms:Math.round(performance.now()-start),display:x.slice(0,44)}
     }
     return {ok:false,ms:Math.round(performance.now()-start),reason:document.getElementById('liveQuoteStatus').textContent.slice(0,100)}
    },n)
    const finishCount=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/intent/fees')).length)
    console.log('LIVE_QUOTE2310',JSON.stringify({width,cold:n==='0.002',finishedReads:finishCount-requestCount,n,...result}))
    await page.waitForTimeout(420)
   }
   const z=await page.evaluate(async({tokens,rpc,owner})=>{
    const start=performance.now()
    const results=await Promise.all(rpc.map(async (url,i)=>{
     let k=1
     const post=async(method,params)=>{
      const body={id:k++,method,params,jsonrpc:'2.0'}
      const res=await fetch(url,{method:'POST',body:JSON.stringify(body),redirect:'error',credentials:'omit',signal:AbortSignal.timeout(5500),headers:{'Content-Type':'application/json'}})
      if(!res.ok)throw Error('HTTP_'+res.status)
      const data=await res.json()
      if(data.id!==body.id||!/^0x[0-9a-f]+$/i.test(data.result))throw Error('BAD_READ')
      return String(BigInt(data.result))
     }
     const amounts=await Promise.all([post('eth_chainId',[]),...tokens.map(to=>post('eth_call',[{to,data:'0x70a08231'+owner.slice(2).padStart(64,'0')},'latest']))])
     return {ms:Math.round(performance.now()-start),amounts}
    }))
    return {ms:Math.round(performance.now()-start),results}
   },{tokens:c.tokens,rpc:c.rpc,owner:p.addresses[width===390?2:1]})
   console.log('LIVE_BALANCE2310',JSON.stringify({width,...z}))
   assert.deepEqual(z.results[0].amounts,z.results[1].amounts)
   assert.equal(z.results[0].amounts[0],'99901')
   await page.close()
  }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1})