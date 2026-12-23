'use strict'
// Browser -> isolated treasury adapter -> loopback Anvil. All other origins denied.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process'),{keccak256}=require('../../vault/node_modules/ethers')
module.exports=async function ceremony(p,call){
 assert(/^anvil/i.test(await call('web3_clientVersion')))
 const stress=process.env.V5_STRESS==='1',injected=new Set(),timings=[]
 if(stress&&process.env.V5_MULTICALL){
  const {code}=JSON.parse(require('node:fs').readFileSync(process.env.V5_MULTICALL))
  const {codeHash,address}=require('../group.cjs')
  assert.equal(keccak256(code),codeHash)
  await call('anvil_setCode',[address,code])
 }
 const delay=ms=>new Promise(r=>setTimeout(r,ms))
 const source=execFileSync(process.execPath,['worker/build.cjs'],{maxBuffer:6e6})
 const app=(await import('data:text/javascript;base64,'+source.toString('base64'))).default
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 const history=[],errors=[]
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(28000)
  const origin='https://ceremony.invalid'
  page.on('pageerror',e=>errors.push(e.message))
  const read=async(method,params)=>{
   assert(/^eth_(?:get|chainId|gasPrice|call|estimateGas)/.test(method))
   return call(method,params)
  }
  await page.route('**/*',async route=>{
   const r=route.request()
   if(r.url().startsWith(origin+'/v5/')){
    const v=await app.fetch(new Request(r.url()))
    return route.fulfill({status:v.status,headers:Object.fromEntries(v.headers),body:await v.text()})
   }
   if(r.url().startsWith(p.rpc)&&r.method()==='POST'){
    const jobs=r.postDataJSON()
    if(stress){
     await delay(170)
     const status=history.length===1?429:history.length===4?503:null
     if(status&&!injected.has(status)&&jobs.some(x=>x.method==='eth_getTransactionReceipt')){
      injected.add(status)
      return route.fulfill({status,body:'',headers:{'Access-Control-Allow-Origin':origin}})
     }
    }
    const rows=await Promise.all(jobs.map(async({id,method,params})=>{
     const step='throttled-'+history.length
     if(stress&&history.length>0&&history.length<8&&method==='eth_call'&&!injected.has(step)){
      injected.add(step)
      return {id,jsonrpc:'2.0',error:{code:-32017,message:'Rate limited (local test)'}}
     }
     return {id,jsonrpc:'2.0',result:await read(method,params)}
    }))
    return route.fulfill({json:rows,headers:{'Access-Control-Allow-Origin':origin}})
   }
   return route.abort()
  })
  await page.exposeFunction('localWallet',async({method,params})=>{
   if(['eth_accounts','eth_requestAccounts'].includes(method))return [p.roles.treasury]
   if(method!=='eth_sendTransaction'){
    if(stress)await delay(method==='eth_getTransactionByHash'?330:100)
    return read(method,params)
   }
   const a=p.actions[history.length],tx=params[0]
   assert.equal(keccak256(tx.data),a.dataHash);assert.equal(+tx.nonce,+a.nonce);assert.equal(tx.from,p.roles.treasury)
   assert(+tx.gas<=a.gas&&+tx.gasPrice<=+p.priceCapWei&&+tx.value===0)
   const h=await call(method,params)
   history.push(h)
   if(history.length===1)throw Error('SIMULATED_LOST_REPLY')
   return h
  })
  await page.addInitScript(stress=>{
   let failed=false
   window.ethereum={request:async x=>{
    if(stress&&!failed&&x.method==='eth_estimateGas'){
     failed=true
     throw Object.assign(Error('Internal JSON-RPC error'),{code:-32603,data:{originalError:{code:-32017}}})
    }
    return window.localWallet(x)
   }}
  },stress)
  const main=p.chain===99901
  const loadMain=async()=>{
   await page.setInputFiles('#rolesFile',{name:'roles.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({chain:p.chain,...p.roles,...p.limits},(_,v)=>typeof v==='bigint'?String(v):v))})
   await page.fill('#priceCap','0.6');await page.click('#usePlan')
   await page.locator('#scope').filter({hasText:p.planHash}).waitFor()
  }
  await page.goto(origin+'/v5/'+p.network)
  if(main)await loadMain()
  const status=page.locator('#status')
  const wait=async regex=>{try{await page.locator('#status').filter({hasText:regex}).waitFor()}catch{throw Error(await status.textContent())}}
  await wait(main?/Connect the Mainnet/:/Connect the Testnet/)
  await page.click('#connect');await wait(/Treasury connected/)
  const mine=async()=>{
   await call('anvil_mine',['0x42','0x0'])
   await call('anvil_setNextBlockBaseFeePerGas',['0x5f5e100'])
   await call('evm_mine')
  }
  for(let i=0;i<8;i++){
   await mine()
   const t=Date.now()
   await page.click('#review');await wait(/Simulation passed/)
   timings.push(Date.now()-t)
   assert(await page.isEnabled('#confirm'))
   assert((await page.innerText('#discovery')).includes('finalized steps '+i+' of 8'))
   assert.equal(history.length,i)
   assert.match(await page.innerText('#countdown'),/Review · (3:00|2:59) remaining/)
   if(!i){
    // Expire only the local review. No network call or submission may result.
    await page.evaluate(()=>{window.realNow=Date.now;Date.now=()=>realNow()+181000})
    await wait(/Review expired/)
    assert(await page.isDisabled('#confirm'));assert.equal(history.length,0)
    await page.evaluate(()=>{Date.now=realNow})
    await mine()
    await page.click('#review');await wait(/Simulation passed/)
   }
   await page.click('#confirm')
   if(!i){
    await wait(/Submission uncertain/)
    await page.reload();if(main)await loadMain();await wait(/Submission uncertain/)
    assert(await page.isDisabled('#confirm'))
    await mine();await page.fill('#tx',history[0]);await page.click('#recover');await wait(/transaction recovered/)
    assert.match(await page.innerText('#discovery'),/Finalized steps 1 of 8/)
   }else await wait(/Submitted/)
   assert.equal(history.length,i+1)
  }
  await mine();await page.click('#review');await wait(/All eight/)
  assert(await page.isDisabled('#confirm'));assert.equal(new Set(history).size,8)
  assert.deepEqual(errors,[])
  if(stress){
   assert(injected.has(429)&&injected.has(503))
   for(let i=1;i<8;i++)assert(injected.has('throttled-'+i))
   console.error(JSON.stringify({scope:'Browser loopback only',injected:[...injected],reviewMs:timings}))
  }
  return history
 }finally{await browser.close()}
}
