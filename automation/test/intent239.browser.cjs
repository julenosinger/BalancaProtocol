'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {build}=require('../../vault/node_modules/esbuild')
const {lab}=require('./lab239.cjs')
const E=require('../../vault/node_modules/ethers')
const {erc,types,encode}=require('../../vault/intent239.cjs')
const client=require('../../vault/intent239-ui.cjs')
// Isolated book from the same local 65 USDC profile. The live app obtains
// the actual book from the selected market. Never used outside this test.
function economics(api,c,buy){
 const price=65n*10n**18n,now=Date.now()
 const levels=[{price,size:10n**18n}]
 return api.estimate(c,{buy,budget:buy?7009n:100000000000007n},
   {atomic:true,chain:c.chain,market:{address:c.amm,fee:10n,paused:false},
    mark:price,oracle:price,started:now,stamp:now,freshInfo:true,book:{time:now,asks:levels,bids:levels}})
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function run(){
 const network=process.argv[2],l=await lab(network)
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
 const c={...l.config,slippageBps:50,approvalPriceCap:'5000000000',approvalGasCap:'120000'}
 const ui=await build({stdin:{contents:`
  const {BrowserProvider}=require('ethers'),api=require('./intent239-ui.cjs')
  window.test239=async({c,owner,buy,brand})=>{
   const wallet=window.ethereum={[brand]:true,request:window.wallet239}
   const providers=[0,1].map(index=>new BrowserProvider({request:args=>window.read239(index,args)},'any',{cacheTimeout:-1}))
   const ctx=api.session({c,provider:wallet,owner,providers,store:localStorage,valid:()=>window.ethereum===wallet,
    remote:{add:window.add239,status:window.status239},refresh:window.refresh239})
   const quote=(${economics.toString()})(api,c,buy)
   try{return await api.perform(ctx,quote,TxReview,buy)}
   finally{providers.forEach(p=>p.destroy())}
  }`,resolveDir:require('node:path').resolve('vault')},bundle:true,write:false,platform:'browser'})
 const server=require('node:http').createServer(require('../settlement239/service.cjs').handler(l.relay,'https://test.invalid'))
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const api='http://127.0.0.1:'+server.address().port
 const request=async(path,packet)=>{
  const r=await fetch(api+path,{headers:{Origin:'https://test.invalid','Content-Type':'application/json'},
    ...(packet?{method:'POST',body:JSON.stringify(packet)}:{})})
  const row=await r.json()
  assert.equal(r.status,packet?202:200,JSON.stringify(row))
  assert(!JSON.stringify(row).includes('signature'))
  return row
 }
 assert.equal((await request('/health')).chain,c.chain)
 const seen=[],results=[]
 let running=false,failure
 const timer=setInterval(async()=>{
  if(running)return
  running=true
  try{
   await l.call('evm_mine')
   const r=await l.relay.tick()
   if(r?.stage==='PENDING'){
    // Explicitly observe the receipt before advancing simulated finality.
    const included=await l.relay.tick()
    assert.equal(included.stage,'INCLUDED')
    await l.mine()
   }
   if(r&&['REFUSED','REVERTED','UNCERTAIN'].includes(r.stage))throw Error(JSON.stringify(r))
  }catch(e){failure=e}finally{running=false}
 },500)
 try{
  const cases=[]
  for(const delay of [5,15,30,60,120])for(const buy of [false,true]){
   const w=await l.wallet(),owner=w.address,token=l.tokens[+buy]
   const approval=buy?delay!==15:delay===15
   const quote=economics(client,c,buy)
   const trader=await l.router.traderFor(owner)
   if(!approval)await l.receipt(token.connect(w).approve(trader,quote.budget))
   const page=await browser.newPage({viewport:buy?{width:390,height:844}:{width:1440,height:960}})
   page.setDefaultTimeout(25000)
   await page.route('https://test.invalid/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}))
   await page.goto('https://test.invalid/')
   const brand=buy?'isMetaMask':'isRabby'
   const methods=[],refresh=[]
   let clicked,requested,submitted,authorized,apClick,apRequest
   await page.exposeFunction('read239',async(index,{method,params=[]})=>{
    assert(/^eth_(call|get[A-Z]|chainId|estimateGas|gasPrice|maxPriorityFeePerGas|blockNumber)/.test(method))
    return [l.primary,l.audit][index].send(method,params)
   })
   await page.exposeFunction('wallet239',async({method,params})=>{
    if(method==='eth_accounts')return [owner]
    if(method==='eth_chainId')return E.toQuantity(c.chain)
    methods.push(method)
    if(method==='eth_sendTransaction'){
     apRequest=Date.now()
     const [tx]=params
     assert(approval&&tx.from===owner&&tx.to===token.target&&BigInt(tx.value)===0n)
     assert.equal(tx.data,erc.encodeFunctionData('approve',[trader,quote.budget]))
     const raw=await w.sendTransaction({to:tx.to,data:tx.data,gasLimit:tx.gas,chainId:c.chain,
      maxFeePerGas:tx.maxFeePerGas,maxPriorityFeePerGas:tx.maxPriorityFeePerGas})
     const r=await l.receipt(raw)
     await l.mine()
     return r.hash
    }
    requested=Date.now()
    assert.equal(method,'eth_signTypedData_v4')
    assert.equal(params[0],owner)
    const payload=JSON.parse(params[1])
    assert.equal(payload.primaryType,'SwapIntent')
    assert.equal(payload.message.trader.toLowerCase(),trader.toLowerCase())
    assert.equal(payload.domain.verifyingContract.toLowerCase(),c.router.toLowerCase())
    assert.equal(payload.message.buy,buy)
    assert.equal(payload.message.size,String(quote.size))
    assert.equal(payload.message.maxIn,String(quote.budget))
    assert.equal(payload.message.minOut,String(quote.minOut))
    assert.equal(payload.message.executorFee,buy?'9':'7')
    // Deliberately wait in the wallet, after the actual request. There must
    // be no signing round for this user until the wallet returns consent.
    const start=Date.now()
    if(delay>45){
     await sleep(46000)
     assert.match(await page.innerText('#txReview [role=status]'),/Waiting for your signature|Aguardando sua assinatura/)
    }
    await sleep(Math.max(0,delay*1000-(Date.now()-start)))
    assert(!seen.includes(owner))
    const signed=await w.signTypedData(payload.domain,types,payload.message)
    authorized=Date.now()
    return signed
   })
   await page.exposeFunction('add239',async packet=>{
    assert(authorized&&packet.intent.owner===owner)
    const row=await request('/intent',packet)
    assert.equal((await request('/intent',packet)).id,row.id)
    submitted=Date.now();seen.push(owner)
    assert.equal(row.id,encode(c,packet.intent).digest)
    return row
   })
   await page.exposeFunction('status239',id=>request('/intent/'+id))
   await page.exposeFunction('refresh239',r=>{refresh.push(r.stage)})
   await page.addScriptTag({content:require('../../vault/bundle-settlement239.cjs').review(require('node:fs').readFileSync('review.js','utf8'))})
   await page.addScriptTag({content:ui.outputFiles[0].text})
   cases.push(async()=>{
    const started=Date.now()
    await page.evaluate(args=>{window.result=window.test239(args).catch(e=>({error:e.message.slice(0,120),trace:e.stack.split('\n').slice(1,3).map(s=>s.slice(0,120))}))},{c,buy,owner,brand})
    const confirm=page.locator('#txConfirm')
    const ready=async()=>{
     await Promise.race([confirm.waitFor({state:'visible'}),page.evaluate(()=>window.result).then(r=>{throw Error(JSON.stringify(r))})])
    }
    await ready()
    const opened=Date.now()-started
    if(approval){apClick=Date.now();await confirm.click();await page.waitForFunction(()=>document.querySelector('#txHeading')?.textContent.includes('swap'))}
    await ready()
    if(delay===120){
     const img=await page.screenshot({type:'jpeg',quality:77,fullPage:true})
     const value=img.toString('base64')
     for(let k=0;k<value.length;k+=3500)console.log('SHOT239',network+'-'+brand,k,value.slice(k,k+3500))
    }
    clicked=Date.now()
    await confirm.click()
    const row=await page.evaluate(()=>window.result)
    const doneAt=Date.now()
    if(failure)throw failure
    if(row.error)throw Error(JSON.stringify(row))
    assert.equal(row.stage,'FINALIZED')
    assert.equal(refresh.at(-1),'FINALIZED')
    assert.deepEqual(methods,approval?['eth_sendTransaction','eth_signTypedData_v4']:['eth_signTypedData_v4'])
    assert.equal(await token.allowance(owner,trader),0n)
    assert.equal(await l.router.nonces(owner),1n)
    assert.equal(await l.pool.nonces(trader),1n)
    assert.equal(await token.balanceOf(trader),0n)
    const proof=l.events.find(x=>x.id===row.id&&x.stage==='PROOFS')
    const relay=l.events.find(x=>x.id===row.id&&x.stage==='PENDING')
    assert(proof&&proof.at-proof.ms>=authorized&&relay)
    for(let trial=0;trial<35&&l.relay.status(row.id).stage!=='FINALIZED';trial++)await sleep(250)
    const state=l.relay.status(row.id)
    assert.equal(state.stage,'FINALIZED')
    const timing=state.timings
    for(const key of ['proofs','dispatch','inclusion','finality','rpcAcceptance','queue'])assert(Number.isFinite(timing[key])&&timing[key]>=0,key)
    const metrics={chain:c.chain,buy,brand,delay,approval,opened,click:requested-clicked,
     ...timing,review:opened,intentRequest:requested-clicked,approvalRequest:approval?apRequest-apClick:null,
     consentToProofs:proof.at-authorized,consentToFinality:doneAt-authorized,total:doneAt-started,
     wallet:authorized-requested,proof:proof.ms,queueToHash:relay.at-submitted,hashToVerified:Date.now()-relay.at,
     hash:row.hash,block:row.block,paid:row.paid,received:row.received,gas:row.gas,trade:row.trade}
    console.log('BROWSER239',JSON.stringify(metrics))
    results.push(metrics)
   })
  }
  await Promise.all(cases.map(fn=>fn()))
  assert.equal(results.length,10)
  for(const t of l.tokens){
   const [actual,tracked]=await l.pool.reconcile(t.target)
   assert.equal(actual,tracked)
  }
  console.log('PERCENTILES239_LOCAL',c.chain,JSON.stringify(require('../../vault/latency239.cjs').summary(results)))
  console.log('PASS239',c.chain,results.length,'settled locally, both ledgers reconciled')
 }finally{clearInterval(timer);server.close();await browser.close();await l.close()}
}
run().catch(e=>{console.error(e.message.slice(0,520),e.stack.split('\n').slice(1,5).map(s=>s.slice(0,140)));process.exit(1)})
