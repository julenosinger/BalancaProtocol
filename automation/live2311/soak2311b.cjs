'use strict'
// Real-time observation, no accelerated timers, synthetic market or wallet.
// Usage: node automation/live2311/soak2311b.cjs [--smoke [local-candidate.mjs]]
// --smoke is a short diagnostic and is never accepted as the 30-minute run.
const fs=require('node:fs'),{createHash}=require('node:crypto'),{pathToFileURL}=require('node:url')
const {chromium}=require('playwright'),release=require('../live239/release.json')
const origin='https://prommx-2311b-preview.julenosinger.workers.dev'
const smoke=process.argv[2]==='--smoke',local=smoke&&process.argv[3]
const out=smoke?'smoke2311b':'soak2311b'
fs.mkdirSync(out,{recursive:true})
const paths=['/','/?v5=99901','/#mainnet/overview']
const widths=[1440,768,390],perPath=smoke?2:4,period=smoke?8000:50000
const tabs=['balanceTab','readTab','tradeTab','riskTab','eventsTab']
const duration=period*perPath*widths.length*paths.length
const since=new Date().toISOString(),start=performance.now()
const attempts=[],network=[],errors=[],blocked=[],assets=[],navigation=[],routes=[]
const sha=buffer=>createHash('sha256').update(buffer).digest('hex')
const expected=process.env.SOAK_BROWSER_SHA256
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const count=arr=>arr.reduce((a,v)=>{a[v]=(a[v]||0)+1;return a},{})
const sum=k=>attempts.reduce((n,r)=>n+(r[k]||0),0)
const p95=values=>values.sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]??null
const qualified=r=>r.ms!=null&&r.ms<=8000
const safe=e=>String(e?.message||e).split('\n')[0].replace(/0x[a-fA-F0-9]{64,}/g,'[redacted]').slice(0,175)
const write=(file,v)=>fs.writeFileSync(out+'/'+file+'.json',JSON.stringify(v,null,2))
const classify=ps=>({attempts:ps.length,readyWithin8s:ps.filter(qualified).length,
 availabilityPercent:ps.length?+(ps.filter(qualified).length*100/ps.length).toFixed(2):null,
 failures:ps.filter(r=>!qualified(r)).length,p95MsOfSuccess:p95(ps.filter(qualified).map(r=>r.ms)),
 eventuallyReady:ps.filter(r=>r.ms!=null).length})
