'use strict'
// Published 12A with a rejecting adapter. No response replacement or real keys.
const {chromium}=require('playwright'),a=require('node:assert/strict')
const {readFileSync}=require('node:fs'),{createHash}=require('node:crypto')
const c=require('../live239/release.json')
const owner=readFileSync('automation/live2311/review2311c.browser.cjs','utf8').match(/const owner='(0x[a-fA-F0-9]{40})'/)[1]
// Independent measurement. The original published test and its limits remain in force.
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
const expected=process.env.READER_SHA256
const {mkdirSync,writeFileSync}=require('node:fs')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const report={start:new Date().toISOString(),expected,adapter:'reject-only',browsers:[],standalone:[]}
const clean=s=>/^(?:divergence|unsupported|missing|paused|market-absent|writing|waiting|memory|upstream|joined|recovered|cache|edge-backoff|backoff|rpc|rate|transport|source|snapshot|market|integrity|capacity|candles|context|other|invalidated|THROTTLED|BUSY|STALE|NO_MARKET|UNAVAILABLE|INCONSISTENT|TIMEOUT|COVERAGE)$/.test(s)?s:null
const quantity=x=>/^\d{1,38}(?:\.\d{1,20})?$/.test(x)?String(x):null
let notBefore=0
// Independent copy of the published market and cap checks, pinned to this app.
function eligible(v,now){
 const raw=s=>typeof s==='string'&&/^(0|[1-9][0-9]{0,38})$/.test(s)&&BigInt(s)<2n**128n
 const f=v?.frame,book=f?.feed,s=f?.state
 if(!s||!book||!Number.isSafeInteger(f.height)||f.height<1||
  typeof f.hash!=='string'||!/^0x[a-f0-9]{64}$/.test(f.hash)||BigInt(f.hash)===0n||!Number.isSafeInteger(f.at)||!Number.isSafeInteger(f.until)||
  f.until>f.at+12000||f.at>now+1500||s.maxSize!=='5000000000000000'||
  !['economicExposure','target','whype','usdc'].every(k=>raw(s[k]))||
  !['mark','oracle','depth','time','spread','volatility','slippage'].every(k=>raw(book[k]))||
  typeof book.funding!=='string'||!/^-?(0|[1-9][0-9]{0,37})$/.test(book.funding)||!raw(book.time)||BigInt(book.time)*1000n>BigInt(now+1500)||
  BigInt(book.time)*1000n+15000n<=BigInt(now+500))return false
 const mark=BigInt(book.mark),oracle=BigInt(book.oracle)
 if(!mark||!oracle||(mark>oracle?mark-oracle:oracle-mark)*100n>oracle)return false
 return !!(v?.chain===99901&&v.router==='0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633'&&
     v.frame?.market==='0xC80648b76312C2F0D8867811e0a4488F6CA001F6'&&v.frame.chain===99901&&v.frame.plan==='0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68'&&
     Number.isSafeInteger(v.at)&&Number.isSafeInteger(v.until)&&v.at<=now+1500&&v.until>now+500&&
     v.until<=v.at+12000&&v.frame.until>=v.until&&v.frame.at<=v.at&&
     Array.isArray(v.executorFees)&&v.executorFees.length===2&&v.executorFees.every((s,k)=>
      typeof s==='string'&&/^[1-9][0-9]{0,20}$/.test(s)&&BigInt(s)<=[800000000000000n,80000n][k]))
}
function observe(row,status,h,b){
 const now=Date.now(),retry=h['retry-after']||'0'
 const wait=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-now
 if(!Number.isFinite(wait)||wait>60000)notBefore=Infinity
 else notBefore=Math.max(notBefore,now+Math.max(0,wait)+100)
 const f=b?.frame
 const valid=status===200&&eligible(b,now)&&b?.policy==='2312A'&&b.renewal===1&&b.chain===c.chain&&b.router===c.router&&
  f?.market===c.amm&&f.plan===c.planHash&&/^0x[a-f0-9]{64}$/.test(f.hash)&&[b.at,b.until,f.at,f.until].every(Number.isSafeInteger)&&
  b.at>=f.at&&b.at<=now+1500&&b.until>b.at&&b.until>now+500&&b.until<=f.until&&f.until<=f.at+12000&&b.until<=Number(f.feed?.time)*1000+15000&&
  Array.isArray(b.executorFees)&&b.executorFees.length===2&&b.executorFees.every(x=>/^\d{1,38}$/.test(x)&&BigInt(x)>0n)
 Object.assign(row,{status,ms:now-row.start,valid:!!valid,source:clean(h['x-quote-source']),category:clean(h['x-quote-class']),
  attempts:h['x-quote-attempts']===undefined?null:Number(h['x-quote-attempts']),wait,error:valid?null:clean(b?.error)||(status===200?'INVALID':'HTTP_'+status)})
 if(valid)Object.assign(row,{at:b.at,until:b.until,remaining:b.until-now,price:quantity(f.feed?.mark),executor:b.executorFees.map(quantity),
  gas:[0,1].map(i=>quantity(b.gasEstimateWei?.[i])),belowHistorical:b.executorFees.every((x,i)=>BigInt(x)<[684608283000000n,53900n][i])})
}
function meter(){
 const by=id=>document.getElementById(id)
 const data=window.observed={attempts:[],visualSamples:0,loss:0,shrinks:0,min:null,max:null,unsafe:0}
 let base=0,baselineWidth=0
 by('deskAmount').addEventListener('input',()=>{data.attempts.push({start:performance.now(),ms:null});base=0},true)
 function tick(){
  const last=data.attempts.at(-1)
  if(last){
   const modal=by('txReview')
   if(modal?.open){
    const el=modal.querySelector('dl')
    if(el?.childElementCount>0){
     const h=Math.round(modal.getBoundingClientRect().height)
     data.modalMin=Math.min(data.modalMin??Infinity,h)
     data.modalMax=Math.max(data.modalMax??0,h)
    }
   }
   const status=by('liveQuoteStatus')?.dataset.quote
   const enabled=!by('deskReview').disabled
   const out=by('deskReceive'),cost=by('deskCosts').querySelectorAll('dd')
   const full=!out.dataset.frameOnly&&/[1-9]/.test(out.textContent)&&cost.length>=11&&[...cost].every(x=>/\d/.test(x.textContent))
   if(enabled&&(status!=='Ready'||!full))data.unsafe++
   if(enabled&&/Unavailable/i.test(cost[9]?.textContent))data.incompleteGas=(data.incompleteGas||0)+1
   const height=by('deskSwapPreview').getBoundingClientRect().height
   if(last.ms===null&&status==='Ready'&&enabled&&full){
    last.ms=Math.ceil(performance.now()-last.start)
    last.price=cost[0].textContent.match(/[0-9.,]+/)?.[0]||null
    base=height;baselineWidth=by('deskSwapPreview').offsetWidth
   }
   if(base){
    data.visualSamples++
    if(!full)data.loss++
    if(height<base-1){data.shrinks++;if(baselineWidth!==by('deskSwapPreview').offsetWidth)data.widthChanges=(data.widthChanges||0)+1}
    data.min=Math.min(data.min??Infinity,height)
    data.max=Math.max(data.max??0,height)
   }
  }
  requestAnimationFrame(tick)
 }
 tick()
}
const rpc=[...c.rpc,'https://elysium.drpc.org']
async function probe(browser,buy,width,amount,pause){
 const page=await browser.newPage({viewport:{width,height:930},serviceWorkers:'block'})
 let verified=0,blocked=0,errors=0,started=0,opened=0,clicks=0,passed=false,reason='OPEN'
 const samples=[],requests=new Map(),fees=[],pending=[],index=new Map(),depth=[],transitions=[]
 const row={buy,width,amount,pause,fees,depth,transitions,samples,first:null,warm:null,openedMs:null,passed:false}
 report.browsers.push(row)
 page.on('pageerror',()=>{errors++})
 await page.route('**/*',route=>{
  const r=route.request(),u=new URL(r.url())
  if(['GET','HEAD','OPTIONS'].includes(r.method()))return route.continue()
  if(r.method()==='POST'){
   let body
   try{body=r.postDataJSON()}catch{}
   if(rpc.includes(u.origin)&&[].concat(body).every(q=>/^eth_(call|get[A-Z]\w+|chainId|gasPrice|blockNumber|estimateGas|feeHistory|maxPriorityFeePerGas)$/.test(q?.method)))return route.continue()
   if(u.origin==='https://api.hyperliquid.xyz'&&u.pathname==='/info'&&['clearinghouseState','l2Book','allMids','metaAndAssetCtxs'].includes(body?.type))return route.continue()
  }
  blocked++
  return route.abort()
 })
 page.on('request',r=>{
  if(r.method()==='POST'&&rpc.includes(new URL(r.url()).origin)){
   let body
   try{body=r.postDataJSON()}catch{}
   const group=[]
   for(const q of [].concat(body)){
    if(!/^eth_(call|get[A-Z]\w+|chainId|gasPrice|blockNumber|estimateGas|feeHistory|maxPriorityFeePerGas)$/.test(q?.method))continue
    const data=q.params?.[0]?.data||''
    const method=q.method==='eth_call'&&/^0x70a08231/i.test(data)?'balanceOf':q.method==='eth_call'&&/^0x7ecebe00/i.test(data)?'nonces':q.method
    const metric={rpc:rpc.indexOf(new URL(r.url()).origin),method,start:Date.now(),ok:false,status:0}
    group.push({id:q.id,metric})
    samples.push(metric)
   }
   requests.set(r,group)
  }
  if(r.url().split('?')[0]!==origin+'/intent/fees')return
  const entry={n:fees.length+1,start:Date.now(),valid:false,error:'NO_RESPONSE'}
  index.set(r,entry);fees.push(entry)
 })
 page.on('requestfailed',r=>{
  const entry=index.get(r)
  if(entry)Object.assign(entry,{error:'TRANSPORT',ms:Date.now()-entry.start})
 })
 page.on('response',r=>pending.push((async()=>{
  const u=new URL(r.url())
  if(requests.has(r.request())){
   const replies=[].concat(await r.json().catch(()=>null))
   for(const {id,metric} of requests.get(r.request())){
    const reply=replies.find(x=>x&&x.id===id)
    Object.assign(metric,{ms:Date.now()-metric.start,status:r.status(),ok:r.ok()&&reply?.result!=null&&!reply?.error,
     code:Number.isInteger(reply?.error?.code)?reply.error.code:null})
   }
  }
  if(u.origin!==origin)return
  if(u.pathname==='/vault/forge-reader.js'&&r.ok()){
   const raw=await r.body().catch(()=>null)
   if(raw&&createHash('sha256').update(raw).digest('hex')===expected)verified++
  }
  if(u.pathname==='/api/v5/pool')(row.pool??=[]).push(r.status())
  if(u.pathname==='/api/v5/live')depth.push(r.status())
  const entry=index.get(r.request())
  if(entry)observe(entry,r.status(),r.headers(),await r.json().catch(()=>null))
 })().catch(()=>{errors++})))
 await page.addInitScript(owner=>{
  window.calls=[]
  window.ethereum={on(){},removeListener(){},isRabby:true,request:async({method})=>{
   if(method==='eth_chainId')return '0x'+(99901).toString(16)
   if(['eth_accounts','eth_requestAccounts'].includes(method))return [owner]
   window.calls.push(method)
   throw Object.assign(Error('Rejecting adapter'),{code:4001})
  }}
 },owner)
 try{
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>document.querySelector('#netSelect')?.value==='mainnet')
  await Promise.all(pending)
  a.equal(verified,1)
  // Capture the published screen in a clean profile before introducing any account.
  await page.screenshot({path:'observed/'+width+'.png',animations:'disabled',maskColor:'#111820',
   mask:[page.locator('#address,#accountMenu,[id*="alance"],[id*="allet"]'),page.getByText(/0x[0-9a-f]{4}/i)]})
  await page.evaluate(meter)
  await page.click('#connect')
  await page.waitForFunction(a=>document.getElementById('address').textContent===a,owner)
  if(buy)await page.click('#deskDownArrow')
  const input=async value=>{
   const n=fees.length
   await page.fill('#deskAmount',value)
   await page.locator('#deskAmount').blur()
   await page.waitForFunction(()=>window.observed.attempts.at(-1)?.ms!=null)
   return {ms:await page.evaluate(()=>window.observed.attempts.at(-1).ms),requests:fees.length-n}
  }
  reason='QUOTE'
  row.first=await input(amount)
  row.first.firstValid=fees.find(x=>x.valid)?.n??null
  row.first.recovered=row.first.firstValid>1
  reason='WARM'
  const issuance=fees.findLast(x=>x.valid)
  row.warm=await input(amount+'1')
  row.warm.reused=row.warm.requests===0&&!!issuance&&issuance.until>Date.now()
  row.restored=await input(amount)
  reason='REVIEW'
  started=Date.now()
  await page.click('#deskReview')
  await page.waitForSelector('#txReview[open] #txConfirm:visible',{timeout:14000})
  opened=Date.now()
  const original=await page.locator('#txReview dl').innerText()
  a.match(original,/Executor|executor/)
  a.match(original,/99901/)
  a.equal(await page.evaluate(()=>window.calls.length),0)
  row.openedMs=opened-started
  await page.waitForTimeout(pause)
  a.equal(await page.evaluate(()=>window.calls.length),0)
  reason='CONFIRM'
  const deadline=opened+190000
  while(clicks<6&&Date.now()<deadline){
   await page.waitForFunction(()=>window.calls.length>0||document.querySelector('#txReview[open] #txConfirm:enabled')?.offsetWidth>0||
    document.querySelector('#txReview[open] #txCancel')?.innerText==='Close',null,{timeout:Math.max(1000,deadline-Date.now())})
   if(await page.evaluate(()=>window.calls.length))break
   const confirm=page.locator('#txReview[open] #txConfirm:visible')
   if(!await confirm.count())break
   const fields=await page.locator('#txReview dl').innerText()
   a.match(fields,/99901/);a.match(fields,/fee|Fee/)
   const button=await confirm.innerText()
   const phase=/refresh|retry/i.test(button)?'recover':/updated terms/i.test(button)?'reconsent':/recheck/i.test(button)?'recheck':/intent/i.test(button)?'sign':'approval'
   if(phase==='recover'){reason='AUTO_RECOVERY_STOPPED';break}
   if(notBefore===Infinity){reason='RETRY_AFTER';break}
   if(Date.now()<notBefore){await delay(notBefore-Date.now());continue}
   transitions.push(phase)
   clicks++
   await confirm.click({timeout:3000})
   await page.waitForTimeout(800)
  }
  const calls=await page.evaluate(()=>window.calls)
  a.deepEqual(calls,[/Approval/.test(original)?'eth_sendTransaction':'eth_signTypedData_v4'])
  await Promise.all(pending)
  const grants=fees.filter(x=>x.valid)
  const before=grants.findLast(x=>x.start<=opened)||grants[0]
  row.renewal=grants.some(x=>x.start>=opened&&x.at>=before.until)
  a(row.renewal);a.equal(blocked+errors,0)
  reason='REJECTED_LOCALLY';passed=true
 }catch(error){
  if(error.name==='TimeoutError')reason+='_TIMEOUT'
  const note=await page.evaluate(()=>['txReview','v4Message'].map(id=>document.getElementById(id)?.textContent).join(' ')).catch(()=>'')
  reason+='_'+(['Waiting for the fee','Checking current','Checking the executor','Checking current permissions','Review unavailable','Waiting for fresh','State changed','Review could not','Gas increased','Updated terms','Fee unavailable','Review paused','Review expired','gas ceiling','Insufficient','QUOTE_STALE','RPC_','GAS_','BUDGET','V5_','DEPTH','MARKET','ACCOUNT','STALE','BALANCE','OBSOLETE','Selection changed','PENDING','Wallet or pending','FEE_POLICY','RELEASE','OVERSIZE','GAS','THROTTLED','Waiting for verified','UNAVAILABLE'].find(v=>note.includes(v))||'OTHER')
 }finally{
  await Promise.all(pending)
  const stats=await page.evaluate(()=>{
   const balances=window.prommxSwapLatency?.()?.balances
   return {visual:window.observed,balanceP95:balances?.p95??null,balanceN:balances?.n??null,
    calls:(window.calls||[]).map(m=>['eth_signTypedData_v4','eth_sendTransaction'].includes(m)?m:'OTHER')}
  }).catch(()=>({}))
  Object.assign(row,stats,{verified,clicks,errors,blocked,reason,passed:passed&&stats.visual?.visualSamples>0&&
   stats.visual.loss+stats.visual.shrinks+stats.visual.unsafe+errors+blocked===0})
  console.log('BROWSER',JSON.stringify({...row,samples:samples.length}))
  await page.close()
 }
}
;(async()=>{
 mkdirSync('observed',{recursive:true})
 console.log('EXPECTED_READER',expected)
 a.match(expected,/^[a-f0-9]{64}$/)
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 async function cooldown(min){
  if(!Number.isFinite(notBefore))throw Error('STOP_RETRY_AFTER')
  await delay(Math.max(min,notBefore-Date.now()))
 }
 try{
  for(const args of [[false,1440,'0.001',16000],[true,390,'0.09',16000],[false,768,'0.002',20000]]){
   if(report.browsers.length)await cooldown(16000)
   await probe(browser,...args)
  }
 }finally{await browser.close()}
 for(let i=1;i<=8;i++){
  await cooldown(i===1?16000:13300)
  const row={n:i,start:Date.now(),valid:false,error:'TRANSPORT'}
  report.standalone.push(row)
  try{
   const r=await fetch(origin+'/intent/fees',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)})
   observe(row,r.status,Object.fromEntries(r.headers),await r.json().catch(()=>null))
  }catch(e){row.ms=Date.now()-row.start;if(e.name==='TimeoutError')row.error='TIMEOUT'}
  console.log('LIVE_FEE',JSON.stringify(row))
 }
 const ok=report.standalone.filter(x=>x.valid)
 report.separate=ok.length>1&&ok.every((x,i)=>!i||x.at>=ok[i-1].until)
 a(report.separate&&ok.length===8&&ok.every(x=>x.belowHistorical)&&report.browsers.every(x=>x.passed))
})().catch(e=>{report.failure=e.message==='STOP_RETRY_AFTER'?'RETRY_AFTER':'INCOMPLETE';process.exitCode=1})
.finally(()=>{
 const {browsers,standalone}=report
 report.end=new Date().toISOString()
 report.summary={plannedBrowsers:3,attempted:browsers.length,full:browsers.filter(x=>x.first).length,reached:browsers.filter(x=>x.calls?.length===1).length,passed:browsers.filter(x=>x.passed).length,
  plannedStandalone:8,reads:standalone.length,valid:standalone.filter(x=>x.valid).length}
 writeFileSync('observed/metrics.json',JSON.stringify(report,null,2))
 console.log('WINDOW',JSON.stringify(report.summary))
})
