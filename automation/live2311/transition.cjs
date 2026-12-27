'use strict'
// Time only real public reads. No wallet, forced result, or financial action.
const {chromium}=require('playwright')
const c={...require('../live239/release.json'),origin:'https://prommx-2311-preview.julenosinger.workers.dev'},p=require('../live239/acceptance.json')
const assert=require('node:assert/strict')
async function run(){
 const fs=require('node:fs'),quotes=[],balances=[],offers=[]
 fs.mkdirSync('browser2311',{recursive:true})
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'})
 try{
  for(const width of Array.from({length:12},(_,i)=>[1440,390,768][i%3])){
   const page=await browser.newPage({viewport:{width,height:920}})
   const nav=Date.now()
   let validUntil=0
   page.on('response',async r=>{
   if(r.url().endsWith('/intent/fees')){
    const value=await r.json().catch(()=>({}))
    if(r.ok())validUntil=value.until
    offers.push({width,status:r.status(),error:value.error,until:value.until,ms:Date.now()-nav})
    console.log('OFFER2311',width,r.status(),value.error||'-',value.until?value.until-Date.now():'-')
   }
  })
   await page.goto(c.origin+'/',{waitUntil:'domcontentloaded'})
   await page.waitForSelector('#deskAmount:visible')
   for(const n of ['0.002','0.001','0.0015','0.0025','0.0017']){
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
       {
        const indicativeMs=Math.round(performance.now()-start)
        const provisional=document.getElementById('deskReceive').dataset.frameOnly==='true'
        const log=[]
        const costs=()=>document.querySelector('#deskCosts').textContent.includes('Est. total debit')
        const pending=()=>document.getElementById('deskReceive').dataset.frameOnly==='true'
        const isReady=()=>/^\d/.test(read())&&!pending()&&costs()&&input.value===amount
        let key
        while(!isReady()&&performance.now()-start<8000){
         const event=[pending(),input.value,read(),costs(),document.querySelector('#liveQuoteStatus').textContent.slice(0,96)]
         if(JSON.stringify(event)!==key){key=JSON.stringify(event);log.push([Math.round(performance.now()-start),...event])}
         if(input.value!==amount)break
         await new Promise(requestAnimationFrame)
        }
        const current=read()
        return {ok:isReady(),ms:Math.round(performance.now()-start),display:current.slice(0,44),indicativeMs,provisional,first:x,sameAmount:current===x,log:log.slice(0,6)}
       }
     }
     return {ok:false,ms:Math.round(performance.now()-start),reason:document.getElementById('liveQuoteStatus').textContent.slice(0,100)}
    },n)
    const finishCount=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/intent/fees')).length)
    const item={width,cold:n==='0.002',finishedReads:finishCount-requestCount,n,...result,msFromNav:Date.now()-nav}
    if(result.ok&&validUntil<=Date.now()){
     item.ok=false
     item.reason='FRESHNESS_NOT_CONFIRMED'
    }
    quotes.push(item)
    console.log('LIVE_QUOTE2311',JSON.stringify(item))
    await page.waitForTimeout(420)
   }
   try{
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
   console.log('LIVE_BALANCE2311',JSON.stringify({width,...z}))
   assert.deepEqual(z.results[0].amounts,z.results[1].amounts)
   assert.equal(z.results[0].amounts[0],'99901')
   balances.push({width,ms:z.ms,ok:true})
   }catch(e){balances.push({width,ok:false,error:e.message.slice(0,80)})}
   await page.close()
   await new Promise(resolve=>setTimeout(resolve,3200))
  }
 }finally{
  await browser.close()
  const stats=xs=>{
   const a=xs.filter(x=>x.ok).map(x=>x.ms).sort((a,b)=>a-b)
   const p=n=>a[Math.ceil(a.length*n/100)-1]??null
   return {n:xs.length,valid:a.length,failed:xs.length-a.length,p50:p(50),p95:p(95),p99:p(99)}
  }
  const summary={provisionalCount:quotes.filter(x=>x.provisional).length,amountChanges:quotes.filter(x=>x.provisional&&!x.sameAmount).length,initial:stats(quotes.filter(x=>x.cold).map(x=>({...x,ms:x.indicativeMs??x.ms}))),cold:stats(quotes.filter(x=>x.cold)),cache:stats(quotes.filter(x=>!x.cold&&!x.finishedReads)),
   balances:stats(balances),all:stats(quotes),offers:offers.length,
   failedHTTP:offers.filter(x=>x.status!==200).length,duplicateReads:quotes.filter(x=>x.finishedReads>1).length}
  console.log('METRIC2311',JSON.stringify(summary))
  fs.writeFileSync('browser2311/public-quotes.json',JSON.stringify({summary,quotes,balances,offers},null,2))
  assert.equal(quotes.length,60)
  assert.equal(balances.length,12)
 }
}
run().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1})