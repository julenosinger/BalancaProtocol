'use strict'
// Intercept only in Chromium. No real wallet, public providers, or outbound POSTs.
const {chromium}=require('playwright'),fs=require('node:fs'),a=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const c=require('../live239/release.json'),release=require('../v5/releases234.cjs').record(99901)
const origin='https://prommx-2312-preview.julenosinger.workers.dev'
const out='cycles2311b/drafts'
fs.mkdirSync(out,{recursive:true})
const delay=n=>new Promise(r=>setTimeout(r,n))
function fixture(n){
 const at=Date.now(),until=at+3600
 const market=c.amm,chain=99901,target='20000000000000000',whype='10000000000000000',usdc='700000',maxSize=c.maxSize
 const feed={oracle:'70236806',mark:'70236806',time:String(Math.floor(at/1000)),depth:'1000000000000000000',volatility:'1',funding:'0',slippage:'1',spread:'1'}
 const frame={chain,market,at,until,height:40000000+n,hash:'0x'+'1'.repeat(64),plan:c.planHash,feed,
  state:{target,whype,usdc,maxSize,economicExposure:whype}}
 const fees={chain,router:c.router,frame,at,until,executorFees:['684608283000000','53900'],gasEstimateWei:['624608283000000','492000000000000']}
 const {input}=release
 const state={...input,amm:market,hedgeMandate:c.mandate,mandate:c.mandate,base:c.tokens[0],usd:c.tokens[1],
  paused:false,FEE:'10',roleEpoch:'1',epoch:'1',maxAge:'15',minMargin:'10000000',positionAt:'0',operator:'0',revision:'8'}
 const asset=(token,reserves)=>({token,reserves,available:reserves,committed:'0',hedge:'0',fees:'0',actual:reserves,tracked:reserves})
 const base={network:'mainnet',chain,planHash:c.planHash,writes:0,maySign:false}
 const pool={...base,row:{state,address:c.amm,chain,account:input.account,hash:frame.hash,height:frame.height,stamp:at,paused:false,
  target:state.target,cap:maxSize,fee:'10',minimum:state.minMargin,base:asset(c.tokens[0],whype),quote:asset(c.tokens[1],usdc)}}
 const px='70236806000000000000',size=feed.depth
 const live={...base,tape:{key:'mainnet',chain,index:159,coin:'HYPE',started:at,completed:at,errors:{},
  context:{index:159,szDecimals:2,received:at,mark:px,oracle:px,funding:'0'},
  book:{time:at,bids:[{price:'70180000000000000000',size}],asks:[{price:'70250000000000000000',size}]}}}
 return {fees,live,pool}
}
async function test(app,browser,width){
 const context=await browser.newContext({viewport:{width,height:930}})
 const page=await context.newPage()
 const errors=[],traces=[],requests=[]
 let count=0,outage=false,late=false
 const save=async label=>page.locator('#deskSwapPreview').screenshot({path:out+'/'+width+'-'+label+'.png',animations:'disabled'})
 page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE_ERROR',width,e.stack?.slice(0,500))})
 await page.addInitScript(()=>{
  const listeners={},address='0x'+'1'.repeat(40)
  let user=address,chain=99901
  window.attempts=[]
  window.ethereum={isMetaMask:true,on:(k,f)=>(listeners[k]??=[]).push(f),removeListener:(k,f)=>{listeners[k]=(listeners[k]||[]).filter(g=>f!==g)},
   request:async({method})=>{
    if(method==='eth_accounts'||method==='eth_requestAccounts')return [user]
    if(method==='eth_chainId')return '0x'+chain.toString(16)
    window.attempts.push(method)
    throw Error('READ ONLY')
   }}
  window.change=(kind,v)=>{
   if(kind==='accountsChanged')user=v
   else chain=v
   for(const f of listeners[kind]||[])f(kind==='accountsChanged'?[v]:'0x'+v.toString(16))
  }
  window.hideTab=value=>{Object.defineProperty(document,'hidden',{configurable:true,value});document.dispatchEvent(new Event('visibilitychange'))}
 })
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname
  if(url.origin!==origin||req.method()!=='GET')return route.abort()
  if(p==='/intent/fees'){
   const n=++count,data=fixture(n).fees
   const code=outage?[409,429,503][[1440,768,390].indexOf(width)]:200
   requests.push({n,code,at:Date.now()})
   if(n>1)await delay(300)
   if(late){late=false;await delay(1800)}
   if(code!==200)return route.fulfill({status:code,json:{error:code===429?'THROTTLED':'UNAVAILABLE'},headers:{'Retry-After':'1'}})
   return route.fulfill({json:data,headers:{'X-Quote-Until':String(data.until)}})
  }
  if(p==='/api/v5/pool'||p==='/api/v5/live')return route.fulfill({json:fixture(count)[p.split('/').pop()]})
  if(p.startsWith('/api/'))return route.fulfill({status:503,json:{error:'SIMULATED_UNAVAILABLE'}})
  const r=await app.fetch(new Request(url),{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},{waitUntil(){}})
  return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())})
 })
 const snapshot=()=>page.evaluate(()=>{
  const $=id=>document.getElementById(id),b=$('deskSwapPreview').getBoundingClientRect()
  return {at:Date.now(),user:$('address').textContent,amount:$('deskAmount').value,output:$('deskReceive').textContent,
   text:$('deskCosts').textContent,node:$('deskCosts').firstChild===window.originalNode,
   state:$('liveQuoteStatus').dataset.quote,message:$('liveQuoteStatus').textContent,disabled:$('deskReview').disabled,
   width:b.width,height:b.height,attempts:window.attempts}
 })
 const ready=()=>page.waitForFunction(()=>document.querySelector('#liveQuoteStatus').dataset.quote==='Ready'&&!document.querySelector('#deskReview').disabled,null,{timeout:10000})
 try{
  await page.goto(origin+({1440:'/',768:'/#mainnet/overview',390:'/?v5=99901'})[width],{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#deskAmount:visible')
  await delay(9800)
  a.equal(count,1,'no speculative refresh while empty')
  for(const buy of [false,true]){
   if(buy)await page.click('#deskDownArrow')
   await page.fill('#deskAmount',buy?'0.100000':'0.001')
   await ready()
   await page.click('#deskRiskText')
   await page.fill('#secondDraft2312',buy?'0,100000':'0,001')
   await page.waitForSelector('#useDraft2312:enabled',{timeout:5500})
   const cost=await page.innerText('#draftCost2312')
   a.match(cost,buy?/0.0539 USDC/:/0.000684608283 WHYPE/)
   await page.screenshot({path:out+'/'+width+'-draft-'+buy+'.png'})
   await page.click('#useDraft2312')
   await ready()
   const v=await snapshot()
   a.equal(v.amount,buy?'0.1461':'0.001315391717')
   a.deepEqual(v.attempts,[])
   console.log('ONE_DRAFT',width,buy,v.amount,v.output,JSON.stringify(cost))
  }
  a.deepEqual(errors,[])
 }catch(e){
  console.log('CYCLES_FAILED',width,e.stack?.slice(0,500),JSON.stringify(await snapshot()),JSON.stringify(requests))
  await page.screenshot({path:out+'/'+width+'-failure.png'}).catch(()=>{})
  throw e
 }finally{
  fs.writeFileSync(out+'/'+width+'.json',JSON.stringify({synthetic:true,errors,traces,requests}))
  await context.close()
 }
}
;(async()=>{
 const app=(await import(pathToFileURL(process.argv[2]))).default
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true})
 try{
  const results=await Promise.allSettled([1440,768,390].map(w=>test(app,browser,w)))
  if(results.some(r=>r.status==='rejected'))process.exitCode=1
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
