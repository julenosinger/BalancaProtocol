'use strict'
// Deterministic browser replay. Block every external request including wallet writes.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url')
const plan=require('../v5/manifest23.json')
const {execFileSync}=require('node:child_process')
const out=path.resolve(process.argv[2]),origin='https://balanca.invalid'
const before=process.argv.includes('--before')
const tape=process.env.UX_TAPE?JSON.parse(fs.readFileSync(process.env.UX_TAPE)):require('../evidence/live18.json').testnet
const appFile=path.join(out,'app.mjs')
fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(appFile,execFileSync(process.execPath,['worker/build.cjs'],{maxBuffer:6e6}))
const signers=['reporter','verifier','witness','reconciler']
async function run(){
 const app=(await import(pathToFileURL(appFile))).default
 const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-gpu','--disable-partial-raster','--disable-threaded-animation','--disable-threaded-scrolling','--run-all-compositor-stages-before-draw','--num-raster-threads=1']})
 const results=[]
 try{
  for(const width of [390,768,1440,1920]){
   const page=await browser.newPage({viewport:{width,height:width===390?844:width===768?1024:width===1440?900:1080},
    colorScheme:'dark',reducedMotion:'reduce',timezoneId:'UTC',locale:'en-US'})
   const errors=[],calls=[]
   page.on('pageerror',e=>errors.push(e.stack.slice(0,300)))
   page.setDefaultTimeout(7500)
   await page.clock.setFixedTime(new Date(tape.tape.completed))
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin||route.request().method()!=='GET')return route.abort()
    if(url.pathname==='/api/live'){
     return route.fulfill({json:url.searchParams.get('network')==='testnet'?tape:require('../evidence/live18.json').mainnet})
    }
    if(url.pathname==='/api/v5/pilot')return route.fulfill({json:{scope:'DIAGNOSTIC_ONLY',chain:99801,
     observations:signers.map(role=>({role,identity:'UNVERIFIED',chain:99801,writes:0,maySign:false}))}})
    if(url.pathname==='/api/market'){
     calls.push(url.searchParams.get('size'))
     return route.fulfill({json:{key:'testnet',chain:99801,buy:false,size:calls.at(-1),maySign:false,writes:0,
      state:{amm:tape.observed.live.state.amm,block:{number:'0x1',timestamp:Math.floor(tape.tape.completed/1000)},quote:{
       data:require('../../vault/operations.cjs').abi.encodeFunctionData('quote',[false,calls.at(-1)]),
       error:{kind:'REVERT',reason:'stale',message:'Fixture · expired prices.'}},market:{time:0},referenceTime:0}}})
    }
    if(url.pathname.startsWith('/api/'))return route.fulfill({status:503,json:{error:'offline'}})
    const r=await app.fetch(new Request(url))
    return route.fulfill({body:await r.text(),headers:Object.fromEntries(r.headers),status:r.status})
   })
   const shots=async(label,selector)=>{
    for(const mode of ['System','Dark','Light']){
     await page.emulateMedia({colorScheme:mode==='System'?'light':'dark'})
     if(label==='deploy')await page.selectOption('#theme',mode)
     else await page.evaluate(m=>document.querySelector('input[name=theme][value='+m+']').click(),mode)
     assert.equal(await page.evaluate(()=>document.body.classList.contains('light')),mode!=='Dark')
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),[label,mode,width].join(' '))
     await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})
     // Require two consecutive, identical paints before comparing the two builds.
     const panel=page.locator(selector)
     let previous=null,stable=false
     for(let frame=0;frame<6;frame++){
      const picture=await panel.screenshot({animations:'disabled',caret:'hide'})
      if(previous&&picture.equals(previous)){stable=true;break}
      previous=picture
     }
     assert(stable,'Unstable panel '+[label,width,mode].join('-'))
     fs.writeFileSync(path.join(out,[label,width,mode].join('-')+'.png'),previous)
     results.push({width,label,mode})
    }
   }
   try{
    await page.goto(origin+'/#testnet/liquidity')
    await page.waitForFunction(()=>lpStatus.textContent.startsWith('Open')||lpStatus.textContent.startsWith('Paused'))
    await page.click('#lpAdd')
    await page.fill('#lpAmount','0.001')
    if(!before){
     assert.match(await page.innerText('#lpEquivalent'),/USDC/)
     assert.match(await page.innerText('#lpRate'),/Hyperliquid Info/)
     assert.match(await page.innerText('#lpFuture'),/Deviation from target/)
     assert(await page.isDisabled('#lpSubmit'))
    }
    await shots('liquidity','#lpForm')
    if(!before){
     await page.selectOption('#lpToken','quote');await page.fill('#lpAmount','1')
     assert.match(await page.innerText('#lpEquivalent'),/WHYPE/)
     await page.selectOption('#lpMethod','dual');assert.match(await page.innerText('#lpMethodNote'),/independent/)
     await page.selectOption('#lpMethod','target');await page.click('#lpTarget')
     assert.equal(await page.inputValue('#lpToken'),'base')
     assert(Number(await page.inputValue('#lpAmount'))>0)
    }
    await page.click('#lpRemove');await page.fill('#lpAmount','0.0005')
    if(!before)assert.match(await page.innerText('#lpEquivalent'),/USDC/)
    await shots('withdraw','#lpForm')
    await page.click('#riskTab')
    if(!before){
     assert(!await page.isVisible('#deskStrategy')&&!await page.isVisible('#swapPreview'))
     await page.selectOption('#hedgeScenario','100')
     await page.fill('#spotDelta','0.005')
     await page.fill('#marginDelta','10')
     for(const move of [-20,-10,-5,5,10,20]){
      await page.selectOption('#priceShock',String(move))
      assert.match(await page.innerText('#scenarioOutput'),/0 USD/)
     }
     await page.selectOption('#hedgeScenario','50');await page.selectOption('#priceShock','-10')
    }
    await shots('risk',before?'#deskStrategy':'#riskBoard')
    await page.click('#homeTab')
    await page.fill('#deskAmount','0.0004');await page.fill('#deskAmount','0.0005')
    if(!before){
     await page.waitForFunction(()=>document.querySelector('#v4Message')?.textContent.includes('V4 · block'))
     assert.deepEqual(calls,['500000000000000'])
    }
    await shots('swap','#deskSwapPreview')
    if(!before){
     await page.selectOption('#netSelect','mainnet')
     await page.click('#readTab');await page.click('#lpAdd');await page.fill('#lpAmount','1')
     assert.equal(await page.innerText('#lpWHYPE'),'—')
     assert(await page.isHidden('#lpProjected')&&await page.isHidden('#v4Result'))
     const main=require('../evidence/live18.json').mainnet.tape
     if(Math.abs(main.started-tape.tape.completed)<2000){
      // Same source, different market index. Assert the actual Mainnet price after switching.
      const mark=require('../../vault/node_modules/ethers').formatUnits(main.context.mark,18)
      await page.waitForFunction(p=>document.getElementById('lpRate').innerText.includes(p+' USDC'),mark)
     }else assert(!/Hyperliquid Info/.test(await page.innerText('#lpRate')))
     await page.click('#riskTab');assert.match(await page.innerText('#riskAsOf'),/99901/)
    }
    await page.addInitScript(owner=>{
     const handlers={}
     window.report=[],window.account=owner,window.network='0x185d9'
     const wallet={on(k,fn){handlers[k]=fn},removeListener(k,fn){if(handlers[k]===fn)delete handlers[k]},
      request:async({method})=>{
       report.push([method,navigator.userActivation.isActive])
       if(method==='eth_accounts'||method==='eth_requestAccounts')return [window.account]
       if(method==='eth_chainId')return window.network
       if(method==='eth_getBalance')return '0x1bc16d674ec800'
       throw Error('Signing forbidden')
      }}
     window.change=event=>handlers[event]?.()
     window.addEventListener('eip6963:requestProvider',()=>{
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{info:{name:'Rabby'},provider:wallet}}))
     })
    },plan.roles.treasury)
    await page.goto(origin+'/v5/testnet')
    await page.waitForFunction(()=>document.getElementById('scope').textContent.includes('0x527f651ab9b72e21f45ed5f63289d0ab0e85d60a15fa74aa11bcad9ebad32ad9'))
    if(!before){
     await page.waitForFunction(()=>gasBalance.textContent.includes('0.0078125'))
     assert.equal(await page.innerText('#connectedAccount'),plan.roles.treasury)
     assert(!(await page.evaluate(()=>report)).some(([m])=>m==='eth_requestAccounts'))
    }
    await shots('deploy','main')
    if(!before){
     await page.evaluate(()=>{network='0x1';change('chainChanged')})
     await page.waitForFunction(()=>review.disabled&&connection.textContent.includes('Wrong network'))
     await page.evaluate(()=>{network='0x185d9';account='0x'+'11'.repeat(20);change('accountsChanged')})
     await page.waitForFunction(()=>review.disabled&&connection.textContent.includes('TESTNET TREASURY'))
     await page.evaluate(a=>{account=a},plan.roles.treasury)
     await page.click('#connect')
     await page.waitForFunction(()=>!review.disabled)
     const methods=await page.evaluate(()=>report)
     assert(methods.some(([m,click])=>m==='eth_requestAccounts'&&click))
     assert(methods.every(([m])=>/^eth_(accounts|requestAccounts|chainId|getBalance)$/.test(m)))
     assert(await page.isDisabled('#confirm'))
    }
    assert.deepEqual(errors,[])
    console.log('PASS',width,results.length)
   }catch(e){
    console.log(errors,await page.evaluate(()=>[location.href,document.querySelector('#lpStatus')?.innerText,document.querySelector('#status')?.innerText,document.querySelector('#gasBalance')?.textContent,document.querySelector('#v4Message')?.textContent]))
    throw e
   }finally{await page.close()}
  }
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify(results))
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message.slice(0,300),e.stack.split('\n').slice(-3).join('\n').slice(-500));process.exitCode=1})
