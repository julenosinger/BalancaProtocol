'use strict'
// Isolated transport tests. Input is a successful local Forge transaction
// vector. Never call an RPC, request keys, or replay a vector on any network.
const fs=require('node:fs'),assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {Interface,getAddress}=require('../../vault/node_modules/ethers')
const {erc}=require('../../vault/operations.cjs')
const amm=new Interface(require('../v5/compiler232.json').AtomicAMM.abi)
const log=fs.readFileSync(process.argv[2],'utf8')
const control=fs.readFileSync('review.js','utf8')
async function trial(browser,side,kind,seconds){
 const page=await browser.newPage({viewport:{width:800,height:700}})
 const net=[],errors=[]
 await page.route('**/*',route=>{net.push(route.request().url());return route.abort()})
 page.on('pageerror',e=>errors.push(e.message))
 try{
  const vector=log.match(new RegExp('isolated-'+side+'-'+kind+': (0x[0-9a-fA-F]+)'))[1]
  const to=getAddress(log.match(new RegExp('isolated-'+side+'-'+kind+'-address: (0x[0-9a-fA-F]{40})'))[1])
  const [order,,,signatures]=amm.decodeFunctionData('swapAtomic',log.match(new RegExp('isolated-'+side+'-swap: (0x[0-9a-fA-F]+)'))[1])
  assert.equal(order.buy,side==='buy');assert.equal(signatures.length,4)
  if(kind==='approve'){
   const [pool,value]=erc.decodeFunctionData('approve',vector)
   assert.equal(pool.toLowerCase(),log.match(new RegExp('isolated-'+side+'-swap-address: (0x[0-9a-fA-F]{40})'))[1].toLowerCase())
   assert(value>0n&&value<=order.maxIn)
  }
  const tx={from:order.trader,to,value:'0x0',data:vector,chainId:'0x185d9'}
  await page.setContent('<html><body></body></html>')
  await page.addScriptTag({content:control+'\nwindow.reviewFixture=TxReview'})
  const result=await page.evaluate(async({side,kind,tx,wait})=>{
   const t=()=>Math.round(performance.now()),pause=n=>new Promise(r=>setTimeout(r,n))
   const calls=[],ui=window.reviewFixture
   const provider=window.ethereum={request:async q=>{
    if(q.method!=='eth_sendTransaction'||q.params.length!==1||JSON.stringify(q.params[0])!==JSON.stringify(tx))throw Error('Unexpected payload')
    calls.push({start:t(),selector:tx.data.slice(0,10)})
    await pause(wait)
    throw Object.assign(Error('Offline rejection'),{code:4001})
   }}
   const start=t(),isSwap=kind==='swap'
   // This isolates review and extension time. Contract expiry is separately
   // exercised inside Forge. No stale public proof is sent anywhere.
   const answer=ui.ask({rows:{Action:kind,side},expires:Date.now()+180000,valid:()=>true,visual:true})
   await pause(wait)
   const button=document.getElementById('txConfirm')
   if(button.hidden||button.disabled)throw Error('Early UI expiry')
   const at=t()
   button.click();button.click()
   if(!await answer)throw Error('Expected consent in fixture')
   const payload={method:'eth_sendTransaction',params:[tx]}
   const pending=ui.handoff(provider,payload,isSwap?Date.now()+10000:undefined)
   let duplicateBlocked=false
   try{await ui.handoff(provider,payload)}catch(e){duplicateBlocked=/pending/.test(e.message)}
   let rejected=false
   try{await pending}catch(e){rejected=e.code===4001}
   const status=document.querySelector('#txReview [role=status]').textContent
   return {side,kind,wait,read:at-start,wallet:t()-calls[0].start,click:calls[0].start-at,selector:calls[0].selector,
    requests:calls.length,duplicateBlocked,rejected,expiredWarning:/Window closed|Wallet timeout/.test(status)}
  },{side,kind,tx,wait:seconds*1000})
  assert.deepEqual(net,[]);assert.deepEqual(errors,[])
  assert.equal(result.requests,1);assert(result.rejected&&result.duplicateBlocked)
  assert(result.read>=result.wait-10&&result.wallet>=result.wait-10)
  assert.equal(result.selector,kind==='swap'?'0xa6b3ad6a':'0x095ea7b3')
  if(kind==='swap'&&seconds>=15)assert(result.expiredWarning)
  console.log('offline',JSON.stringify(result))
 }finally{await page.close()}
}
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME})
 try{
  const tasks=[]
  for(const seconds of [120,60,30,15,5,0])for(const side of ['sell','buy'])for(const kind of ['swap','approve'])tasks.push(trial(b,side,kind,seconds))
  const results=await Promise.allSettled(tasks)
  for(const r of results)if(r.status==='rejected')console.error(r.reason)
  assert(results.every(r=>r.status==='fulfilled'))
 }finally{await b.close()}
})()
