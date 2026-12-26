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
  await page.addInitScript(({rpc,owner,i})=>{
   const t=()=>Math.round(performance.now())
   const m=window.bench={proof:[],transport:[],rpc:0}
   const f=window.fetch
   window.fetch=async(...args)=>{
    const path=String(args[0]),start=t()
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
    if(id==='txConfirm')m.confirm=t()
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
     m.transport.push({ms:t()-m.confirm,selector:params[0].data.slice(0,10),to:params[0].to})
     throw Object.assign(Error('Metric adapter rejected locally'),{code:4001})
    }
    if(!['eth_getBalance','eth_getTransactionCount'].includes(method))throw Error(method)
    return (await (await f(rpc,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),headers:{'Content-Type':'application/json'}})).json()).result
   }}
  },{owner:market.roles.treasury,rpc:market.rpc,i})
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
 }catch(e){tag.problem=e.message.slice(0,135)}
 finally{
  const m=await page.evaluate(()=>({...window.bench,status:document.querySelector('#txReview [role=status]')?.textContent?.slice(0,155),details:window.bench.transport.length?undefined:document.getElementById('txReview')?.innerText.slice(0,440),diag:window.prommxSwapDiagnostics?.()})).catch(()=>({}))
  if(m.first)tag.prepare=m.first-m.review
  const result={...tag,...m,errors}
  console.log('metric',JSON.stringify(result));samples.push(result)
  await page.close()
  assert.equal(errors.length,0)
  assert(!m.transport||m.transport.length<=1)
  if(m.transport?.length)assert(['0x095ea7b3','0xa6b3ad6a'].includes(m.transport[0].selector))
 }
}
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME})
 try{
  for(const [i,ms] of [250,350,4500,250,8200,250,2500,250,6000,350].entries()){
   const t=Date.now()
   await run(b,i,i%2===1,ms)
   fs.writeFileSync('latency.json',JSON.stringify(samples,null,2))
   if(i!==9)await new Promise(r=>setTimeout(r,Math.max(4000,27000-(Date.now()-t))))
  }
 }finally{await b.close()}
 assert(samples.some(x=>x.transport?.length))
})()
