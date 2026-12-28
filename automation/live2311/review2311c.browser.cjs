'use strict'
// Real C UI and public Mainnet calls. Ephemeral browser, no keys. Even if
// an adapter request is reached, reject it locally and block relay writes.
const fs=require('node:fs'),a=require('node:assert/strict')
const {chromium}=require('playwright'),{createHash}=require('node:crypto')
const {encode,predict}=require('../../vault/intent239.cjs')
const c=require('../live239/release.json')
const origin='https://prommx-2311c-preview.julenosinger.workers.dev'
const owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const data='0x7ecebe0000000000000000000000000001de545e8fea5ecaab78ec2c09e6d98117f7687d'
const folder='review-c',rows=[]
const urls=[...c.rpc,'https://elysium.drpc.org']
const key=['prommx239',c.chain,c.router,owner].join('/')
fs.mkdirSync(folder,{recursive:true})
function fixture(){
 // Unsent, unsigned local fixture only. Block previously observed in the
 // original PublicNode failure. Real getLogs and nonce RPCs are required.
 const i={owner,trader:predict(c.router,c.implementation,owner),receiver:owner,market:c.amm,tokenIn:c.tokens[0],tokenOut:c.tokens[1],
  buy:false,size:'1315391717000000',maxIn:'2000000000000000',minOut:'1',maxPoolFee:'1000',executorFee:'684608283000000',nonce:'4',marketNonce:'4',validAfter:'1',expires:'301'}
 return {uid:'local-read-fixture',stage:'DELIVERY_UNCERTAIN',at:Date.now(),id:encode(c,i).digest,intent:i,startBlock:32720548}
}
async function once(browser,name,width,buy,amount,history=false){
 const row={name,buy,width,amount,history,readonly:true,nonce:[],fees:[],blocked:[],errors:[],rpcErrors:[],wallet:[],sha:null}
 rows.push(row)
 const page=await browser.newPage({viewport:{width,height:930}})
 const tasks=[]
 page.on('pageerror',e=>row.errors.push(e.message.slice(0,150)))
 await page.route('**/*',route=>{
  const r=route.request(),u=new URL(r.url())
  if(['GET','HEAD','OPTIONS'].includes(r.method()))return route.continue()
  const body=r.postDataJSON(),items=[].concat(body)
  if(r.method()==='POST'&&urls.includes(u.origin)&&items.every(q=>/^eth_(call|get[A-Z]\w+|chainId|gasPrice|blockNumber|estimateGas|feeHistory|maxPriorityFeePerGas)$/.test(q.method)))return route.continue()
  if(u.origin==='https://api.hyperliquid.xyz'&&u.pathname==='/info'&&['clearinghouseState','l2Book','allMids','metaAndAssetCtxs'].includes(body.type))return route.continue()
  row.blocked.push(u.origin+u.pathname);return route.abort()
 })
 page.on('response',r=>tasks.push((async()=>{
  const u=new URL(r.url())
  if(u.pathname==='/vault/forge-reader.js')row.sha=createHash('sha256').update(await r.body()).digest('hex')
  if(u.pathname.startsWith('/intent/activity/')){
   const items=await r.json().catch(()=>null)
   row.ownerHint=Array.isArray(items)&&items.some(v=>v.hash==='0x716141aed88b30f13a7112ec758cea8b33a2594d15e66709d5c5c2afcb49d89d')
  }
  if(u.pathname==='/intent/fees'){
   const v=await r.json().catch(()=>({}))
   row.fees.push([r.status(),v.error||v.executorFees,r.headers()['x-quote-source']])
  }
  if(urls.includes(u.origin)&&r.request().method()==='POST'){
   const requests=[].concat(r.request().postDataJSON()),results=[].concat(await r.json().catch(()=>null))
   for(const q of requests){
    const reply=results.find(v=>v?.id===q.id)
    if(!r.ok()||reply?.error)row.rpcErrors.push([u.hostname,r.status(),q.method,reply?.error?.code])
    if(q.method==='eth_call'&&q.params[0].to.toLowerCase()===c.router.toLowerCase()&&q.params[0].data===data)
     row.nonce.push({source:u.origin,block:q.params[1],result:reply?.result||null})
   }
  }
 })().catch(e=>row.errors.push(String(e).slice(0,130)))))
 await page.addInitScript(({owner,key,record})=>{
  if(record)localStorage.setItem(key,JSON.stringify([record]))
  window.rejected=[]
  window.ethereum={isRabby:true,on(){},removeListener(){},request:async({method})=>{
   if(method==='eth_chainId')return '0x'+(99901).toString(16)
   if(['eth_accounts','eth_requestAccounts'].includes(method))return [owner]
   window.rejected.push(method)
   throw Object.assign(Error('Read-only test adapter rejected the request'),{code:4001})
  }}
 },{owner,key,record:history?fixture():null})
 try{
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'})
  await page.click('#connect')
  await page.waitForFunction(a=>document.getElementById('address').textContent===a,owner)
  if(buy)await page.click('#deskDownArrow')
  await page.fill('#deskAmount',amount)
  await page.locator('#deskAmount').blur()
  await page.waitForFunction(()=>document.querySelector('#liveQuoteStatus')?.dataset.quote==='Ready'&&!document.querySelector('#deskReview').disabled)
  const start=Date.now()
  await page.click('#deskReview')
  if(history){
   await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key))[0]?.stage==='EXPIRED'||JSON.parse(localStorage.getItem(key))[0]?.cursor>32721547,key,{timeout:15000})
   row.recovered=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[0].stage,key)
  }else{
   await page.waitForSelector('#txReview[open] #txConfirm:visible',{timeout:14000})
   row.ms=Date.now()-start
   row.review=await page.locator('#txReview').innerText()
   a.match(row.review,/Review swap intent|Review token approval/i)
   await page.locator('#txReview').screenshot({path:folder+'/'+name+'.png'})
   // Only in the rejecting adapter. A visible second approval review is
   // not a wallet call. Never auto-confirm this branch in the application.
   row.reviews=[]
   const fields=()=>page.locator('#txReview dl dt').evaluateAll(items=>Object.fromEntries(items.map(dt=>[dt.textContent,dt.nextElementSibling.textContent])))
   const before=await fields()
   for(let step=0;step<3;step++){
    if(step){
     const dialog=await page.locator('#txReview').innerText()
     const refreshed=await fields()
     a.match(row.review,/Review token approval/i)
     a.match(dialog,/Gas increased/)
     a.deepEqual(await page.evaluate(()=>window.ethereum.request({method:'eth_accounts'})),[owner])
     a.equal(refreshed['Previous gas cap'],before['Maximum approval gas cost'])
     a(refreshed['Previous gas cap'])
     for(const k of ['Network','Token','Spender · personal adapter','Approval','Current allowance']){
      a(before[k]&&refreshed[k])
      a.equal(refreshed[k],before[k])
     }
     row.reviews.push(dialog)
     Object.assign(before,refreshed)
    }
    a.equal(await page.evaluate(()=>window.rejected.length),0)
    await page.click('#txConfirm')
    await page.waitForFunction(()=>window.rejected.length>0||
     document.querySelector('#txReview[open] #txConfirm')?.offsetWidth>0||
     document.querySelector('#txReview[open] #txCancel')?.innerText==='Close',null,{timeout:14000})
    if(await page.evaluate(()=>window.rejected.length>0))break
    a(await page.isVisible('#txReview[open] #txConfirm'),'No wallet call or refreshed review')
   }
   a.equal(await page.evaluate(()=>window.rejected.length),1)
   await page.waitForTimeout(700)
   if(name==='owner-sell'){
    await page.click('#txCancel')
    await page.click('#eventsTab')
    // Only ledger entries independently reconciled by the public UI.
    await page.waitForFunction(()=>[...document.querySelectorAll('#manualHistory div')].some(x=>x.innerText?.includes('Swap · Finalized')&&x.querySelector('a[href*="/tx/"]')))
    await page.waitForTimeout(5200)
    row.activity=await page.evaluate(()=>[...document.querySelectorAll('#manualHistory div')].filter(x=>x.innerText?.startsWith('Swap · Finalized')&&x.querySelector('a[href*="/tx/"]')).map(x=>({hash:x.querySelector('a').href.split('/').pop(),text:x.innerText.slice(0,185)})))
    a(row.activity.length>0)
    await page.screenshot({path:folder+'/activity.png'})
   }
  }
  await Promise.all(tasks)
  a.equal(row.sha,process.env.SOAK_BROWSER_SHA256)
  a.equal(row.errors.length,0)
  a.equal(row.blocked.length,0)
  const expected=history?[urls[1],urls[2]]:[urls[0],urls[2]]
  a(row.nonce.some(x=>x.result&&/^0x[0-9a-f]{64}$/i.test(x.result)&&expected.every(s=>row.nonce.some(y=>x.block===y.block&&x.result===y.result&&y.source===s))))
  if(history){
   a(!row.nonce.some(x=>x.source===urls[0]))
   a(row.nonce.every(x=>Number(x.block)===32721547))
  }
  row.ok=true
 }catch(e){
  row.failure=e.message.slice(0,160)
  row.message=await page.evaluate(()=>['v4Message','liveQuoteStatus','txReview','deskReview'].map(id=>document.getElementById(id)?.innerText?.slice(-300)))
  await page.screenshot({path:folder+'/'+name+'-failure.png'}).catch(()=>{})
 }finally{
  row.wallet=await page.evaluate(()=>window.rejected||[])
  if(history?row.wallet.length!==0:row.wallet.length!==1||row.wallet[0]!==(/approval/i.test(row.review||'')?'eth_sendTransaction':'eth_signTypedData_v4'))row.ok=false
  await page.close()
  console.log('REVIEW_C',JSON.stringify({...row,review:row.review?.split('\n')[0]}))
  fs.writeFileSync(folder+'/attempts.json',JSON.stringify(rows,null,2))
 }
}
async function main(){
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  for(const spec of [['owner-sell',1440,false,'0.001'],['sell',1440,false,'0.002'],['buy',390,true,'0.09'],['history',768,false,'0.002',true],['approval',1440,true,'0.15']]){
   await once(browser,...spec)
   await new Promise(r=>setTimeout(r,4500))
  }
 }finally{await browser.close()}
 a(rows.length===5&&rows.every(r=>r.ok),'See all adapter attempts')
}
main().catch(e=>{console.error(e);process.exitCode=1})
