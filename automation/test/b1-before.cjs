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
 const labels=async area=>{
  await page.waitForTimeout(400)
  const strings=await page.evaluate(()=>{
   const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),rows=new Set()
   while(w.nextNode()){
    const n=w.currentNode,p=n.parentElement,t=n.data.trim()
    if(!p||p.closest('script,style,pre,code,textarea,#address,[hidden]')||!p.getClientRects().length||!/[A-Za-z]/.test(t))continue
    rows.add(t.replaceAll(/0x[0-9a-f]{8,}/ig,'0x…').replaceAll(/\d[\d,.:]*/g,'#').slice(0,320))
   }
   return [...rows]
  })
  console.log('WORDS',network,pt,area,JSON.stringify(strings))
 }
 try{
  const url=origin+'/?v5='+p.chain+(pt?'&lang=pt':'')+'#'+network+'/overview'
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#deskWorkspace[data-atomic] #deskAmount')
  if(!test){
   await page.click('#swapConnect')
   await page.waitForFunction(()=>/^\d/.test(document.getElementById('swapWalletWHYPE').textContent))
  }
  await page.waitForFunction(()=>document.getElementById('deskCosts').textContent.includes('0.1%'))
  for(const [width,theme] of [[1440,'Dark'],[820,'System'],[390,'Light']]){
   await page.setViewportSize({width,height:width===390?844:1050})
   await page.evaluate(t=>document.querySelector('input[name=theme][value='+t+']').click(),theme)
   await page.fill('#deskAmount','')
   await page.keyboard.type(pt?'0,001':'0.001')
   await page.waitForTimeout(450)
   console.log('baseline',JSON.stringify(await page.evaluate(([network,pt,theme,width])=>{
    const $=id=>document.getElementById(id),s=getComputedStyle($('deskAmount'))
    return {network,pt,theme,width,lang:document.documentElement.lang,browser:navigator.language,shadow:s.boxShadow,inputFocus:document.activeElement.id,
     heights:['baseBox','quoteBox','deskSwapPreview','deskStrategyPlot'].map(k=>$(k).getBoundingClientRect().height)}
   },[network,pt,theme,width])))
   if(!test)await capture('before-'+width+'-'+theme+'-'+(pt?'pt':'en'),'#deskSwapPreview')
  }
  await page.setViewportSize({width:1440,height:1024})
  await page.click('#protocolSettings');await labels('settings');await page.click('#closeSettings')
  for(const id of ['homeTab','balanceTab','readTab','tradeTab','riskTab','eventsTab']){
   await page.click('#'+id)
   await labels(id)
  }
  assert.deepEqual(proofs,[])
  assert.deepEqual(await page.evaluate(()=>window.transports),[])
  assert.deepEqual(errors,[])
 } finally{await page.close()}
}
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME})
 try{for(const net of ['mainnet','testnet'])await inspect(b,net,process.env.LANG_UI==='pt')}
 finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
