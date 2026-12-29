'use strict'
// Local reader candidate over the live 12A page. Public read requests only.
// This is NOT a deployed browser test. No wallet signing or relay delivery.
const {chromium}=require('playwright'),a=require('node:assert/strict')
const {readFileSync}=require('node:fs'),{createHash}=require('node:crypto')
const c=require('../live239/release.json')
const owner=readFileSync('automation/live2311/review2311c.browser.cjs','utf8').match(/const owner='(0x[a-fA-F0-9]{40})'/)[1]
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
const reader=readFileSync(process.argv[2])
const rpc=[...c.rpc,'https://elysium.drpc.org']
async function probe(browser,buy,width,amount,pause){
 const page=await browser.newPage({viewport:{width,height:930},serviceWorkers:'block'})
 let injected=0,blocked=0,errors=0,started=0,opened=0,clicks=0,passed=false,reason='OPEN'
 const transitions=[],fees=[]
 page.on('pageerror',()=>{errors++})
 await page.route('**/*',route=>{
  const r=route.request(),u=new URL(r.url())
  if(u.origin===origin&&u.pathname==='/vault/forge-reader.js'&&r.method()==='GET'){
   injected++
   return route.fulfill({status:200,contentType:'application/javascript',body:reader})
  }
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
 page.on('response',async r=>{
  if(new URL(r.url()).pathname!=='/intent/fees')return
  const b=await r.json().catch(()=>null)
  fees.push([r.status(),b?.policy==='2312A'?b.executorFees?.[+buy]:null,b?.until-b?.at||0,b?.until-Date.now()||0,['THROTTLED','BUSY','STALE','UNAVAILABLE','INCONSISTENT'].includes(b?.error)?b.error:null])
 })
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
  await page.click('#connect')
  await page.waitForFunction(a=>document.getElementById('address').textContent===a,owner)
  if(buy)await page.click('#deskDownArrow')
  await page.fill('#deskAmount',amount)
  await page.locator('#deskAmount').blur()
  reason='QUOTE'
  await page.waitForFunction(()=>document.querySelector('#liveQuoteStatus')?.dataset.quote==='Ready'&&!document.querySelector('#deskReview').disabled)
  reason='REVIEW'
  started=Date.now()
  await page.click('#deskReview')
  await page.waitForSelector('#txReview[open] #txConfirm:visible',{timeout:14000})
  opened=Date.now()
  const original=await page.locator('#txReview dl').innerText()
  a.match(original,/Executor|executor/)
  await page.waitForTimeout(pause)
  a.equal(await page.locator('#txReview dl').innerText(),original)
  reason='CONFIRM'
  for(;clicks<4;){
   a.equal(await page.evaluate(()=>window.calls.length),0)
   a(await page.isVisible('#txReview[open] #txConfirm'))
   const fields=await page.locator('#txReview dl').innerText()
   a.match(fields,/99901/);a.match(fields,/fee|Fee/)
   const button=await page.locator('#txConfirm').innerText()
   transitions.push(/refresh/i.test(button)?'recover':/recheck/i.test(button)?'recheck':/intent/i.test(button)?'sign':'approval')
   if(transitions.at(-1)==='recover'){
    reason='BACKOFF'
    await page.waitForFunction(()=>document.querySelector('#txClock')?.innerText.includes('Next read in 0s'),null,{timeout:14000})
   }
   reason='CONFIRM'
   clicks++
   await page.click('#txConfirm')
   await page.waitForFunction(()=>window.calls.length>0||document.querySelector('#txReview[open] #txConfirm')?.offsetWidth>0||
    document.querySelector('#txReview[open] #txCancel')?.innerText==='Close',null,{timeout:14000})
   if(await page.evaluate(()=>window.calls.length))break
  }
  const calls=await page.evaluate(()=>window.calls)
  a.deepEqual(calls,[/Approval/.test(original)?'eth_sendTransaction':'eth_signTypedData_v4'])
  a(fees.some(x=>x[1]&&x[2]>0&&x[2]<=12000))
  a.equal(injected,1);a.equal(blocked+errors,0)
  reason='REJECTED_LOCALLY';passed=true
 }catch(error){
  if(error.name==='TimeoutError')reason+='_TIMEOUT'
  const note=await page.evaluate(()=>['v4Message','txReview','liveQuoteStatus','deskReview'].map(id=>document.getElementById(id)?.textContent).join(' ')).catch(()=>'')
  reason+='_'+(['Waiting for the fee','Checking current','Checking the executor','Checking current permissions','Review unavailable','Waiting for fresh','State changed','Review could not','Gas increased','Updated terms','Fee unavailable','Review paused','Review expired','gas ceiling','Insufficient','QUOTE_STALE','RPC_','GAS_','BUDGET','V5_','DEPTH','MARKET','ACCOUNT','STALE','BALANCE','OBSOLETE','Selection changed','PENDING','Wallet or pending','FEE_POLICY','RELEASE','OVERSIZE','GAS','THROTTLED','Waiting for verified','UNAVAILABLE'].find(v=>note.includes(v))||'OTHER')
 }finally{
  const methods=await page.evaluate(()=>window.calls||[]).catch(()=>[])
  console.log('READ_ONLY_ADAPTER',JSON.stringify({buy,width,pause,openedMs:opened?opened-started:null,clicks,transitions,errors,blocked,methods,reason,fees}))
  await page.close()
 }
 return passed
}
;(async()=>{
 console.log('CANDIDATE_READER',createHash('sha256').update(reader).digest('hex'))
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 let count=0
 try{
  for(const args of [[false,1440,'0.001',16000],[true,390,'0.09',16000],[false,768,'0.002',20000]]){
   if(count||args[1]!==1440)await new Promise(r=>setTimeout(r,6500))
   count+=Number(await probe(browser,...args))
  }
 }finally{await browser.close()}
 a.equal(count,3)
})().catch(()=>{process.exitCode=1})
