'use strict'
// Public GETs only. With --published, request the named 2311B preview itself.
// Default mode runs the actual local build against the unmodified public
// 2311 read APIs. This is not a measurement of a deployed 2311B Worker.
const {chromium}=require('playwright')
const fs=require('node:fs'),{pathToFileURL}=require('node:url')
const c=require('../live239/release.json'),p=require('../live239/acceptance.json')
const {offer}=require('./cost-policy.cjs')
const direct=process.argv[2]==='--published'
const origin='https://prommx-2311b-preview.julenosinger.workers.dev'
const publicSource='https://prommx-2311-preview.julenosinger.workers.dev'
const delay=n=>new Promise(r=>setTimeout(r,n))
const summary=xs=>{
 const values=xs.filter(x=>x.ok).map(x=>x.ms).sort((a,b)=>a-b)
 const percentile=v=>values[Math.ceil(values.length*v)-1]??null
 return {total:xs.length,ok:values.length,failed:xs.length-values.length,p50:percentile(.5),p95:percentile(.95)}
}
const quotes=[],fees=[],balances=[],errors=[],publicReads=[]
async function measure(){
 const app=direct?null:(await import(pathToFileURL(process.argv[2]))).default
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'})
 const count=direct?24:12
 try{
  for(let i=0;i<count;i++){
   const width=[1440,768,390][i%3],page=await browser.newPage({viewport:{width,height:930}})
   let latest=0,loaded=false
   page.on('pageerror',e=>errors.push({i,error:e.message.slice(0,100)}))
   page.on('response',async r=>{
    const path=new URL(r.url()).pathname
    if(['/api/v5/live','/api/v5/pool','/intent/fees'].includes(path)){
     const t=r.request().timing()
     publicReads.push({i,path,status:r.status(),received:Math.ceil(t.responseStart),source:r.headers()['x-market-source']||r.headers()['x-quote-source']})
    }
    if(!r.url().endsWith('/intent/fees'))return
    const data=await r.json().catch(()=>({}))
    if(r.ok())latest=data.until
    let observed
    if(r.ok())try{
     offer(data,Date.now())
     observed={at:data.at,until:data.until,block:data.frame.height,hash:data.frame.hash,
      executorFees:data.executorFees,gasEstimateWei:data.gasEstimateWei}
    }catch{observed={unvalidated:true}}
    fees.push({i,status:r.status(),error:data.error,source:r.headers()['x-quote-source'],observed})
   })
   page.on('requestfailed',r=>{if(r.url().endsWith('/intent/fees'))fees.push({i,status:0})})
   await page.route('**/*',async route=>{
    const r=route.request(),u=new URL(r.url())
    if(c.rpc.some(s=>new URL(s).origin===u.origin)){
     if(r.method()==='OPTIONS')return route.continue()
     let body
     try{body=r.postDataJSON()}catch{return route.abort()}
     if([body].flat().every(x=>['eth_getBalance','eth_chainId','eth_call','eth_getBlockByNumber','eth_getCode','eth_blockNumber','eth_getStorageAt'].includes(x?.method)))return route.continue()
     return route.abort()
    }
    if(u.origin!==origin||r.method()!=='GET')return route.abort()
    if(direct)return route.continue()
    if(u.pathname.startsWith('/api/')||u.pathname==='/intent/fees'){
     try{
      const r=await fetch(publicSource+u.pathname+u.search,{redirect:'error',signal:AbortSignal.timeout(10000)})
      return route.fulfill({status:r.status,headers:{'content-type':'application/json','x-quote-until':r.headers.get('X-Quote-Until')||'0','retry-after':r.headers.get('Retry-After')||'0'},body:Buffer.from(await r.arrayBuffer())})
     }catch{return route.abort()}
    }
    const asset=await app.fetch(new Request(u),{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},{waitUntil(){}})
    return route.fulfill({status:asset.status,headers:Object.fromEntries(asset.headers),body:Buffer.from(await asset.arrayBuffer())})
   })
   try{
    await page.goto(origin+['/','/#mainnet/overview','/?v5=99901#mainnet/overview','/?v5=99901'][i%4],{waitUntil:'domcontentloaded',timeout:15000})
    await page.waitForSelector('#deskAmount:visible',{timeout:6000})
    loaded=true
   }catch{errors.push({i,error:'PAGE_UNAVAILABLE'})}
   const amounts=['0.002','0.001','0.0015','0.0025','0.0017']
   for(const [k,value] of amounts.entries()){
    const before=fees.length
    const q=loaded?await page.evaluate(async value=>{
     const $=id=>document.getElementById(id),el=$('deskAmount'),start=performance.now()
     el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));el.blur()
     while(performance.now()-start<8000){
      const state=$('liveQuoteStatus').dataset.quote
      if(state==='Ready'&&!$('deskReview').disabled&&/^\d/.test($('deskReceive').textContent)&&$('deskCosts').textContent.includes('Est. total debit'))
       return {ok:true,ms:Math.ceil(performance.now()-start),output:$('deskReceive').textContent}
      await new Promise(requestAnimationFrame)
     }
     return {ok:false,reason:$('liveQuoteStatus').textContent.slice(0,100)}
    },value).catch(()=>({ok:false,reason:'CONTEXT'})):{ok:false,reason:'NAVIGATION'}
    if(q.ok&&latest<=Date.now()){q.ok=false;q.reason='STALE'}
    quotes.push({i,width,k,value,reused:k>0&&before===fees.length,...q})
    console.log('READ2311B',JSON.stringify(quotes.at(-1)))
    await delay(420)
   }
   const b=loaded?await page.evaluate(async({rpc,tokens,owner})=>{
    const t=performance.now()
    const values=await Promise.all(rpc.map(async url=>Promise.all([null,...tokens].map(async(to,i)=>{
     const result=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(5500),
      body:JSON.stringify({jsonrpc:'2.0',id:i,method:to?'eth_call':'eth_chainId',params:to?[{to,data:'0x70a08231'+owner.slice(2).padStart(64,'0')},'latest']:[]})})
     const obj=await result.json()
     if(obj.id!==i||!/^0x[0-9a-f]+$/i.test(obj.result))throw Error('READ')
     return String(BigInt(obj.result))
    }))))
    return {ok:values[0][0]==='99901'&&String(values[0])===String(values[1]),ms:Math.ceil(performance.now()-t)}
   },{rpc:c.rpc,tokens:c.tokens,owner:p.addresses[width===390?2:1]}).catch(()=>({ok:false})):{ok:false}
   balances.push(b)
   await page.close()
   await delay(1800)
  }
 }finally{
  await browser.close()
  const stats={scope:direct?'PUBLISHED':'LOCAL_UI_REAL_2311_GET',all:summary(quotes),first:summary(quotes.filter(x=>x.k===0)),reused:summary(quotes.filter(x=>x.reused)),balances:summary(balances),
   bySource:Object.fromEntries([...new Set(publicReads.map(x=>x.path))].map(path=>[path,summary(publicReads.filter(x=>x.path===path).map(x=>({ok:x.status===200,ms:x.received})))])),
   feeReads:fees.length,feeErrors:fees.filter(r=>r.status!==200).length,errors:errors.length}
  const active=fees.filter(v=>v.observed&&!v.observed.unvalidated)
  stats.activeOffers=active.length
  stats.feePairsByFrequency=active.reduce((a,v)=>{
   const k=v.observed.executorFees.join('/')
   a[k]=(a[k]||0)+1
   return a
  },{})
  console.log('SUMMARY2311B',JSON.stringify(stats))
  console.log('SOURCES2311B',JSON.stringify(publicReads.reduce((a,x)=>{
   const k=[x.path,x.status,x.source].join(' ')
   a[k]=(a[k]||0)+1
   return a
  },{})))
  console.log('ERRORS2311B',JSON.stringify(fees.filter(r=>r.status!==200)))
  fs.writeFileSync('read-metrics.json',JSON.stringify({stats,quotes,balances,fees,publicReads,errors},null,2))
  if(quotes.length!==5*count||!stats.all.ok||errors.length)process.exitCode=1
 }
}
measure().catch(e=>{console.error(e.message);process.exitCode=1})