function results(){
 const fees=network.filter(r=>r.path==='/intent/fees')
 const distinctFeeWindows=new Set(fees.filter(r=>r.status===200&&r.until>0).map(r=>r.until)).size
 const feeCheck={covered:0,expired:0,unknown:0}
 for(const r of attempts){
  const same=fees.filter(f=>f.load===r.load&&f.status===200)
  for(const at of r.readyTimes||[]){
   const frames=same.filter(f=>f.received<=at)
   if(frames.some(f=>f.until>at))feeCheck.covered++
   else if(!frames.length||frames.some(f=>!f.until))feeCheck.unknown++
   else feeCheck.expired++
  }
 }
 const summary={published:!local,smoke,origin,since,end:new Date().toISOString(),commit:process.env.GITHUB_SHA,
  browserSHA256:[...new Set(assets)],elapsedMs:Math.floor(performance.now()-start),plannedObservationMs:duration,
  observedMs:sum('observedMs'),samples:sum('samples'),...classify(attempts),
  byWidth:Object.fromEntries(widths.map(w=>[w,classify(attempts.filter(r=>r.width===w))])),
  byPath:Object.fromEntries(paths.map(p=>[p,classify(attempts.filter(r=>r.path===p))])),
  bySide:Object.fromEntries(['sell','buy'].map(s=>[s,classify(attempts.filter(r=>r.side===s))])),
  firstAfterOpen:classify(attempts.filter(r=>r.afterOpen)),sameDocument:classify(attempts.filter(r=>!r.afterOpen)),
  readyMs:sum('readyMs'),navigationChecks:navigation.length,loads:routes.length,readyTransitions:sum('readyTransitions'),
  interruptions:sum('interruptions'),automaticRecoveries:sum('recoveries'),lostOutput:sum('lostOutput'),
  lostBreakdown:sum('lostBreakdown'),sizeChanges:sum('sizeChanges'),contractions:sum('contractions'),
  amountChanges:sum('amountChanges'),unsafeButton:sum('unsafeButton'),legacyExpiry:sum('legacyExpiry'),
  readyFeeSamples:feeCheck,distinctFeeWindows,fees:count(fees.map(r=>r.status)),feeLatencyP95:p95(fees.filter(r=>r.status===200&&r.ms>=0).map(r=>r.ms)),
  pageErrors:errors.filter(e=>e.kind==='javascript').length,errors:errors.length,
  blockedRequests:blocked.length,attemptedWrites:blocked.filter(e=>e.write).length,
  gasErrorMessages:sum('gasErrors'),wallet:'No wallet injected. Read-only observation. No approval, signature, execution or wallet gas measured.'}
 write('summary',summary)
 write('details',{attempts,network,blocked,errors,navigation,routes,assets})
 return summary
}
// Run in the published document. Observe layout at paint boundaries throughout
// the entire hold. A deliberate new amount or reversal starts a new baseline.
async function observe({value,side,period}){
 const $=id=>document.getElementById(id)
 const input=$('deskAmount')
 if(($('deskDownArrow').previousElementSibling.id==='quoteBox')!==(side==='buy'))$('deskDownArrow').click()
 const begin=performance.now(),r={at:Date.now(),ms:null,observedMs:0,readyMs:0,samples:0,
  readyTransitions:0,interruptions:0,recoveries:0,contractions:0,sizeChanges:0,lostOutput:0,lostBreakdown:0,
  unsafeButton:0,amountChanges:0,legacyExpiry:0,gasErrors:0,readyTimes:[],trace:[],maxFrameGap:0}
 input.focus({preventScroll:true})
 input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.blur()
 $('deskSwapPreview').scrollIntoView({block:'center',behavior:'instant'})
 const intersects=e=>e&&e.getClientRects().length>0&&e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
 let prior={},completed=false,failed=false,tick=-1,last=begin
 do{
  await new Promise(resolve=>requestAnimationFrame(()=>resolve()))
  const now=performance.now(),gap=now-last
  last=now
  r.maxFrameGap=Math.max(r.maxFrameGap,Math.ceil(gap))
  if(document.hidden||$('homeTab').getAttribute('aria-pressed')!=='true'||$('netSelect').value!=='mainnet')
   throw Error('Unexpected loss of active Mainnet Overview')
  // A paused runner must not advance the foreground observation by a long gap.
  r.observedMs+=Math.min(1000,gap)
  if(prior.ready)r.readyMs+=Math.min(1000,gap)
  const card=$('deskSwapPreview'),output=$('deskReceive'),cost=$('deskCosts'),status=$('liveQuoteStatus')
  const state=status.dataset.quote||'MISSING',amount=input.value,msg=status.textContent
  const {width,height}=card.getBoundingClientRect()
  const text=output?.textContent?.trim()||''
  const rows=cost?[...cost.querySelectorAll('dd')]:[]
  const shown=intersects(card)&&intersects(output)&&/^\d/.test(text)&&Number.parseFloat(text.replace(',','.'))>0
  const detail=intersects(cost)&&rows.length>=11&&[0,1,2,3,rows.length-1].every(i=>intersects(rows[i])&&/\d/.test(rows[i].textContent))
  const disabled=$('deskReview').disabled
  const ready=state==='Ready'&&!disabled&&shown&&detail&&output.dataset.frameOnly!=='true'
  const changed=amount.replace(',','.')!==value.replace(',','.')||
   ($('deskDownArrow').previousElementSibling.id==='quoteBox')!==(side==='buy')
  const flags={lostOutput:completed&&!shown,lostBreakdown:completed&&!detail,
   amountChanges:changed,unsafeButton:!disabled&&!ready,legacyExpiry:/Quote expired\. Refresh before reviewing/i.test(msg),
   gasErrors:/GAS_REVIEW|GAS_CAP|GAS_BALANCE/.test(msg)}
  const sizeChanged=completed&&(Math.abs(height-prior.height)>1||Math.abs(width-prior.width)>1)
  if(sizeChanged){r.sizeChanges++;if(height<prior.height-1||width<prior.width-1)r.contractions++}
  let newIssue=false
  for(const key of Object.keys(flags)){
   if(flags[key]&&!prior[key]){r[key]++;newIssue=true}
  }
  if(!ready&&['Unavailable','Stale'].includes(state)&&completed&&!failed){failed=true;r.interruptions++}
  if(ready&&!prior.ready){
   r.readyTransitions++
   if(failed){r.recoveries++;failed=false}
   if(r.ms===null){r.ms=Math.ceil(now-begin);r.first={width,height,output:text,fee:rows[2].textContent}}
   completed=true
  }
  const sec=Math.floor((now-begin)/1000)
  if(newIssue||sizeChanged||tick!==sec||state!==prior.state||ready!==prior.ready||text!==prior.text){
   if(ready)r.readyTimes.push(Date.now())
   r.trace.push({ms:Math.round(now-begin),state,disabled,output:text,rows:rows.length,
    detail:!!detail,width,height,status:msg.slice(0,100),...(newIssue?{flags}:{})})
   tick=sec
  }
  prior={state,ready,text,width,height,...flags};r.samples++
 }while(r.observedMs<period)
 r.observedMs=Math.floor(r.observedMs)
 r.readyMs=Math.floor(r.readyMs)
 r.activeEnd={amount:input.value,output:prior.text,ready:prior.ready,state:prior.state}
 r.complete=completed
 return r
}

