'use strict'
// Read-only live preview. No wallet injection, interception, or seeded storage.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict')
const root=(process.env.PROMMX_PREVIEW==='1'?'https://prommx-237-preview.julenosinger.workers.dev':'https://balanca-automation-preview.julenosinger.workers.dev'),dir=process.argv[2]
const {hashes}=require('../v5/testnet-history233.json')
// Mainnet was opened and funded by the Treasury after the V5 release.
async function liveLedger(network,ledger){
 const p=require('../v5/runtime234.cjs').plans()[network]
 const E=require('../../vault/node_modules/ethers')
 const abi=new E.Interface(require('../v5/compiler232.json').AtomicAMM.abi)
 const height=Number(/^#(\d+)/.exec(ledger.lpBlock)?.[1])
 assert(Number.isSafeInteger(height)&&height>0)
 const tag=E.toQuantity(height)
 const jobs=[['paused'],...p.tokens.map(token=>['ledger',token])]
 const [id,b,...values]=await require('./fee-proof.public.cjs').reader(p.rpc)([
  ['eth_chainId',[]],['eth_getBlockByNumber',[tag,false]],
  ...jobs.map(([fn,...args])=>['eth_call',[{to:p.amm,data:abi.encodeFunctionData(fn,args)},tag]])])
 assert.equal(+id,p.chain)
 assert.equal(+b.number,height)
 const [[paused],[base],[quote]]=jobs.map(([fn],i)=>abi.decodeFunctionResult(fn,values[i]))
 assert.equal(ledger.lpStatus,paused?'Paused':'Open')
 const {display}=require('../../vault/dashboard.cjs')
 assert.equal(ledger.lpWHYPE,display(base,18,6))
 assert.equal(ledger.lpUSDC,display(quote,6,6))
 return {height,hash:b.hash,paused,base:String(base),quote:String(quote)}
}
const run=async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 const result={origin:root,at:new Date().toISOString(),errors:[],views:[]}
 fs.mkdirSync(dir,{recursive:true})
 try{
  for(const [network,chain] of [['testnet',99801],['mainnet',99901]]){
   const record=require('../v5/releases234.cjs').record(chain)
   const live=await fetch(root+'/api/v5/release?network='+network,{redirect:'error'})
   assert.equal(live.status,200)
   const release=await live.json()
   assert.equal(release.planHash,record.planHash)
   assert.deepEqual(release.hashes,record.hashes)
   const page=await browser.newPage({ignoreHTTPSErrors:process.env.PROXY_TEST_TLS==='1',viewport:{width:1440,height:1080}})
   page.on('pageerror',e=>{result.errors.push(e.name);console.error(network,e.name,e.message.slice(0,150),e.stack?.slice(0,460))})
   page.setDefaultTimeout(90000)
   const view=()=>page.evaluate(()=>Object.fromEntries(['lpWHYPE','lpUSDC','lpStatus','lpBlock','deskPool','deskExposure','protocolSource','lpNetwork'].map(k=>[k,document.getElementById(k)?.textContent])))
   await page.goto(root+'/?v5='+chain+'#'+network+'/liquidity',{waitUntil:'domcontentloaded'})
   try{
    await page.waitForFunction(net=>document.querySelector('#lpStatus')?.textContent===(net==='testnet'?'Paused':'Open'),network)
    if(network==='mainnet')await page.waitForFunction(()=>document.querySelector('#lpNetwork')?.textContent.includes('Mainnet')&&document.body.innerText.includes('V5')&&!document.body.innerText.includes('Reading market…'))
    await page.waitForTimeout(2000)
    const ledger=await view()
    console.log(network,ledger)
    if(network==='testnet'){
     assert.equal(ledger.lpWHYPE,'0')
     assert.equal(ledger.lpUSDC,'0')
    }else{
     ledger.verified=await liveLedger(network,ledger)
     assert.equal(ledger.verified.paused,false)
     const version=await page.evaluate(()=>document.getElementById('lpRole').textContent)
     assert.equal(version,'Wallet not connected')
    }
    assert(ledger.lpNetwork.includes('V5'))
    result[network]=ledger
    for(const [tab,hash] of [['readTab','liquidity'],['homeTab','overview'],['balanceTab','balance'],['tradeTab','trading'],['riskTab','risk'],['eventsTab','activity']]){
     await page.click('#'+tab)
     await page.waitForFunction(k=>document.getElementById(k).getAttribute('aria-pressed')==='true',tab,{timeout:6000})
     if(tab==='eventsTab'){
      await page.waitForFunction(()=>document.querySelectorAll('#protocolHistory a').length>=8)
      const links=await page.locator('#protocolHistory a').evaluateAll(nodes=>nodes.map(e=>e.href))
      const explorer=chain===99801?'https://testnet.elysium.kinetiq.xyz':'https://elysium.kinetiq.xyz'
      assert(record.hashes.every(h=>links.includes(explorer+'/tx/'+h)))
      result[network].links=links
      result.links=links
     }
     await page.waitForTimeout(850)
     const width=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
     assert(width<=0,'page overflow '+tab+' '+width)
     if(chain===99901)assert(!await page.evaluate(h=>document.body.innerText.includes(h),hashes[0].slice(0,12)))
     await page.screenshot({path:dir+'/'+network+'-'+hash+'.png',fullPage:true})
     result.views.push({url:page.url(),tab,selection:hash})
     console.log(network,hash,'PASS')
    }
    for(const [width,height,theme] of [[390,844,'Light'],[768,1024,'System']]){
     await page.setViewportSize({width,height})
     await page.locator('input[name=theme][value='+theme+']').check({force:true})
     await page.click('#readTab')
     await page.waitForTimeout(900)
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
     await page.screenshot({path:dir+'/'+network+'-'+width+'.png'})
     result.views.push(network+' '+theme+' '+width)
    }
   }catch(e){
    console.log(page.url(),await view());await page.screenshot({path:dir+'/failure.png'});throw e
   }finally{await page.close()}
  }
  assert.deepEqual(result.errors,[])
 }finally{
  await browser.close()
  fs.writeFileSync(dir+'/tabs.json',JSON.stringify(result,null,2)+'\n')
 }
}
run().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1})
