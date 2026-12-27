'use strict'
// Intercept only in Chromium. No real wallet, public providers, or outbound POSTs.
const {chromium}=require('playwright'),fs=require('node:fs'),a=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const c=require('../live239/release.json'),release=require('../v5/releases234.cjs').record(99901)
const origin='https://prommx-2311b-preview.julenosinger.workers.dev'
const out='cycles2311b'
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
  await page.fill('#deskAmount','0.002')
  await ready()
  a.equal(count,1,'one initial fee GET across DOMContentLoaded and mainnet selection')
  await page.click('#connect',{timeout:5000})
  await page.waitForFunction(()=>document.getElementById('address').textContent==='0x'+'1'.repeat(40),null,{timeout:5000})
  await page.fill('#deskAmount','0,002')
  await ready()
  await page.locator('#deskAmount').blur()
  await page.evaluate(()=>window.originalNode=document.getElementById('deskCosts').firstChild)
  const first=await snapshot()
  a.equal(first.output,'0.092222');a.match(first.text,/0.000684608283 WHYPE/);a.match(first.text,/34.23%/);a.match(first.text,/0.000624608283 HYPE/)
  await save('ready')
  const sample=async()=>{
   const v=await snapshot()
   traces.push(v)
   a.equal(v.amount,'0,002');a.equal(v.user,first.user);a.equal(v.text,first.text);a.equal(v.output,first.output)
   a.equal(v.node,true);a.equal(v.height,first.height);a.equal(v.width,first.width)
   if(v.state!=='Ready')a(v.disabled)
   a.deepEqual(v.attempts,[])
  }
  const start=Date.now()
  while(Date.now()-start<7800){await sample();await delay(130)}
  a(count>=3);a(traces.some(x=>x.state==='Updating'))
  outage=true
  for(let i=0;i<45;i++){await sample();if(traces.at(-1).state==='Stale')break;await delay(130)}
  a.equal(traces.at(-1).state,'Stale')
  await page.evaluate(()=>document.getElementById('deskReview').click())
  await save('expired');await sample()
  outage=false
  await ready();await sample();await save('recovered')
  await page.evaluate(()=>window.hideTab(true))
  const previous=count;await delay(3900)
  a.equal(count,previous)
  a((await snapshot()).disabled)
  late=true
  await page.evaluate(()=>window.hideTab(false))
  await delay(100)
  await page.fill('#deskAmount','0.001')
  await page.fill('#deskAmount','0.0025')
  await page.evaluate(()=>window.change('accountsChanged','0x'+'2'.repeat(40)))
  await ready();await delay(2100)
  const edited=await snapshot()
  a.equal(edited.amount,'0.0025');a.notEqual(edited.output,first.output);a.equal(edited.user,'0x'+'2'.repeat(40))
  await page.click('#deskDownArrow')
  await page.fill('#deskAmount','0.100000')
  await ready()
  a.match((await snapshot()).text,/0.0539 USDC/)
  await page.evaluate(()=>window.change('chainChanged',99801))
  await page.waitForFunction(()=>document.getElementById('accountMenu').classList.contains('wrong'),null,{timeout:4000})
  a((await snapshot()).disabled,'wrong network')
  await page.evaluate(()=>window.change('chainChanged',99901))
  await page.click('#deskDownArrow')
  await page.fill('#deskAmount','0.002')
  await ready()
  a.equal((await snapshot()).output,first.output)
  a.deepEqual((await snapshot()).attempts,[]);a.deepEqual(errors,[])
  a(requests.some(x=>x.code!==200))
  // Hold the same account lock in a second tab. Chromium arbitrates the lock.
  const other=await context.newPage()
  await other.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Read-only second tab</title>'}))
  await other.goto(origin+'/')
  const lockName=['prommx239',c.chain,c.router,edited.user].join('/')
  await other.evaluate(name=>new Promise(resolve=>{
   navigator.locks.request(name,()=>new Promise(release=>{window.release=release;resolve(true)}))
  }),lockName)
  await page.bringToFront()
  await ready()
  await page.evaluate(name=>{
   const original=navigator.locks.request.bind(navigator.locks)
   navigator.locks.request=(key,options,fn)=>key!==name?original(key,options,fn):
    original(key,options,lock=>{
     window.lockResult={acquired:!!lock,exclusive:!!options.ifAvailable}
     return fn(lock)
    })
   document.getElementById('deskReview').click()
  },lockName)
  await page.waitForFunction(()=>!!window.lockResult,null,{timeout:4000})
  a.deepEqual(await page.evaluate(()=>window.lockResult),{acquired:false,exclusive:true})
  a.deepEqual((await snapshot()).attempts,[])
  a.equal(await page.evaluate(key=>localStorage.getItem(key),lockName),null)
  await other.evaluate(()=>window.release())
  await other.close()
  if(await page.isVisible('#txReview'))await page.click('#txCancel')
  console.log('CROSS_TAB_PASS',width)
  await page.evaluate(()=>document.getElementById('riskTab').click())
  await page.evaluate(()=>document.getElementById('homeTab').click())
  await ready()
  a.equal((await snapshot()).output,first.output)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.waitForSelector('#deskAmount:visible')
  await page.fill('#deskAmount','0.002')
  await ready()
  a.equal((await snapshot()).output,first.output)
  a.deepEqual((await snapshot()).attempts,[]);a.deepEqual(errors,[])
  console.log('CYCLES_PASS',width,traces.length,count,first.height,[...new Set(traces.map(x=>x.state))])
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
