'use strict'
// Isolated public Preview. Inject only a rejecting wallet and use live sources.
// No extension, state overrides, signing credentials or broadcast path.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const E=require('../../vault/node_modules/ethers')
const {plans}=require('../v5/runtime234.cjs')
const {erc}=require('../../vault/operations.cjs')
const origin='https://prommx-237-preview.julenosinger.workers.dev'
const root='session-shots'
fs.mkdirSync(root,{recursive:true})
async function inspect(browser,network,pt){
 const p=plans()[network],test=network==='testnet',owner=p.roles.treasury
 const page=await browser.newPage({viewport:{width:1440,height:1024},locale:pt?'en-US':'pt-BR',colorScheme:'dark',reducedMotion:'reduce'})
 page.setDefaultTimeout(70000)
 const errors=[],proofs=[]
 page.on('pageerror',e=>errors.push(e.message.slice(0,200)))
 page.on('response',async r=>{
  if(r.url().endsWith('/api/v5/quote')){
   const data=await r.json().catch(()=>null)
   proofs.push({status:r.status(),signatures:data?.signatures?.length,block:data?.block?.number,error:data?.error})
  }
 })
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
 const capture=async(id,selector)=>{
  const data=(await page.locator(selector).screenshot({type:'jpeg',quality:86,animations:'disabled',caret:'initial'})).toString('base64')
  for(let i=0;i<data.length;i+=3500)console.log('FRAME',id,i,data.slice(i,i+3500))
 }

 // Fault injection drops packets, never generates balances or a quote.
 let lost=false,drops=0
 const base='#swapWalletWHYPE'
 try{
  await page.route('**/*',r=>{
   const q=r.request()
   if(lost&&q.method()==='POST'&&[new URL(p.rpc).hostname,'elysium-rpc.publicnode.com'].includes(new URL(q.url()).hostname)){
    drops++
    return r.abort('failed')
   }
   return r.continue()
  })
  await page.goto(origin+'/?v5='+p.chain+'&lang='+(pt?'pt':'en')+'#'+network+'/overview',{waitUntil:'domcontentloaded'})
  await page.click('#swapConnect')
  const loaded=()=>page.waitForFunction(()=>['WHYPE','USDC','HYPE'].every(x=>/^\d/.test(document.querySelector('#swapWallet'+x)?.innerText)&&!document.querySelector('#swapWallet'+x).innerText.includes('(')))
  await loaded()
  const before=await page.innerText(base)
  lost=true
  await page.waitForFunction(()=>/\((stale|antigo)\)/.test(document.querySelector('#swapWalletWHYPE').innerText))
  const stale=await page.innerText(base)
  assert(stale===before+(pt?' (antigo)':' (stale)'))
  await page.waitForFunction(()=>document.querySelector('#swapMax').disabled)
  assert(drops>0)
  await capture('stale-'+network,'#baseBox')
  lost=false
  await loaded()
  const after=await page.innerText(base)
  await capture('recovered-'+network,'#baseBox')
  assert.deepEqual(errors,[])
  assert.deepEqual(await page.evaluate(()=>window.transports),[])
  assert.deepEqual(proofs,[])
  console.log('recovered',JSON.stringify({network,before,stale,after,drops}))
 }finally{await page.close()}
}
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 try{await Promise.all([inspect(browser,'mainnet',false),inspect(browser,'testnet',true)])}
 finally{await browser.close()}
})()
