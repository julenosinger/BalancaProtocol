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
const app=build('receipt-client','iife')
fs.writeFileSync(__dirname+'/client.txt',app)
const worker=build('receipt-gate','esm')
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
 const amount=(3243400n*501200000n).toString().padStart(18,'0').replace(/0+$/,'')
 assert(html.includes('0,'+amount+' HYPE'))
 const signed=(4905467n*716100000n).toString().padStart(18,'0').replace(/0+$/,'')
 assert(html.includes('0,'+signed+' HYPE'))
 console.log('PINS239',digest(html),digest(js))
 assert.equal((await request('/check')).status,404)
 assert(!js.includes('eth_sendTransaction')&&!js.includes('eth_requestAccounts')&&!js.includes('eth_sign'))
 assert(html.includes('0x1261fa46326b1e589a8f63c2a988e38ca8662b5af3b8dff69776d2397e7cc397')&&!html.includes('id="send"'))
 const {chromium}=require('playwright')
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
 try{
  const page=await browser.newPage()
  await page.route(url+'/**',route=>route.fulfill(route.request().url().endsWith('.js')?{body:app,contentType:'text/javascript'}:
   {body:html,contentType:'text/html'}))
  await page.goto(url+'/')
  await page.waitForFunction(()=>!document.querySelector('#verify').disabled,null,{timeout:38000})
  console.log('REAL_RECEIPT239',await page.textContent('#status'))
  assert.notEqual(await page.getAttribute('#status','class'),'error')
  for(const width of [360,390,824,1280]){
   await page.setViewportSize({width,height:840})
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  console.log('CLOSED239 No wallet connection or transaction method')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1})
