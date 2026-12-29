'use strict'
const {chromium}=require('playwright')
const {adapter}=require('./adapter.cjs')
const run=require('./local.cjs')
const {pathToFileURL}=require('node:url')
const a=require('node:assert/strict')
const path=require('node:path')
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
async function check(){
 const app=(await import(pathToFileURL(process.argv[2]))).default
 const dir=process.argv[3]
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  for(const [chain,native,signed] of [[99801,false],[99901,false],[99901,true],[99901,false,true]]){
   const net=chain===99801?'testnet':'mainnet'
   await run(chain,dir,async({client,plan,execute,config,m,buildFrame})=>{
    const journal=new Map(),activity=[]
    const store={getItem:k=>journal.get(k),setItem:(k,v)=>journal.set(k,v)}
    const info=async s=>{
     const f=buildFrame('0x'+'00'.repeat(32),s)
     const q=buy=>m.indicative(f,buy,0,s.at)
     return {oracle:f.oracle,buy:(await q(true)).capacity,sell:(await q(false)).capacity,residual:s.x,hedge:'Local fixture only'}
    }
    const api=adapter({config,client,plan,info,label:signed?'LOCAL EVM · SIGNED FIXTURES':native?'LOCAL EVM · PRECOMPILE FIXTURES':'LOCAL EVM TEST',store,estimate:async(t,p)=>{
      if(p.kind==='swap')return 'executor · local test'
      return String(await m.runner.provider.estimateGas(t.tx))+' units'
    },session:async()=>client.key,history:async()=>activity.join(' / '),exclusive:async(k,f)=>f(),
     authorize:async(t,p,approval)=>{
      a.ok(!approval)
      return async()=>{
       const r=await execute(p,t)
       activity.push(r.kind+' #'+r.revision)
       return r.hash
      }
     }})
    for(const width of [1440,768,390]){
     const page=await browser.newPage({viewport:{width,height:width===390?844:960},serviceWorkers:'block'})
     page.setDefaultTimeout(6500)
     const errors=[]
     page.on('pageerror',e=>errors.push(e.name))
     await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url())
      if(url.origin!==origin||req.method()!=='GET')return route.abort()
      if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/intent/'))return route.fulfill({status:503,json:{error:'UNAVAILABLE'}})
      const r=await app.fetch(new Request(origin+url.pathname),{PROMMX_SCOPE:'PUBLIC_PROOFS_ONLY'},{waitUntil(){}})
      return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())})
     })
     await page.exposeFunction('fixtureView',()=>api.state())
     await page.exposeFunction('fixtureReview',async(k,x,y)=>{
      try{return await api.review(k,x,y)}
      catch(e){console.log('REVIEW_FAILURE',k,e.shortMessage||e.name);throw e}
     })
     await page.exposeFunction('fixtureDone',async id=>api.confirm(id,()=>true))
     await page.goto(origin+'/#'+net+'/overview')
     await page.waitForFunction(n=>document.querySelector('#netSelect').value===n&&document.querySelector('#homeTab').getAttribute('aria-pressed')==='true',net)
     await page.evaluate(([chain,label])=>{window.detach=DynamicPanel.mount({chain,label,state:fixtureView,review:fixtureReview,confirm:id=>fixtureDone(id)})},[chain,api.label])
     const panel=page.locator('#dynamic2312a')
     for(const op of ['sell','buy','join','exit']){
      if(op==='join')await page.locator('#readTab').click()
      console.log('REVIEW_START',chain,width,op)
      const before=activity.length
      await panel.locator('[data-kind="'+op+'"]').click()
      await panel.locator('[data-amount]').fill(op==='join'?'0.002':'0.001')
      if(op==='join')await panel.locator('[data-cash]').fill('0.2')
      await panel.locator('[data-review]').click()
      await page.waitForFunction(()=>!document.querySelector('#dynamic2312a [data-accept]')?.disabled && document.querySelector('#dynamic2312a [data-terms]')?.textContent)
      await panel.screenshot({path:path.join(dir,(signed?'signed-':native?'fixture-':'')+chain+'-'+width+'-'+op+'.png'),animations:'disabled'})
      await panel.locator('[data-accept]').click()
      await page.waitForFunction(()=>document.querySelector('#dynamic2312a [data-state]')?.textContent.startsWith('Submitted'))
      await page.waitForFunction(()=>!document.querySelector('#dynamic2312a [data-kind="buy"]').disabled)
      a.ok((await panel.locator('[data-terms]').textContent()).length>0)
      a.ok(await panel.locator('[data-accept]').isDisabled())
      a.equal(activity.length,before+1)
      // Only the local test process can release the fixture after its own mined receipt.
      a.equal(journal.size,1)
      journal.clear()
      a.deepEqual(errors,[])
      console.log(signed?'LOCAL_BROWSER_SIGNED':native?'LOCAL_BROWSER_FIXTURE':'LOCAL_BROWSER',chain,width,op,activity.length)
     }
     await page.evaluate(()=>window.detach())
     await page.close()
    }
   },native,signed)
  }
 }finally{await browser.close()}
}
check().catch(e=>{console.error(e.message.slice(0,400),e.stack.split('\n').filter(s=>s.includes('dynamic2312a/')).slice(-4));process.exitCode=1})
