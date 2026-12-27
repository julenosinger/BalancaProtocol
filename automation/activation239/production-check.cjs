'use strict'
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const p=require('./plan-99901.json')
const origin='https://prommx-239-deploy-mainnet.julenosinger.workers.dev'
async function get(path){
 const s=Date.now()
 const r=await fetch(origin+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(35000)})
 const text=await r.text()
 const digest=createHash('sha256').update(text).digest('hex')
 console.log('HTTPS239',path,r.status,Date.now()-s,digest,'')
 assert.equal(r.status,200)
 assert.equal(r.headers.get('x-frame-options'),'DENY')
 assert(r.headers.get('content-security-policy').includes("script-src 'self'"))
 assert.equal(r.headers.get('cache-control'),'no-store')
 return {text,digest}
}
async function run(){
 const [page,client,off]=await Promise.all([get('/'),get('/deploy.js'),fetch(origin+'/check')])
 assert.equal(page.digest,'afe5f2acd4d02d87a62d5146791dd7c9c8f8a98d6d9d6987cbcb1e1dd24411b3')
 assert.equal(client.digest,'4e536f1934d357a05abfd77a33bbd344c7138ee2364098695168d7b3fc1ee6af')
 assert.equal(off.status,404)
 assert(!client.text.includes('eth_sendTransaction')&&!client.text.includes('eth_requestAccounts')&&!client.text.includes('eth_sign'))
 const browser=await require('playwright').chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
 try{
  const tab=await browser.newPage()
  const errors=[]
  tab.on('pageerror',e=>errors.push(e.message.slice(0,120)))
  await tab.addInitScript(()=>{window.ethereum={request(){throw Error('unexpected wallet prompt')}}})
  await tab.goto(origin+'/')
  await tab.waitForFunction(()=>!document.getElementById('verify').disabled,null,{timeout:40000})
  const status=await tab.textContent('#status')
  console.log('OBSERVED239',status)
  assert.notEqual(await tab.getAttribute('#status','class'),'error')
  assert.deepEqual(errors,[])
  assert.equal(await tab.locator('#send').count(),0)
  assert.equal(await tab.locator('a').first().textContent(),'0x1261fa46326b1e589a8f63c2a988e38ca8662b5af3b8dff69776d2397e7cc397')
  console.log('CLOSED_ORIGIN239',p.address)
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message.slice(0,200));process.exitCode=1})
