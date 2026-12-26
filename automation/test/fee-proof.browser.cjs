'use strict'
// Real finalized Testnet history, controlled EIP-1193 projection errors only.
// The read path does not expose any sending method or load a private key.
const fs=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright')
const p=require('../v5/manifest23.json')
const archive=require('../v5/testnet-history233.json')
const origin=(process.env.PROMMX_PREVIEW==='1'?'https://prommx-237-preview.julenosinger.workers.dev':'https://balanca-automation-preview.julenosinger.workers.dev')
const deployed=process.argv.includes('--published')
const asset=deployed?null:fs.readFileSync(process.env.RUNNER_TEMP+'/preview.mjs','utf8')
const read=/^eth_(chainId|getTransactionByHash|getTransactionReceipt|getTransactionCount|getBalance|getBlockByNumber|getStorageAt|getCode|call|estimateGas|gasPrice)$/
async function run(){
 const br=await chromium.launch({executablePath:process.env.CHROME})
 try{
  const worker=deployed?null:(await import('data:text/javascript;base64,'+Buffer.from(asset).toString('base64'))).default
  for(const name of ['Rabby','MetaMask']){
   const page=await br.newPage({viewport:{width:name==='Rabby'?390:1366,height:900}})
   page.setDefaultTimeout(110000)
   let blocked=0,id=0
   const failures=[],seen=new Set(),evidence=[]
   // Preserve the external status of each public historical check. A
   // divergent wallet projection is deliberate in this suite. A receipt
   // with a different effective price is not.
   if(deployed)page.on('response',r=>{
    const u=new URL(r.url())
    if(u.origin!==origin||u.pathname!=='/api/v5/fee-receipt')return
    const i=archive.hashes.indexOf(u.searchParams.get('hash'))
    evidence.push((async()=>{
     const row=await r.json().catch(()=>null)
     const price=row?.effectiveGasPrice
     return {step:i+1,http:r.status(),feeMatches:typeof price==='string'&&/^0x[0-9a-f]+$/i.test(price)&&
      i>=0&&BigInt(price)===BigInt(archive.history[i].bill.effectiveWei)}
    })())
   })
   page.on('pageerror',e=>failures.push(e.name))
   await page.route('**/*',async route=>{
    const request=route.request(),u=new URL(request.url())
    if(u.origin===origin&&request.method()==='GET'){
     if(u.pathname==='/api/v5/fee-receipt'){
      const h=u.searchParams.get('hash')
      assert(archive.hashes.includes(h));assert.equal(u.searchParams.get('network'),'testnet')
      seen.add(h)
      if(!deployed&&name==='Rabby')return route.fulfill({status:503,json:{error:'EXPLORER_UNAVAILABLE'}})
     }
     if(!deployed&&(u.pathname.startsWith('/v5/')||u.pathname==='/api/v5/fee-receipt')){
      const v=await worker.fetch(new Request(request.url()))
      return route.fulfill({status:v.status,headers:Object.fromEntries(v.headers),body:await v.text()})
     }
     return route.continue()
    }
    if(u.origin===new URL(p.rpc).origin&&request.method()==='POST'&&
       [].concat(request.postDataJSON()).every(q=>read.test(q.method)))return route.continue()
    blocked++;return route.abort()
   })
   await page.exposeFunction('readOnly',async({method,params=[]})=>{
    if(method==='eth_accounts'||method==='eth_requestAccounts')return [p.roles.treasury]
    if(!read.test(method)){blocked++;throw Error('Read-only')}
    const q={jsonrpc:'2.0',id:++id,method,params}
    const r=await fetch(p.rpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(q),signal:AbortSignal.timeout(18000)})
    const row=await r.json()
    if(!r.ok||row.error||row.id!==q.id)throw Error('RPC unavailable')
    const result=row.result
    if(method==='eth_getTransactionReceipt'){
     const i=archive.hashes.indexOf(params[0])
     assert.equal(BigInt(result.effectiveGasPrice),BigInt(archive.history[i].bill.effectiveWei))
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
    await page.click('#review')
    await page.waitForFunction(()=>!document.querySelector('#review').disabled)
    const status=await page.innerText('#status')
    if(deployed){
     const rows=await Promise.all(evidence.splice(0))
     console.log('explorer evidence',name,attempt,JSON.stringify(rows))
     if(!/All eight transactions finalized/.test(status)){
      const reason=await page.textContent('#feeRead')
      console.error('Independent fee verification stopped',reason.split('\\n').filter(s=>/blocked|missing|unavailable/i.test(s)).map(s=>s.slice(-156)).slice(-1))
     }
     for(const r of rows)if(r.http===200)assert(r.feeMatches,'Historical explorer fee mismatch at step '+r.step)
    }
    assert.match(status,/All eight transactions finalized/)
    assert(await page.isDisabled('#confirm'))
    const diag=await page.textContent('#feeRead')
    for(const [i,a] of p.actions.entries())assert(diag.includes('Step '+(i+1)+' · '+a.name))
    assert.equal(diag.match(/projection differs/g)?.length,8)
    assert.doesNotMatch(diag,/https?:|0x[a-f0-9]{20}/i)
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('balanca.v5.verified.99801')))
    assert.deepEqual(saved.hashes,archive.hashes);assert.deepEqual(saved.gas.incidents,[1,2,8])
    assert.equal(saved.gas.feeWei,'1252993080000000')
    assert(saved.gas.rows.every(r=>r.projection.source==='Wallet RPC'))
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   }
   assert.equal(seen.size,8);assert.equal(blocked,0);assert.deepEqual(failures,[])
   console.log('PASS',deployed?'published':'candidate',name,'adapter, 8 projected prices, 2 reviews, 0 sends')
   await page.close()
  }
 }finally{await br.close()}
}
run().catch(e=>{console.error(e.name,e.message.slice(0,260),e.stack.split('\n').slice(1,4));process.exitCode=1})
