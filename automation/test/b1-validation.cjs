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
 // Chromium enables file chooser interception asynchronously when the
 // first listener attaches. Install before navigation, not on the same
 // turn as Enter. Require one native event from the focused manifest.
 const choosers=[]
 page.on('filechooser',chooser=>choosers.push(chooser))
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

 const env=process.env.CANDIDATE?'candidate':'after'
 if(process.env.CANDIDATE){
  const {default:worker}=await import(process.env.CANDIDATE)
  await page.route(origin+'/**',async r=>{
   const url=r.request().url()
   if(new URL(url).pathname.startsWith('/api/'))return r.continue()
   const res=await worker.fetch(new Request(url))
   await r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
  })
 }
 const path=origin+'/?v5='+p.chain
 const route='#'+network+'/overview'
 const goto=async (query='')=>{
  await page.goto(path+query+route,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#deskWorkspace[data-atomic] #deskAmount')
 }
 const language=async expected=>{
  await page.waitForFunction(code=>document.documentElement.lang===code&&(document.getElementById('homeTab').textContent===(code==='en'?'Overview':'Visão geral')),expected==='pt'?'pt-BR':'en')
 }
 const style=async state=>{
  const d=await page.evaluate(()=>{
   const input=document.querySelector('#deskAmount'),card=input.closest('.amountBox')
   const s=getComputedStyle(input),label=getComputedStyle(card.querySelector(':scope > :is(#baseSide,#quoteSide)'))
   return {active:document.activeElement===input,value:input.value,width:input.offsetWidth,label:label.fontWeight,
    line:s.textDecorationLine,outline:s.outlineStyle,border:s.borderWidth,shadow:s.boxShadow,fill:s.backgroundColor,
    image:s.backgroundImage,caret:s.caretColor,outer:getComputedStyle(card).borderWidth,
    glyphs:['::before','::after'].map(p=>getComputedStyle(input,p).content)}
  })
  assert(d.width>0&&d.outer==='1px',JSON.stringify({state,d}))
  assert.deepEqual([d.line,d.outline,d.border,d.shadow,d.fill,d.image,...d.glyphs],['none','none','0px','none','rgba(0, 0, 0, 0)','none','none','none'],state)
  assert(!/transparent|, 0\)$/.test(d.caret))
  if(state!=='empty'&&state!=='reversed')assert(d.active,JSON.stringify({state,d}))
  if(state==='keyboard')assert.equal(d.label,'700')
  return d
 }
 try{
  await goto(pt?'&lang=pt':'')
  await language(pt?'pt':'en')
  assert.equal(await page.evaluate(()=>localStorage.getItem('prommx-language')),null)
  if(!test)await capture(env+'-default-'+(pt?'pt':'en'),'#deskNav')
  await page.waitForFunction(()=>document.getElementById('deskCosts').textContent.includes('0.1%'))
  const read=async selector=>(await page.innerText(selector)).trim()
  const count=async()=>page.evaluate(()=>['baseBox','quoteBox','deskSwapPreview','deskStrategyPlot'].map(k=>document.getElementById(k).getBoundingClientRect().height))
  for(const connected of [false,true]){
   if(connected){
    await page.click('#swapConnect')
    await page.waitForFunction(()=>/^\d/.test(document.getElementById('swapWalletWHYPE').textContent))
   }
   for(const width of [1440,820,390])for(const theme of ['Dark','Light','System']){
    await page.setViewportSize({width,height:width===390?844:1050})
    await page.emulateMedia({colorScheme:width===820?'dark':'light'})
    await page.evaluate(t=>document.querySelector('input[name=theme][value='+t+']').click(),theme)
    await page.waitForFunction(light=>document.body.classList.contains('light')===light,theme==='Light'||theme==='System'&&width!==820)
    await page.fill('#deskAmount','')
    await style('empty')
    await page.focus('#deskAmount')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await style('keyboard')
    const init=await count()
    await page.keyboard.type('0')
    await style('typing')
    await page.keyboard.type(pt?',001':'.001')
    await page.waitForTimeout(125)
    const filled=await style('filled')
    assert.equal(filled.value,pt?'0,001':'0.001')
    const heights=await count()
    assert.deepEqual(heights.slice(0,2),init.slice(0,2))
    assert.equal(heights[3],init[3])
    assert.equal(await page.locator('#baseBox #deskAmount').count(),1)
    assert.equal(await read('#baseSide'),pt?'Você paga':'You pay')
    if(connected){
     assert.equal(await page.locator('#baseBox .swapParts button').count(),3)
     assert.equal(await page.locator('#quoteBox #swapWalletUSDC').count(),1)
    }
    if(connected&&!test&&(theme==='Dark'&&width===1440||theme==='System'&&width===820||theme==='Light'&&width===390||theme==='Dark'&&width===390||theme==='Light'&&width===1440)){
     await capture(env+'-'+width+'-'+theme+'-'+(pt?'pt':'en'),'#deskSwapPreview')
    }
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Backspace')
    assert.equal(await page.inputValue('#deskAmount'),'')
    await page.keyboard.insertText('invalid')
    const invalid=await style('invalid')
    assert.equal(invalid.value,'invalid')
    await page.fill('#deskAmount','')
    await page.click('#deskDownArrow')
    await page.waitForSelector('#quoteBox #deskAmount')
    await page.focus('#deskAmount')
    await page.keyboard.insertText(pt?'0,07':'0.07')
    await style('reversed')
    assert.equal(await read('#quoteSide'),pt?'Você paga':'You pay')
    if(connected)assert.equal(await page.locator('#quoteBox .swapParts button').count(),3)
    await page.click('#deskDownArrow')
    await page.waitForSelector('#baseBox #deskAmount')
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    console.log('check',JSON.stringify({network,pt,connected,width,theme,heights,shadow:filled.shadow,outline:filled.outline,border:filled.border,outer:filled.outer,label:filled.label,caret:filled.caret}))
   }
  }
  await page.setViewportSize({width:1440,height:1000})
  await page.click('#protocolSettings')
  assert.equal(await read('#settingsTitle'),pt?'Configurações do protocolo':'Protocol Settings')
  assert.equal(await read('#languageTitle'),pt?'Idioma':'Language')
  assert.equal(await page.getAttribute('[data-language='+(pt?'pt':'en')+']','aria-pressed'),'true')
  assert.equal(await read('#manifestCaption'),pt?'Escolher arquivo · Nenhum arquivo selecionado':'Choose file · No file selected')
  const manifest=page.locator('#forgeManifest')
  assert.equal(await manifest.getAttribute('accept'),'.json')
  assert.equal(await manifest.evaluate(input=>getComputedStyle(input).opacity),'0')
  await manifest.focus()
  assert.equal(await page.evaluate(()=>document.activeElement.id),'forgeManifest')
  assert.equal(choosers.length,0)
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.keyboard.press('Enter')])
  assert.deepEqual(choosers,[chooser])
  assert.equal(await chooser.element().evaluate(input=>input.id),'forgeManifest')
  assert.equal(chooser.isMultiple(),false)
  assert.equal(await manifest.evaluate(input=>input.files.length),0)
  await page.focus('#closeSettings')
  if(!test)await capture(env+'-settings-'+(pt?'pt':'en'),'#settingsDialog')
  await labels('settings')
  await page.click('#closeSettings')
  const tabs=[['homeTab','Overview','Visão geral'],['balanceTab','Unified Balance','Saldo unificado'],['readTab','Liquidity','Liquidez'],['tradeTab','Trading','Negociação'],['riskTab','Risk','Risco'],['eventsTab','Activity','Atividade']]
  for(const [id,en,br] of tabs){
   await page.click('#'+id)
   assert.equal(await read('#'+id),pt?br:en)
   if(id==='readTab'){
    await page.waitForSelector('#hmTitle')
    assert.equal(await read('#hmTitle'),pt?'Gestão de margem de hedge':'Hedge Margin Management')
    await page.click('#hmAccount')
    await page.waitForSelector('#hmDialog')
    assert.equal(await read('#hmName'),pt?'Ver conta de hedge':'View Hedge Account')
    await labels('margin')
    await page.keyboard.press('Escape')
   }
   await labels(id)
  }
  assert(!await page.isVisible('#deskSwapPreview'))
  await page.evaluate(()=>{
   // Render the actual dialog without invoking a provider, building an order or authorizing anything.
   void TxReview.ask({title:'Review transaction',rows:{Action:'Approval',Network:'Elysium',Spender:'0x1234',Simulation:'Passed · eth_call'},data:{raw:'Approval'},expires:Date.now()+180000,visual:true})
  })
  assert.equal(await read('#txHeading'),pt?'Revisar transação':'Review transaction')
  assert.equal(await read('#txConfirm'),pt?'Confirmar na carteira':'Confirm in wallet')
  assert.equal(await read('#txBadge'),pt?'Aprovação':'Approval')
  assert.equal(await page.textContent('#txReview pre'),JSON.stringify({raw:'Approval'},null,2))
  assert((await read('#txClock')).startsWith(pt?'Revisão':'Review'))
  await page.evaluate(()=>TxReview.failure(Object.assign(Error('4001'),{code:4001})))
  assert.equal(await read('#txReview [role=status]'),(pt?'Recusada pelo usuário':'User rejected')+' · 4001')
  await page.click('#txCancel')
  await page.evaluate(()=>{TxReview.start();TxReview.finish('Submitted · 0xabc · awaiting receipt')})
  assert.equal(await read('#txReview [role=status]'),pt?'Enviada · 0xabc · aguardando recibo':'Submitted · 0xabc · awaiting receipt')
  await page.click('#txCancel')
  assert.deepEqual(await page.evaluate(()=>window.transports),[])
  const stored=()=>page.evaluate(()=>localStorage.getItem('prommx-language'))
  const choose=async code=>{
   await page.click('#protocolSettings')
   await Promise.all([page.waitForEvent('domcontentloaded'),page.click('[data-language='+code+']')])
   await language(code)
   assert.equal(await stored(),code)
   assert.equal(new URL(page.url()).searchParams.get('lang'),null)
  }
  assert.equal(await stored(),null)
  const first=pt?'en':'pt',other=pt?'pt':'en'
  await choose(first)
  assert.equal(new URL(page.url()).hash,'#'+network+'/activity')
  await page.reload({waitUntil:'domcontentloaded'})
  await language(first)
  await goto('&lang='+other)
  await language(other)
  assert.equal(await stored(),first)
  await goto('')
  await language(first)
  await choose(other)
  await goto('')
  await language(other)
  await page.selectOption('#netSelect',test?'mainnet':'testnet')
  await page.waitForFunction(net=>location.hash==='#'+net+'/overview',test?'mainnet':'testnet')
  await language(other)
  assert.equal(await stored(),other)
  assert.deepEqual(errors,[])
  assert.deepEqual(proofs,[])
  console.log('locale',JSON.stringify({network,pt,first,other,explicit:true,temporary:true,networkSwitch:true,defaultLocale:await page.evaluate(()=>navigator.language),proofs,errors}))
 }catch(e){
  console.log('diagnostic',JSON.stringify(await page.evaluate(()=>({lang:document.documentElement.lang,path:location.hash,modal:document.querySelector('dialog[open]')?.id,input:document.activeElement.id,amount:document.getElementById('deskAmount').value,pay:document.getElementById('baseSide').textContent,status:document.getElementById('liveQuoteStatus').textContent,hm:document.getElementById('hmName').textContent}))))
  throw e
 }finally{await page.close()}
}
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME})
 try{for(const net of ['mainnet','testnet']){
  try{await inspect(b,net,process.env.LANG_UI==='pt')}
  catch(e){console.error(e);process.exitCode=1}
 }}finally{await b.close()}
})()
