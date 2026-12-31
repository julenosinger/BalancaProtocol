'use strict'
// Verify remote, finalized history through the actual local 2312A artifact.
// Real Checkpoint and release GETs only. The wallet bridge intentionally
// distorts projected gas. It verifies the original RPC amount first.
const fs=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright')
const p=require('../../v5/manifest23.json')
const archive=require('../../v5/testnet-history233.json')
const origin='https://prommx-2312a-preview.julenosinger.workers.dev'
const wallet=require('../fee-pacing.cjs').pace(fetch,p.rpc)
const root=new URL('file://'+require('node:path').resolve(process.argv[2])+'/')
const read=/^eth_(chainId|getTransactionByHash|getTransactionReceipt|getTransactionCount|getBalance|getBlockByNumber|getStorageAt|getCode|call|estimateGas|gasPrice)$/
async function run(){
 const worker=(await import(new URL('index.mjs',root))).default
 const reader=(await import(new URL('history-reader.mjs',root))).default
 const br=await chromium.launch({executablePath:'/usr/bin/google-chrome'})
 try{
  for(const name of ['Rabby','MetaMask']){
   const page=await br.newPage({viewport:{width:name==='Rabby'?390:1366,height:900}})
   page.setDefaultTimeout(110000)
   let blocked=0,id=0,anchors=0
   const failures=[],seen=new Set()
   const LEGACY_READ={fetch:async req=>{
    const u=new URL(req.url)
    assert.equal(req.method,'GET')
    assert.equal(u.origin,'https://prommx-237-preview.julenosinger.workers.dev')
    assert.equal(u.search,'?network=testnet')
    assert(['/api/v5/release','/api/activation'].includes(u.pathname))
    const result=await fetch(req,{redirect:'error',credentials:'omit'})
    if(u.pathname==='/api/activation'&&result.ok)anchors++
    return result
   }}
   const env={PUBLIC_READ:{fetch:req=>reader.fetch(req,{LEGACY_READ})}}
   page.on('pageerror',e=>failures.push(e.name))
   await page.route('**/*',async route=>{
    const request=route.request(),u=new URL(request.url())
    if(u.origin===origin&&request.method()==='GET'&&!u.pathname.startsWith('/intent')){
     const v=await worker.fetch(new Request(request.url()),env)
     if(v.status>=400)console.log('FEE_APP HTTP',v.status,u.pathname==='/api/activation'?'CHECKPOINT':'ASSET')
     return route.fulfill({status:v.status,headers:Object.fromEntries(v.headers),body:Buffer.from(await v.arrayBuffer())})
    }
    if(u.origin===new URL(p.rpc).origin&&request.method()==='POST'&&
       [].concat(request.postDataJSON()).every(q=>read.test(q.method)))return route.continue()
    blocked++;return route.abort()
   })
   await page.exposeFunction('readOnly',async({method,params=[]})=>{
    if(method==='eth_accounts'||method==='eth_requestAccounts')return [p.roles.treasury]
    if(!read.test(method)){blocked++;throw Error('Read-only')}
    const q={jsonrpc:'2.0',id:++id,method,params}
    const r=await wallet(p.rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(q),signal:AbortSignal.timeout(18000)})
    const row=await r.json()
    if(!r.ok||row.error||row.id!==q.id)throw Error('RPC unavailable')
    const result=row.result
    if(method==='eth_getTransactionReceipt'){
     const i=archive.hashes.indexOf(params[0])
     assert(i>=0);seen.add(params[0]);assert.equal(BigInt(result.effectiveGasPrice),BigInt(archive.history[i].bill.effectiveWei))
     return {...result,effectiveGasPrice:name==='Rabby'?'0x0':'1'}
    }
    return result
   })
   await page.addInitScript(name=>{
    const provider={on(){},removeListener(){},request:q=>window.readOnly(q)}
    if(name==='Rabby')window.addEventListener('eip6963:requestProvider',()=>window.dispatchEvent(
     new CustomEvent('eip6963:announceProvider',{detail:{info:{name},provider}})))
    else window.ethereum={...provider,isMetaMask:true}
   },name)
   await page.goto(origin+'/v5/testnet')
   await page.waitForFunction(()=>document.querySelector('#connection').innerText.includes('Treasury connected'))
   for(let attempt=0;attempt<2;attempt++){
    // Force a second independent cold check. A warm review reuses
    // already finalized history and would not re-fetch the checkpoint.
    if(attempt){
     await page.reload()
     await page.waitForFunction(()=>document.querySelector('#connection').innerText.includes('Treasury connected'))
    }
    await page.click('#review')
    await page.waitForFunction(()=>!document.querySelector('#review').disabled)
    const status=await page.innerText('#status')

    if(!/All eight transactions finalized/.test(status))throw Error('REVIEW_INCOMPLETE')
    assert(await page.isDisabled('#confirm'))
    const diag=await page.textContent('#feeRead')
    for(const [i,a] of p.actions.entries())assert(diag.includes('Step '+(i+1)+' · '+a.name))
    assert.equal(diag.match(/projection differs/g)?.length,8)
    assert.doesNotMatch(diag,/https?:|0x[a-f0-9]{20}/i)
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('balanca.v5.verified.99801')))
    assert.deepEqual(saved.hashes,archive.hashes);assert.deepEqual(saved.gas.incidents,[1,2,8])
    assert.equal(saved.gas.feeWei,'1252993080000000')
    assert(saved.gas.rows.every(r=>r.projection.source==='Wallet RPC'&&r.projection.origin==='Treasury debit and finalized checkpoint'))
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   }
   assert.equal(seen.size,8);assert.equal(blocked,0);assert.deepEqual(failures,[])

   console.log('FEE_APP FINALITY',name,anchors)
   assert(anchors>=2)
   console.log('FEE_APP PASS',name,'HASHES=8 REVIEWS=2 EXPLORER=0 SENDS=0 ANCHORS='+anchors)
   await page.close()
  }
 }finally{await br.close()}
}
run().catch(e=>{console.error('FEE_APP STOP',e.name,e.stack.split('\n').filter(x=>x.includes('fees-browser.cjs:')).map(x=>x.match(/fees-browser.cjs:\d+/)?.[0]).slice(0,3));process.exitCode=1})
