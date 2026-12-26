'use strict'
const {buildSync}=require('../../vault/node_modules/esbuild')
const {createHash}=require('node:crypto')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const digest=buf=>createHash('sha256').update(buf).digest('hex')
function build(entry,format,platform='browser'){
 return buildSync({entryPoints:[__dirname+'/'+entry+'.mjs'],format,bundle:true,write:false,platform,loader:{'.txt':'text'},
   minify:true,target:'es2022',legalComments:'inline'}).outputFiles[0].text
}
const app=build('client','iife')
fs.writeFileSync(__dirname+'/client.txt',app)
const worker=build('gate','esm')
const data=Buffer.from(worker).toString('base64')
console.log('PUBLIC_MODULE','gate',digest(worker),data.length)
for(let i=0;i<data.length;i+=3400)console.log('MODULE239','gate',i,data.slice(i,i+3400))
const url='https://prommx-239-deploy-mainnet.julenosinger.workers.dev'
async function test(){
 const {default:service}=await import('data:text/javascript;base64,'+data)
 const request=path=>service.fetch(new Request(url+path))
 assert.equal((await request('/?value=1')).status,403)
 assert.equal((await request('/rpc')).status,404)
 assert.equal((await service.fetch(new Request(url,{method:'POST'}))).status,403)
 const html=await (await request('/')).text()
 const js=await (await request('/deploy.js')).text()
 assert.equal(js,app)
 console.log('PINS239',digest(html),digest(js))
 if(process.env.PROBE_MAINNET==='1'){
   const live=await request('/check')
   console.log('RPC_DIAGNOSTIC239',live.status,(await live.text()).slice(0,380))
 }
 const p=require('./plan-99901.json'),a=require('./creation-99901.json')
 const {chromium}=require('playwright')
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
 try{
  const page=await browser.newPage()
  page.setDefaultTimeout(12000)
  let attempts=0,account=p.from
  const check={state:'READY',estimate:3270316,hash:p.creationHash,height:32093536}
  // No real wallet or RPC. Inspect the request and reject it in the mock.
  await page.exposeFunction('rpc239',async({method,params})=>{
   if(method==='eth_chainId')return '0x1863d'
   if(method==='eth_accounts'||method==='eth_requestAccounts')return [account]
   if(method==='eth_getCode')return '0x'
   if(method==='eth_getBalance')return '0x100000000000000'
   if(method==='eth_getTransactionCount')return '0x14'
   assert.equal(method,'eth_sendTransaction')
   assert.deepEqual(params,[{type:'0x2',chainId:'0x1863d',from:p.from,nonce:'0x14',value:'0x0',gas:'0x3962de',
    maxFeePerGas:'0x3b9aca00',maxPriorityFeePerGas:'0x0',data:a.creation}])
   attempts++
   return 'reject'
  })
  await page.addInitScript(()=>{window.ethereum={isRabby:true,request:async arg=>{
   const v=await window.rpc239(arg)
   if(v==='reject')throw Object.assign(Error('reject'),{code:4001})
   return v
  }}})
  await page.route('**/*',r=>{
   const u=r.request().url()
   if(u===url+'/check')return r.fulfill({json:{...check,at:Date.now()}})
   if(u===url+'/')return r.fulfill({body:html,contentType:'text/html'})
   if(u===url+'/deploy.js')return r.fulfill({body:app,contentType:'application/javascript'})
   return r.abort()
  })
  await page.goto(url)
  await page.click('#connect')
  await page.waitForFunction(()=>!document.querySelector('#send').disabled)
  assert.equal(attempts,0)
  account=p.pool
  await page.click('#send')
  await page.waitForSelector('#status.error')
  assert.equal(attempts,0)
  account=p.from
  await page.click('#connect')
  await page.waitForFunction(()=>!document.querySelector('#send').disabled)
  await page.click('#send')
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('recusado'))
  assert.equal(attempts,1)
  assert(await page.isDisabled('#send'))
  for(const width of [360,390,824,1280]){
   await page.setViewportSize({width,height:840})
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  console.log('HANDOFF239 OK emitted once, no destination, strict envelope, rejected by mock, no network send')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.slice(0,420),e.stack.split('\n').filter(l=>l.includes('build-gate.cjs')).slice(-2));process.exitCode=1})
