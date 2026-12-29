'use strict'
// Observation of the currently installed build, independent of release validation.
// No injected wallet, no privileged URLs, no trading actions. Only allowlisted
// status and timings leave the runner, never a screenshot or response body.
const {chromium}=require('playwright'),a=require('node:assert/strict')
const {createHash}=require('node:crypto')
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
const pin='f7d3ae0496e579668e96370f8cefed9d50e05d19433c95fa0fb4623104247d11'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const data={release:false,adapter:'none',rows:[],reader:pin}
let notBefore=0
async function test(browser,width,buy){
 const p=await browser.newPage({viewport:{width,height:930},serviceWorkers:'block'})
 const v={width,buy,verified:false,errors:0,blocked:0,fees:[],state:'OPEN',ready:false}
 data.rows.push(v)
 const starts=new Map(),pending=[]
 p.on('pageerror',()=>v.errors++)
 await p.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url())
  if(req.method()==='POST'){
   let value
   try{value=req.postDataJSON()}catch{}
   if(['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz','https://elysium.drpc.org'].includes(u.origin)&&
    [].concat(value).every(x=>/^eth_(get[A-Z]\w+|chainId|call|blockNumber|gasPrice|estimateGas|feeHistory|maxPriorityFeePerGas)$/.test(x?.method)))return route.continue()
   if(u.origin==='https://api.hyperliquid.xyz'&&u.pathname==='/info'&&['l2Book','metaAndAssetCtxs','allMids','clearinghouseState'].includes(value?.type))return route.continue()
  }
  if(req.method()!=='GET'||u.origin!==origin){v.blocked++;return route.abort()}
  if(u.pathname==='/intent/fees'){
   if(starts.size>=4||!Number.isFinite(notBefore)){v.readLimit=true;return route.abort()}
   if(Date.now()<notBefore)await wait(notBefore-Date.now())
   if(p.isClosed())return
   starts.set(req,Date.now())
  }
  return route.continue()
 })
 p.on('response',r=>pending.push((async()=>{
  const path=new URL(r.url()).pathname
  if(path==='/vault/forge-reader.js'&&r.ok())v.verified=createHash('sha256').update(await r.body()).digest('hex')===pin
  if(path!=='/intent/fees')return
  const h=r.headers(),hint=h['retry-after'],cat=h['x-quote-class']
  if(hint){
   const ms=/^\d+$/.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now()
   notBefore=Number.isFinite(ms)&&ms<=60000?Math.max(notBefore,Date.now()+Math.max(ms,0)+100):Infinity
  }
  const start=starts.get(r.request())
  v.fees.push({http:r.status(),category:['rpc','rate','transport','source','snapshot','candles','market','capacity','context','integrity'].includes(cat)?cat:'other',ms:start?Date.now()-start:null})
 })().catch(()=>{v.errors++})))
 try{
  await p.goto(origin+'/',{waitUntil:'load'})
  await p.waitForFunction(()=>document.querySelector('#netSelect')?.value==='mainnet')
  await Promise.all(pending);a(v.verified)
  if(buy)await p.click('#deskDownArrow')
  const start=Date.now()
  await p.fill('#deskAmount',buy?'0.09':'0.001')
  await p.locator('#deskAmount').blur()
  await p.waitForFunction(()=>{
   const q=document.getElementById('liveQuoteStatus')
   return q?.dataset.quote==='Ready'||/Review market limits|Confira os limites/.test(q?.textContent)
  },null,{timeout:34000})
  Object.assign(v,await p.evaluate(()=>{
   const q=document.getElementById('liveQuoteStatus')
   const dd=Array.from(document.querySelectorAll('#deskCosts dd'))
   const ready=q.dataset.quote==='Ready'
   const full=dd.length>=11&&dd.every(el=>/\d/.test(el.textContent))
   return {ready,full,state:ready?'READY':/Review market limits|Confira os limites/.test(q.textContent)?'MARKET_LIMIT':'CHANGED',
    enabled:!document.getElementById('deskReview').disabled}
  }),{elapsed:Date.now()-start})
 }catch(e){v.state=e.name==='TimeoutError'?'TIMEOUT':'CHECK_FAILED'}
 finally{
  await Promise.all(pending)
  v.requests=starts.size
  await p.close()
  console.log('PUBLIC_CARD',JSON.stringify(v))
 }
}
;(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  for(const width of [768,390,1440])for(const buy of [true,false]){
   if(!Number.isFinite(notBefore))throw Error()
   if(data.rows.length)await wait(Math.max(20000,notBefore-Date.now()))
   await test(browser,width,buy)
  }
  a(data.rows.length===6&&data.rows.every(x=>x.ready&&x.full&&x.verified&&!x.errors))
 }finally{await browser.close()}
})().catch(()=>{process.exitCode=1}).finally(()=>require('node:fs').writeFileSync('public-card.json',JSON.stringify(data,null,2)))
