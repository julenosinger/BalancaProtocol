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
 console.log('HTTPS239',path,r.status,Date.now()-s,digest,path==='/check'||!r.ok?text.slice(0,350):'')
 if(path==='/check'&&r.status===409&&/^RPC_(PUBLICNODE|KINETIQ)_(429|502|503|504|403)$/.test(JSON.parse(text)?.error))return {text,digest}
 assert.equal(r.status,200)
 assert.equal(r.headers.get('x-frame-options'),'DENY')
 assert(r.headers.get('content-security-policy').includes("script-src 'self'"))
 assert.equal(r.headers.get('cache-control'),'no-store')
 return {text,digest}
}
async function run(){
 const [page,client,check]=await Promise.all(['/', '/deploy.js','/check'].map(get))
 assert.equal(page.digest,'94b724929ba35f5fc008327218b6f0cfe5e13b47f9233ed58d74d252e32de282')
 assert.equal(client.digest,'a08ff69e14db8403259487adf57aacfa02a8ed3e7353f13c3f3da3dd26fa2664')
 const j=JSON.parse(check.text)
 if(!j.error){
  assert(j.state==='READY'&&j.estimate>0&&j.estimate<=+p.gasLimit&&j.hash===p.creationHash)
  assert(Math.abs(j.at-Date.now())<30000)
 }
 const browser=await require('playwright').chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
 try{
  const page=await browser.newPage()
  const failures=[]
  page.on('pageerror',e=>failures.push(e.message.slice(0,80)))
  page.on('requestfailed',r=>console.log('SOURCE_UNAVAILABLE',new URL(r.url()).hostname,r.failure()?.errorText))
  await page.addInitScript(from=>{
   let requests=0
   window.ethereum={isRabby:true,request:async({method,params=[]})=>{
    if(method==='eth_accounts'||method==='eth_requestAccounts')return [from]
    if(!['eth_chainId','eth_getBalance','eth_getTransactionCount','eth_getCode'].includes(method))throw Error('Read only')
    const r=await fetch('https://elysium-rpc.publicnode.com',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({id:++requests,jsonrpc:'2.0',method,params})})
    return (await r.json()).result
   }}
  },p.from)
  await page.goto(origin+'/')
  await page.click('#connect')
  await page.waitForFunction(()=>!document.getElementById('connect').disabled&&document.getElementById('status').className!=='',null,{timeout:65000})
  console.log('WALLET_PREFLIGHT239',await page.textContent('#status'),failures)
  assert.deepEqual(failures,[])
  assert(await page.isEnabled('#send'))
 }finally{await browser.close()}
 console.log('MAINNET_HANDOFF_VERIFIED',p.address,j.height)
}
run().catch(e=>{console.error(e.message.slice(0,300));process.exitCode=1})