// Only production public GETs and read-only RPC methods are allowed. Recorded
// timing covers the request as seen by Chrome. Never retain addresses or bodies.
const readRPC=new Set(['eth_getBalance','eth_chainId','eth_call','eth_getBlockByNumber','eth_getCode',
 'eth_gasPrice','eth_feeHistory','eth_maxPriorityFeePerGas','eth_estimateGas',
 'eth_blockNumber','eth_getStorageAt','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount'])
const providers=new Set(release.rpc.map(url=>new URL(url).origin))
async function watch(browser,width,app){
 const page=await browser.newPage({viewport:{width,height:width===390?844:width===768?1024:960},
  locale:'en-US',serviceWorkers:'block'})
 let path='/',index=0
 const loc=()=>({at:Date.now(),width,path,index,load:routes.length})
 const scripts=[]
 page.setDefaultTimeout(7000)
 page.on('pageerror',e=>errors.push({...loc(),kind:'javascript',error:safe(e)}))
 page.on('response',res=>{
  const u=new URL(res.url())
  if(u.origin!==origin)return
  if(u.pathname==='/vault/forge-reader.js'&&res.status()===200)
   scripts.push(res.body().then(bytes=>assets.push(sha(bytes))).catch(e=>errors.push({...loc(),kind:'asset',error:safe(e)})))
  if(!['/intent/fees','/api/v5/live','/api/v5/pool'].includes(u.pathname))return
  const t=res.request().timing()
  const entry={...loc(),path:u.pathname,status:res.status(),ms:Math.ceil(t.responseStart),
   received:t.startTime>0&&t.responseStart>=0?Math.floor(t.startTime+t.responseStart):Date.now(),
   until:Number(res.headers()['x-quote-until']||0),source:res.headers()['x-quote-source']}
  network.push(entry)
  if(u.pathname==='/intent/fees'&&res.status()===200)
   scripts.push(res.json().then(obj=>{entry.until=Number(obj.until)||entry.until}).catch(()=>{}))
 })
 page.on('requestfailed',req=>{
  const u=new URL(req.url())
  if(u.origin===origin&&['/intent/fees','/api/v5/live','/api/v5/pool'].includes(u.pathname))
   network.push({...loc(),path:u.pathname,status:0,error:req.failure()?.errorText})
 })
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method()
  if(providers.has(u.origin)||u.origin==='https://api.hyperliquid.xyz'&&u.pathname==='/info'){
   if(method==='OPTIONS')return route.continue()
   let body
   try{body=req.postDataJSON()}catch{body=null}
   const list=[body].flat()
   if(method==='POST'&&list.length&&list.every(q=>providers.has(u.origin)?readRPC.has(q?.method):
    ['l2Book','meta','metaAndAssetCtxs','allMids'].includes(q?.type)))return route.continue()
  }
  if(u.origin!==origin||method!=='GET'){
   const write=method==='POST'&&(u.origin===origin||providers.has(u.origin))
   blocked.push({...loc(),method,write,sameOrigin:u.origin===origin})
   return route.abort()
  }
  if(!app)return route.continue()
  // Optional local smoke only. Boot assets come from the candidate and the
  // data from the live public 2311A GET API. No mocked responses.
  try{
   const response=u.pathname.startsWith('/api/')||u.pathname==='/intent/fees'?
    await fetch('https://prommx-2311a-preview.julenosinger.workers.dev'+u.pathname+u.search,
     {redirect:'error',signal:AbortSignal.timeout(15000)}):
    await app.fetch(new Request(u),{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},{waitUntil(){}})
   const headers=Object.fromEntries(response.headers)
   delete headers['content-encoding'];delete headers['content-length'];delete headers['transfer-encoding']
   return route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())})
  }catch{return route.abort()}
 })
 const snap=label=>page.locator('#deskSwapPreview').screenshot({path:out+'/'+width+'-'+index+'-'+label+'.png'})
 const open=async reload=>{
  const info={...loc(),load:routes.length+1,reload}
  routes.push(info)
  const options={waitUntil:'domcontentloaded',timeout:20000}
  const response=await (reload?page.reload(options):page.goto(origin+path,options))
  if(!response?.ok())throw Error('Page GET '+response?.status())
  await page.waitForSelector('#deskAmount:visible')
  const u=new URL(page.url())
  info.search=u.search
  info.hash=u.hash
  if(u.origin!==origin||u.pathname!=='/')throw Error('Wrong preview')
  if(!path.includes('?')&&u.searchParams.has('v5'))throw Error('Manual query dependency masked by redirect')
  if(await page.evaluate(()=>window.ethereum!=null))throw Error('Unexpected wallet')
  info.ok=true
 }
 const visit=async(tab,r)=>{
  const nav={...loc(),tab}
  navigation.push(nav)
  await page.click('#'+tab)
  await page.waitForSelector('#'+tab+'[aria-pressed=true]')
  await sleep(850)
  await page.click('#homeTab')
  await page.waitForSelector('#homeTab[aria-pressed=true]')
  await page.waitForSelector('#deskAmount:visible')
  const readout=await page.evaluate(()=>{
   const el=id=>document.getElementById(id)
   return {amount:el('deskAmount').value,output:el('deskReceive').textContent.trim(),
    count:el('deskCosts').querySelectorAll('dd').length,state:el('liveQuoteStatus').dataset.quote,
    disabled:el('deskReview').disabled,buy:el('deskDownArrow').previousElementSibling.id==='quoteBox'}
  })
  nav.readout=readout
  nav.ok=readout.amount===r.activeEnd.amount&&readout.buy===(r.side==='buy')&&
   (!r.complete||(/^\d/.test(readout.output)&&readout.count>=11))&&(readout.disabled||readout.state==='Ready')
  if(!nav.ok)errors.push({...loc(),kind:'tab',tab})
 }
 try{
  for(const pathOfTest of paths){
   path=pathOfTest
   let loaded=false
   for(let k=0;k<perPath;k++,index++){
    const side=k%2?'buy':'sell'
    const amount=(side==='buy'?['0.100000','0.150000','0,120000']:['0.002','0.001','0,0025'])[Math.floor(index/2)%3]
    const r={width,path,index,side,amount,ms:null,afterOpen:!loaded||k===perPath/2}
    attempts.push(r)
    try{
     if(r.afterOpen){
      await open(loaded)
      loaded=true
     }
     r.load=routes.length
     let timeout
     try{
      Object.assign(r,await Promise.race([page.evaluate(observe,{value:amount,side,period}),
       new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Foreground observation stalled')),period+30000)})]))
     }finally{clearTimeout(timeout)}
     if(k===0||k===perPath-1||r.lostOutput||r.lostBreakdown||r.contractions)await snap('sample')
     if(k%2===1||smoke&&k===0)await visit(tabs[Math.floor((index+1)/2)%tabs.length],r)
    }catch(e){
     loaded=false
     errors.push({...loc(),kind:'observation',error:safe(e)})
     await page.screenshot({path:out+'/'+width+'-'+index+'-error.png'}).catch(()=>{})
     await sleep(2500)
    }
    const s=results()
    console.log('HOLD2311B',JSON.stringify({width,path,index,side,amount,ms:r.ms,frames:r.samples,
     recoveries:r.recoveries,contractions:r.contractions,lostOutput:r.lostOutput,lostBreakdown:r.lostBreakdown,
     unstable:r.unsafeButton,observedMs:s.observedMs,errors:s.errors}))
   }
  }
 }finally{await Promise.all(scripts);await page.close()}
}
async function main(){
 const app=local?(await import(pathToFileURL(local))).default:null
 const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
 try{
  // Sequential contexts keep both the execution queue and providers under
  // normal single-user load. All 36 holds total 1,800 foreground seconds.
  for(const width of widths)await watch(browser,width,app)
 }finally{
  await browser.close()
  const s=results()
  console.log('SOAK2311B',JSON.stringify(s))
  if(s.observedMs<duration||s.elapsedMs<duration||s.errors||s.attemptedWrites||s.unsafeButton||
     s.readyFeeSamples.expired||s.lostOutput||s.lostBreakdown||s.sizeChanges||s.amountChanges||s.gasErrorMessages||s.legacyExpiry||
     s.browserSHA256.length!==1||expected&&expected!==s.browserSHA256[0]||
     s.loads!==paths.length*widths.length*2||s.attempts!==widths.length*paths.length*perPath||
     widths.some(w=>!attempts.some(r=>r.width===w&&r.complete))||
     !smoke&&widths.some(w=>paths.some(p=>['sell','buy'].some(d=>
      !attempts.some(r=>r.width===w&&r.path===p&&r.side===d&&r.complete)))))process.exitCode=1
 }
}
main().catch(e=>{console.error(safe(e));process.exitCode=1})
