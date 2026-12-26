'use strict'
// Explicit, optional smoke test of the isolated site. No wallet extension,
// private keys or RPC writes. Reject the first EIP-1193 handoff locally.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {plans}=require('../v5/runtime234.cjs')
const {erc}=require('../../vault/operations.cjs')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
async function check(direction,trader,amount,surface){
 const market=plans().mainnet
 const buy=direction==='buy',desk=surface==='overview'
 assert(['sell','buy'].includes(direction)&&['overview','trading'].includes(surface))
 assert(/^0x[0-9a-fA-F]{40}$/.test(trader)&&/^\d+([.,]\d+)?$/.test(amount))
 const browser=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 try{
  const page=await browser.newPage({ignoreHTTPSErrors:process.env.PROXY_TEST_TLS==='1',viewport:{width:1440,height:1024}})
  page.setDefaultTimeout(100000)
  const errors=[],orders=[]
  const fs=require('node:fs')
  const shot=async name=>{
   if(!process.env.CAPTURE_SWAP)return
   fs.mkdirSync('shots',{recursive:true})
   await page.screenshot({path:'shots/'+surface+'-'+direction+'-'+name+'.png',fullPage:true,animations:'disabled'})
  }
  const trace=async name=>console.log(name,JSON.stringify(await page.evaluate(()=>Object.fromEntries(
   ['deskAmount','deskDepth','deskReceive','liveQuoteStatus','v4Message','txReview','address','deskWallet'].map(id=>{
    const n=document.getElementById(id)
    return [id,(n?.value||n?.innerText||'').slice(0,1000)]
   })))))
  page.on('response',async r=>{if(r.url().endsWith('/api/v5/quote')&&!r.ok())console.log('quote failure',r.status(),(await r.text()).slice(0,150))})
  try{
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',async res=>{
   if(res.url()!==origin+'/api/v5/quote'||!res.ok())return
   const v=await res.json().catch(()=>null)
   if(v?.order)orders.push({signatures:v.signatures.length,trader:v.order.trader,buy:v.order.buy,input:v.order.maxIn,output:v.order.minOut})
  })
  await page.addInitScript(({trader,rpc,chain,desk})=>{
   window.calls=[]
   window.ethereum={isRabby:desk,isMetaMask:!desk,on(){},removeListener(){},async request({method,params}){
    if(method==='eth_chainId')return '0x'+chain.toString(16)
    if(['eth_requestAccounts','eth_accounts'].includes(method))return [trader]
    if(method==='eth_sendTransaction'){
     const t=params[0],selector=t.data.slice(0,10)
     window.calls.push({selector,chain:t.chainId,account:t.from,token:t.to,nonce:t.nonce,gas:t.gas,value:t.value,
      approval:selector==='0x095ea7b3'?t.data:null})
     throw Object.assign(Error('Read-only test adapter · nothing sent'),{code:4001})
    }
    if(!['eth_getTransactionCount','eth_getBalance'].includes(method))throw Error('Unexpected '+method)
    const r=await fetch(rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
    return (await r.json()).result
   }}
  },{trader,rpc:market.rpc,chain:market.chain,desk})
  await page.goto(origin+'/?v5=99901#mainnet/overview',{waitUntil:'domcontentloaded'})
  await page.click('#swapConnect')
  await page.waitForFunction(()=>document.getElementById('address').textContent.startsWith('0x'))
  await page.waitForFunction(()=>document.getElementById('deskDepth').textContent.includes('HYPE')&&document.getElementById('deskCosts').textContent.includes('0.1%'))
  await page.waitForFunction(()=>/^\d/.test(document.querySelector('#swapWalletWHYPE').textContent))
  const geometry=()=>page.evaluate(()=>['deskPerformance','deskStrategyPlot','deskSwapPreview'].map(id=>document.getElementById(id).getBoundingClientRect().height))
  const small=buy
  if(small)await page.setViewportSize({width:390,height:844})
  if(!desk){await page.click('#tradeTab');await page.selectOption('#forgeDirection',direction)}
  else if(buy)await page.click('#deskDownArrow')
  await page.waitForTimeout(300)
  const heights=await geometry()
  await page.waitForFunction(()=>!document.querySelector('#swapMax').disabled)
  await page.click('#swapMax')
  assert(Number(await page.inputValue(desk?'#deskAmount':'#forgeSize'))>0)
  await page.fill(desk?'#deskAmount':'#forgeSize',amount)
  await page.waitForTimeout(1450) // click during or just after prefetch
  assert.equal(orders.length,0,'Typing must never reserve order proofs')
  await trace('before-review')
  await shot('input')
  await page.click(desk?'#deskReview':'#sendSwap')
  await page.waitForFunction(()=>['txConfirm','txCancel'].some(id=>document.getElementById(id).offsetWidth>0))
  assert(await page.isVisible('#txConfirm'),'Wallet review did not open')
  await trace('review')
  const captureModal=async state=>{
   const image=await page.locator('#txReview').screenshot({type:'jpeg',quality:76,animations:'disabled'})
   const file='after-'+surface+'-'+direction+'-'+state
   const data=image.toString('base64')
   for(let i=0;i<data.length;i+=3500)console.log('FRAME',file,i,data.slice(i,i+3500))
  }
  await captureModal('review')
  let review=await page.innerText('#txReview')
  assert(orders.length&&orders.every(o=>o.signatures===4&&o.buy===buy&&o.trader.toLowerCase()===trader.toLowerCase()))
  assert.match(review,/Review · (18[0]|17\d|60|59)s/)
  assert.match(review,/Passed · eth_call/)
  if(!buy)assert.match(review,/Review · (180|17\d)s/)
  assert.deepEqual(await page.evaluate(()=>window.calls),[])
  if(!buy)assert.match(review,/\nSwap\n/,'An approved sale must go directly to the swap review')
  for(let revision=0;revision<3;revision++){
   // Only this rejecting test provider exists. Each changed review requires
   // its own simulated click. No wallet request is ever retried.
   if(revision){
    review=await page.innerText('#txReview')
    assert.match(review,/Review updated transaction/)
    assert.match(review,/Changes/);assert.match(review,/Passed · eth_call/)
    if(!buy)assert.match(review,/\nSwap\n/)
    await trace('updated-economic-review')
   }
   await page.evaluate(()=>{const button=document.getElementById('txConfirm');button.click();button.click()})
   await page.waitForFunction(()=>window.calls.length||['txConfirm','txCancel'].some(id=>document.getElementById(id).offsetWidth>0))
   if(await page.evaluate(()=>window.calls.length))break
  }
  const requests=await page.evaluate(()=>window.calls)
  assert.equal(requests.length,1,'Expected one request. Inspect for a new economic review or an expired source.')
  const diag=await page.evaluate(()=>window.prommxSwapDiagnostics())
  assert.equal(diag.events.filter(e=>e.stage==='WALLET_CONFIRMATION').length,1)
  console.log('stages',JSON.stringify(diag))
  const [tx]=requests
  assert.equal(tx.account.toLowerCase(),trader.toLowerCase())
  assert.equal(Number(tx.chain),market.chain)
  assert(BigInt(tx.gas)>0n&&BigInt(tx.value)===0n)
  if(tx.approval){
   const [spender,n]=erc.decodeFunctionData('approve',tx.approval)
   assert.equal(spender,market.amm)
   assert.equal(tx.token,market.tokens[buy?1:0])
   if(n===0n)assert.match(review,/Reset allowance/)
   else assert.equal(n,BigInt(orders.at(-1).input))
   assert.match(review,/Approval/)
  }else{
   assert.equal(tx.token,market.amm)
   assert.equal(tx.selector,'0xa6b3ad6a')
   assert.match(review,/Swap/)
  }
  await page.waitForFunction(()=>document.getElementById('txReview').textContent.includes('nothing sent'))
  await shot('rejected')
  await captureModal('rejection')
  await page.click('#txCancel')
  await page.waitForTimeout(200)
  assert.equal((await page.evaluate(()=>window.calls)).length,1)
  if(desk){
   const expanded=await geometry()
   console.log('chart',JSON.stringify({heights,expanded}))
   assert.deepEqual(heights.slice(0,2),expanded.slice(0,2))
   assert.equal(await page.locator((buy?'#quoteBox':'#baseBox')+' #deskAmount').count(),1)
   const width=await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,document.querySelector('#deskWallet').getBoundingClientRect().right])
   console.log('layout',width)
   assert(width[2]<=width[0]+1)
  }
  await shot('wallet')
  assert.deepEqual(errors,[])
  return {surface,direction,orders,requests,adapter:desk?'Rabby':'MetaMask',rejected:4001,transmitted:0}
  }catch(e){await trace('failure');await shot('error');throw e}
 }finally{await browser.close()}
}
if(require.main===module)check(...process.argv.slice(2)).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={check}
