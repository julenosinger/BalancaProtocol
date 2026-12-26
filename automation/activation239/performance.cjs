'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {plans}=require('../v5/runtime234.cjs')
const origin='https://prommx-239-preview.julenosinger.workers.dev'
async function check(browser,network,trial){
 const times={trial,network}
 const pt=trial%2===1
 const p=plans()[network],owner=p.roles.treasury
 const page=await browser.newPage({viewport:pt?{width:390,height:844}:{width:1440,height:1024},locale:'pt-BR',colorScheme:pt?'light':'dark'})
 const errors=[],writes=[]
 page.setDefaultTimeout(50000)
 page.on('pageerror',e=>errors.push(e.message.slice(0,130)))
 page.on('request',r=>{if(r.url().startsWith(origin)&&r.method()!=='GET')writes.push([r.method(),new URL(r.url()).pathname])})
 await page.addInitScript(({chain,address,rpc})=>{
  const events=new Map()
  window.transports=[]
  window.changeAccount=next=>{address=next;events.get('accountsChanged')?.forEach(fn=>fn([next]))}
  window.ethereum={isRabby:true,on(k,f){if(!events.has(k))events.set(k,new Set());events.get(k).add(f)},
   removeListener(k,f){events.get(k)?.delete(f)},async request({method,params}){
    if(method==='eth_accounts'||method==='eth_requestAccounts')return [address]
    if(method==='eth_chainId')return '0x'+chain.toString(16)
    if(['eth_getBalance','eth_getTransactionCount'].includes(method)){
     const r=await fetch(rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method,params,id:1})})
     return (await r.json()).result
    }
    window.transports.push(method)
    throw Object.assign(Error('Check only, rejected locally'),{code:4001})
   }}
 },{chain:p.chain,address:owner,rpc:p.rpc})

 try{
  const navigation=Date.now()
  await page.goto(origin+'/?v5='+p.chain+(pt?'&lang=pt':'')+'#'+network+'/overview',{waitUntil:'domcontentloaded',timeout:16000})
  await page.waitForSelector('#deskWorkspace[data-atomic] #deskAmount',{timeout:12000})
  await page.waitForFunction(()=>document.getElementById('deskCosts').textContent.includes('0.1%'),null,{timeout:12000})
  times.ready=Date.now()-navigation
  const start=Date.now()
  await page.click('#swapConnect',{timeout:4500})
  await page.waitForFunction(()=>['WHYPE','USDC','HYPE'].every(k=>/^\d/.test(document.getElementById('swapWallet'+k)?.textContent||'')),null,{timeout:10000})
  times.balances=Date.now()-start
  const filled=Date.now()
  await page.fill('#deskAmount',pt?'0,0005':'0.0005',{timeout:3500})
  await page.waitForFunction(()=>document.getElementById('deskReceive').title?.includes('VWAP'),null,{timeout:8000})
  times.indicative=Date.now()-filled
  times.viewport=pt?'mobile':'desktop'
  times.walletRead=await page.evaluate(()=>window.prommxSwapDiagnostics().events.filter(e=>e.stage==='walletSnapshot').at(-1)?.ms)
  assert.deepEqual(errors,[])
  assert.deepEqual(writes,[])
  assert.deepEqual(await page.evaluate(()=>window.transports),[])
 }catch(e){times.failure=e.message.split('\n')[0].slice(0,130)}
 finally{await page.close()}
 console.log('READ_SAMPLE239',JSON.stringify(times))
 return times
}
async function main(){
 const {summary}=require('../../vault/latency239.cjs')
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
 const rows=[]
 try{
  for(let trial=0;trial<8;trial++){
   rows.push(await check(browser,'mainnet',trial))
   if(trial!==7)await new Promise(r=>setTimeout(r,1600))
  }
 }finally{await browser.close()}
 const {balances,indicative}=summary(rows)
 console.log('READ_STATS239',JSON.stringify({attempts:rows.length,failures:rows.filter(x=>x.failure).length,balances,indicative}))
 assert(rows.every(t=>!t.failure),'Incomplete read')
}
main().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1})
