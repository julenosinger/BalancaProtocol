'use strict'
// Observe the deployed Preview from cold browser contexts. The only EIP-1193
// write is recorded and rejected inside this process. No signing or RPC writes.
const {chromium}=require('playwright'),{plans}=require('../v5/runtime234.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const market=plans().mainnet,samples=[]
async function run(browser,i,buy,delay){
 const page=await browser.newPage({viewport:{width:1440,height:1024}})
 const tag={i,side:buy?'buy':'sell',delay},errors=[]
 sample:try{
  page.setDefaultTimeout(47000)
  page.on('pageerror',e=>errors.push(e.message.slice(0,120)))
  await page.addInitScript(({rpc,owner,i,hold})=>{
   const t=()=>Math.round(performance.now())
   const m=window.bench={proof:[],transport:[],rpc:0,envelopes:0,methods:0,walletReads:0}
   const f=window.fetch
   window.fetch=async(...args)=>{
    const path=String(args[0]),start=t()
    try{
     const body=JSON.parse(args[1]?.body)
     const count=[body].flat().filter(c=>c?.jsonrpc==='2.0'&&typeof c?.method==='string').length
     if(count){m.envelopes++;m.methods+=count}
    }catch{}
    const resp=await f(...args)
    if(path.endsWith('/api/v5/quote')){
     const b=await resp.clone().json().catch(()=>({}))
     m.proof.push({start,ms:t()-start,status:resp.status,signers:b.signatures?.length,reason:b.error,remaining:b.expires-Date.now()})
    }
    if(path.includes('elysium'))m.rpc++
    return resp
   }
   const $=id=>document.getElementById(id)
   document.addEventListener('click',e=>{
    const id=e.target.closest('button')?.id
    if(id==='swapConnect')m.connect=t()
    if(id==='deskReview')m.review=t()
    if(id==='txConfirm'){m.confirm=t();m.button=e.target.innerText;m.atClick=m.methods}
   },true)
   document.addEventListener('input',e=>{if(e.target.id==='deskAmount')m.input=t()},true)
   const watch=()=>{
    if(!m.balance&&m.connect&&['WHYPE','USDC','HYPE'].every(s=>/^\d/.test($('swapWallet'+s)?.textContent)))m.balance=t()-m.connect
    if(!m.indicative&&m.input&&/^\d/.test($('deskReceive')?.textContent))m.indicative=t()-m.input
    if(m.review&&$('txConfirm')?.offsetWidth&&!m.first){m.first=t();m.badge=$('txBadge').innerText}
    requestAnimationFrame(watch)
   }
   requestAnimationFrame(watch)
   window.ethereum={isRabby:i%2===0,isMetaMask:i%2===1,on(){},removeListener(){},async request({method,params}){
    if(method==='eth_chainId')return '0x1863d'
    if(method==='eth_requestAccounts'||method==='eth_accounts')return [owner]
    if(method==='eth_sendTransaction'){
     const tx=params[0],started=t()
     m.transport.push({ms:started-m.confirm,methods:m.methods-m.atClick,accountOK:tx.from.toLowerCase()===owner.toLowerCase(),
      chain:Number(tx.chainId),gas:Number(tx.gas),value:Number(tx.value),nonce:Number(tx.nonce),selector:params[0].data.slice(0,10),to:params[0].to})
     m.rpcAtHandoff=m.rpc
     m.methodsAtHandoff=m.methods
     await new Promise(resolve=>setTimeout(resolve,hold))
     m.walletHeld=t()-started
     m.notice=$('txReview').innerText.slice(-180)
     throw Object.assign(Error('Metric adapter rejected locally'),{code:4001})
    }
    if(!['eth_getBalance','eth_getTransactionCount'].includes(method))throw Error(method)
    m.walletReads++
    // Never return undefined on JSON-RPC errors. This adapter only reads
    // public data. Retry the same read once on a temporary provider error.
    for(let attempt=0;attempt<2;attempt++){
     const start=t(),id=1+attempt
     const r=await f(rpc,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id,method,params}),headers:{'Content-Type':'application/json'}})
     const x=await r.json().catch(()=>null)
     const ok=r.ok&&x?.jsonrpc==='2.0'&&x.id===id&&!x.error&&typeof x.result==='string'&&/^0x[0-9a-f]+$/i.test(x.result)
     ;(m.adapterRPC??=[]).push({method,attempt,ms:t()-start,http:r.status,code:x?.error?.code,ok})
     if(ok)return x.result
     const wait=r.headers.get('retry-after')
     if(attempt||wait&&(!/^\d+$/.test(wait)||Number(wait)>2)||
        !([429,503,502,504].includes(r.status)||[-32005,-32017,-32002,-32016].includes(x?.error?.code)))
      throw Error('Invalid wallet read '+method+' HTTP '+r.status+' RPC '+(x?.error?.code??'invalid'))
     await new Promise(resolve=>setTimeout(resolve,Math.max(900,Number(wait)*1000)))
    }
   }}
  },{owner:market.roles.treasury,rpc:market.rpc,i,hold:buy?0:delay})
  await page.goto(origin+'/?v5=99901#mainnet/overview',{waitUntil:'domcontentloaded'})
  await page.click('#swapConnect')
  await page.waitForFunction(()=>window.bench.balance&&document.querySelector('#deskCosts').innerText.includes('0.1%')&&document.getElementById('deskDepth').innerText.includes('HYPE'))
  if(buy)await page.click('#deskDownArrow')
  await page.fill('#deskAmount',buy?'0.074':'0.001')
  await page.waitForTimeout(1200)
  await page.click('#deskReview')
  const wait=()=>page.waitForFunction(()=>['txConfirm','txCancel'].some(id=>document.getElementById(id).offsetWidth>0))
  await wait()
  if(!await page.isVisible('#txConfirm'))break sample
  await page.waitForTimeout(delay)
  await page.click('#txConfirm')
  await page.waitForFunction(()=>window.bench.transport.length||['txConfirm','txCancel'].some(id=>document.getElementById(id).offsetWidth>0))
  tag.after=await page.evaluate(()=>Math.round(performance.now())-window.bench.confirm)
  const updated=await page.evaluate(()=>document.getElementById('txConfirm').offsetWidth>0&&
   document.getElementById('txHeading').textContent==='Review updated transaction')
  if(updated){
   tag.reprice=true
   tag.newTerms=await page.locator('#txReview dd').first().innerText()
   // This is a NEW simulated consent on a fresh review. Report separately.
   await page.click('#txConfirm')
   await page.waitForFunction(()=>window.bench.transport.length||['txConfirm','txCancel'].some(id=>document.getElementById(id).offsetWidth>0))
  }
  await page.waitForFunction(()=>!window.bench.transport.length||window.bench.walletHeld!=null,null,{timeout:71000})
 }catch(e){tag.problem=e.message.slice(0,135)}
 finally{
  const m=await page.evaluate(()=>({...window.bench,status:document.querySelector('#txReview [role=status]')?.textContent?.slice(0,155),details:window.bench.transport.length?undefined:document.getElementById('txReview')?.innerText.slice(0,440),diag:window.prommxSwapDiagnostics?.()})).catch(()=>({}))
  if(m.first)tag.prepare=m.first-m.review
  const result={...tag,...m,errors}
  console.log('metric',JSON.stringify(result));samples.push(result)
  await page.close()
  assert.equal(errors.length,0)
  assert(!m.transport||m.transport.length<=1)
  if(m.transport?.length){
   const tx=m.transport[0]
   assert(tx.accountOK&&tx.chain===market.chain&&tx.gas>0&&tx.value===0&&Number.isSafeInteger(tx.nonce))
   assert(['0x095ea7b3','0xa6b3ad6a'].includes(tx.selector))
   if(tx.selector==='0xa6b3ad6a'){
    assert.equal(tx.to.toLowerCase(),market.amm.toLowerCase())
    assert(m.diag.events.some(e=>e.stage==='inclusionAtWallet'&&e.ms>5000))
    assert(m.diag.events.some(e=>e.stage==='evidenceAtWallet'&&e.ms>0))
   }else assert.equal(tx.to.toLowerCase(),market.tokens[buy?1:0].toLowerCase())
  }
 }
}
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME})
 try{
  const repeat=process.env.RECHECK_APPROVAL==='1'
  const times=repeat?[0,0,0,0]:[0,0,5000,5000,15000,15000,30000,30000,60000,60000]
  for(const [i,ms] of times.entries()){
   const t=Date.now()
   await run(b,i,repeat||i%2===1,ms)
   fs.writeFileSync('latency.json',JSON.stringify(samples,null,2))
   if(i+1<times.length)await new Promise(r=>setTimeout(r,Math.max(4000,27000-(Date.now()-t))))
  }
 }finally{await b.close()}
 assert(samples.some(x=>x.transport?.length))
 if(process.env.RECHECK_APPROVAL==='1'){
  assert.equal(samples.length,4)
  for(const x of samples){
   assert.equal(x.transport?.length,1,x.status||x.problem)
   assert.equal(x.transport[0].selector,'0x095ea7b3')
   assert(x.adapterRPC.some(r=>r.ok&&r.method==='eth_getTransactionCount'))
  }
 }
})()
