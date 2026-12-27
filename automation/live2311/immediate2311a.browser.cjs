'use strict'
// Browser fixture only. The test page, RPCs, tokens, receipts and provider
// are simulated in memory. This is never a published or financial validation.
const {chromium}=require('playwright'),a=require('node:assert/strict'),fs=require('node:fs')
const {build}=require('../../vault/node_modules/esbuild')
const text=path=>fs.readFileSync(path,'utf8')
const out=process.argv[2]||'immediate2311a'
fs.mkdirSync(out,{recursive:true})
async function test(){
 const origin='https://prommx-2311a-preview.julenosinger.workers.dev/'
 const index=text('index.html')
 const shell='<!doctype html><html lang="en"><meta charset="utf-8"><style>'+index.split('<style>')[1].split('</style>')[0]+
 text('vault/liquidity.css')+'</style><body><h3>LOCAL SIMULATION · NO FUNDS · NO NETWORK</h3>'+
 '<div id="liquidityManager"><section class="lp-assets" hidden></section></div>'+
 '<section id="activityFeed"><div id="manualHistory"></div></section>'+
 index.slice(index.indexOf('<div id="capitalPair"'),index.indexOf('<div id="capitalSingle"'))+
 '<button id="eventsTab">Activity</button></body></html>'
 const fixture=`
 const P=require('./vault/lp2311-model.cjs'),E=require('./automation/v5/typed-ethers23.mjs')
 const T=window.test={messages:[],actions:[],reads:0,rpc:[],blockTimes:[]}
 const owner='0x'+'1'.repeat(40),controller='0x'+'2'.repeat(40),U=10n**15n
 // Synthetic disjoint addresses, a funded peer and the real release checks.
 const pool='0x'+'4'.repeat(40),address=n=>E.getAddress('0x'+(200000+n).toString(16).padStart(40,'0'))
 const labels=['pool','controller','mandate','proofs','review','inert']
 Object.assign(P.C,{active:true,origin:location.origin,controller,pool,mandate:address(1),
  review:E.getCreateAddress({from:controller,nonce:1}),inert:E.getCreateAddress({from:controller,nonce:2}),
  proofs:E.getCreateAddress({from:pool,nonce:1}),guardian:address(2),witness:address(3),
  reconciler:address(4),reporter:address(5),verifier:address(6),independentAccount:address(7),
  priceCeiling:'90000000',bootstrapPrice:null,proofPath:'/api/public-pool/proofs',
  manifestHash:E.id('isolated browser fixture'),hashes:Object.fromEntries(labels.map(k=>[k,E.id(k)])),
  marketId:E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['string','uint256','address','address','address'],
    ['Balanca.Position.v1',99901,pool,...P.V.tokens]))})
 if(!P.enabled())throw Error('SYNTHETIC_PROFILE')
 // Keep the LP components real. The separate, proof-based trading tab is out of scope.
 require('./vault/direct2311a.cjs').mount=()=>()=>{}
 const {mount}=require('./vault/public-lp2311.cjs')
 const user={shares:0n,assets0:0n,assets1:0n,deposited0:0n,deposited1:0n,withdrawn0:0n,withdrawn1:0n,claimed:0n,earned:0n,unlockedAt:0n}
 const s={controller,account:owner,b:U,q:70000n,free:[U,70000n],totalFees:0n,fees:0n,supply:U,providers:1n,version:12n,
  paused:false,operatorMargin:10000000n,margin:0n,marginFresh:true,currentRoles:true,validThrough:0n,
  wallet:[U,70000n],allowance:[0n,0n],canJoin:true,canExit:true,bootstrapPrice:0n,
  tag:'0x20',hash:'0x'+'3'.repeat(64),capB:50n*U,capQ:5000000n,user}
 const account={main:true,tab:'readTab',account:owner,busy:false}
 const fake=async(method,args)=>{
  if(method==='eth_call'){
   const data=args[0].data
   const f=P.abi.parseTransaction({data})
   T.rpc.push(f.name)
   if(!['approve','join','exit','previewJoin','previewExit'].includes(f.name))throw Error('UNEXPECTED_CALL')
   if(f.name==='previewJoin'){
    const v=P.join(s,...f.args)
    return P.abi.encodeFunctionResult(f.name,[v.shares,v.amount0,v.amount1])
   }
   if(f.name==='previewExit')return P.abi.encodeFunctionResult(f.name,[f.args[1],70000n*f.args[1]/U,user.earned])
   return '0x'
  }
  if(['eth_maxPriorityFeePerGas','eth_feeHistory'].includes(method))throw Error('Unsupported')
  return {eth_chainId:'0x'+(99901).toString(16),eth_estimateGas:'0x493e0',eth_gasPrice:'0x1dcd6500',eth_getBalance:'0xde0b6b3a7640000',
   eth_getTransactionCount:'0x'+T.messages.length.toString(16),eth_getBlockByNumber:{number:s.tag,hash:s.hash,baseFeePerGas:'0x1dcd6500'}}[method]
 }
 P.readers=()=>[fake,(method,args)=>fake(method,args)]
 // A single timestamp for the whole scenario. No simulated advancement or unlock hook.
 const blockTime=BigInt(Math.floor(Date.now()/1000))
 P.snapshot=async()=>{T.reads++;s.time=blockTime;return structuredClone(s)}
 T.state=()=>[s.providers,s.supply,s.b,s.q,user.shares,...s.wallet,user.claimed,user.earned,s.fees].map(String)
 P.receipt=async(rs,row)=>({...row,included:true,finalized:true,block:'0x21',time:Date.now(),
  event:row.kind==='approve'?null:row.v,gas:{estimated:row.fees.estimated,gasUsed:'250000',gasLimit:row.fees.quote.limit,
   effectiveWei:'500000000',capWei:row.fees.priceCap,reviewed:row.fees.review.ceiling,ceiling:row.fees.worstWei,
   chargedWei:'125000000000000',projected:row.fees.expectedWei,deltaWei:String(125000000000000n-BigInt(row.fees.expectedWei))}})
 window.ethereum={request:async({method,params})=>{
  if(method==='eth_accounts')return [owner]
  if(method==='eth_chainId')return '0x'+(99901).toString(16)
  if(method!=='eth_sendTransaction')throw Error('Unexpected request')
  const tx=params[0],f=P.abi.parseTransaction(tx)
  if(!tx.gas||!tx.maxFeePerGas||!tx.maxPriorityFeePerGas||BigInt(tx.gas)<300000n)throw Error('MISSING_GAS')
  if(tx.from!==owner||tx.value!=='0x0')throw Error('WRONG_ACCOUNT')
  if(f.name==='approve'){
   if(f.args[0]!==controller||![U,70000n].includes(f.args[1]))throw Error('WRONG_APPROVAL')
   s.allowance[P.V.tokens.indexOf(tx.to)]=f.args[1]
  }else if(f.name==='join'){
   if(tx.to!==controller||f.args[0]!==U||f.args[1]!==70000n||f.args[2]!==U||f.args[3]!==s.version||
      s.allowance[0]!==U||s.allowance[1]!==70000n||s.margin!==0n)throw Error('WRONG_JOIN')
   s.version+=2n;s.b=s.supply=2n*U;user.deposited0=user.assets0=user.shares=U
   s.q=140000n;user.deposited1=user.assets1=70000n;s.free=[s.b,s.q];s.wallet=[0n,0n];s.allowance=[0n,0n]
   s.providers=2n;user.unlockedAt=0n
   s.canJoin=false;s.paused=true;s.currentRoles=false;s.marginFresh=false;s.operatorMargin=0n
   // Model a realized fee credit of 123 micro-USDC per provider. No new proof.
   user.earned=123n;s.fees=s.totalFees=246n
  }else if(f.name==='exit'){
   const [burn,b,q,version]=f.args
   if(tx.to!==controller||burn!==U/2n||b!==U/2n||q!==35000n||version!==s.version||
      burn>user.shares||s.margin!==0n||s.time!==blockTime||user.unlockedAt!==0n||!s.paused||s.currentRoles||s.marginFresh)throw Error('WRONG_EXIT')
   s.supply-=burn;s.b-=b;s.q-=q;user.shares-=burn
   user.assets0-=b;user.assets1-=q;user.withdrawn0+=b;user.withdrawn1+=q
   s.wallet[0]+=b;s.wallet[1]+=q+user.earned
   s.fees-=user.earned;user.claimed+=user.earned;user.earned=0n
   s.free=[s.b,s.q];s.version+=2n
   if(user.shares===0n)s.providers--
  }else throw Error('WRONG_ACTION')
  T.blockTimes.push(String(s.time))
  T.messages.push(f.name)
  return '0x'+String(T.messages.length).padStart(64,'0')
 }}
 const sync=mount({t:en=>en,state:()=>account,after:async()=>{},exclusive:f=>f(),
  pairs:(id,v)=>{document.getElementById(id).textContent=Object.entries(v).map(([k,x])=>k+' '+x).join(' | ')}})
 document.getElementById('eventsTab').onclick=()=>{account.tab='eventsTab';sync()}
 sync()
 `
 const js=await build({stdin:{contents:fixture,resolveDir:process.cwd()},platform:'browser',format:'iife',target:'es2022',bundle:true,write:false})
 const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
 const page=await browser.newPage({viewport:{width:1440,height:960},serviceWorkers:'block'})
 page.setDefaultTimeout(9500)
 const external=[],errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
  if(r.request().url()===origin&&r.request().isNavigationRequest()&&r.request().method()==='GET')return r.fulfill({contentType:'text/html',body:shell})
  external.push(r.request().url());return r.abort()
 })
 try{
  await page.goto(origin)
  await page.addScriptTag({content:text('review.js')})
  await page.addScriptTag({content:js.outputFiles[0].text})
  await page.waitForSelector('#lpInput23110:enabled')
  const oldLock=/one[ -]hour|1[ -]hour|3600 seconds|uma hora/i
  a.doesNotMatch(await page.innerText('#lpPool2311'),oldLock)
  // Exercise the actual bilateral form handler. No provider or network timing.
  const costs=await page.evaluate(()=>{
   const a=document.getElementById('lpInput23110'),b=document.getElementById('lpInput23111')
   const xs=[]
   for(let k=0;k<100;k++){
    const start=performance.now()
    a.value=k%2?'0.0005':'0.001'
    a.dispatchEvent(new Event('input',{bubbles:true}))
    if(b.value!==(k%2?'0.035':'0.07'))throw Error('BILATERAL')
    xs.push(performance.now()-start)
   }
   return xs
  })
  const p95=costs.slice().sort((a,b)=>a-b)[94]
  fs.writeFileSync(out+'/bilateral-local.json',JSON.stringify({synthetic:true,costs,p95}))
  console.log('BILATERAL_BROWSER',costs.length,p95)
  await page.fill('#lpInput23110','0,001')
  a.equal(await page.inputValue('#lpInput23111'),'0.07')
  await page.fill('#lpInput23111','0.035')
  a.equal(await page.inputValue('#lpInput23110'),'0.0005')
  await page.click('#lpMax23111')
  a.equal(await page.inputValue('#lpInput23110'),'0.001')
  await page.click('#lpReview2311')
  await page.click('#txCancel:visible')
  await page.waitForSelector('#lpReview2311:enabled')
  a.deepEqual(await page.evaluate(()=>window.test.messages),[])
  const step=async(i)=>{
   await page.click('#lpReview2311:enabled')
   await page.waitForFunction(()=>document.getElementById('txReview').textContent.includes('Maximum network fee'))
   a.doesNotMatch(await page.innerText('#txReview'),oldLock)
   await page.click('#txConfirm:visible')
   await page.waitForFunction(n=>window.test.messages.length===n&&document.getElementById('txCancel').textContent==='Close',i)
   await page.click('#txCancel')
  }
  await page.screenshot({path:out+'/synthetic-add.png',fullPage:true})
  await step(1);await step(2);await step(3)
  await page.waitForFunction(()=>document.getElementById('lpMy2311').textContent.includes('Participation 50%'))
  const state=()=>page.evaluate(()=>window.test.state())
  a.deepEqual(await state(),['2','2000000000000000','2000000000000000','140000','1000000000000000','0','0','0','123','246'])
  await page.click('#lpExit2311')
  await page.click('#lpPct231150')
  a(await page.isEnabled('#lpReview2311'))
  a.match(await page.innerText('#lpBounds2311'),/0\.000123 USDC/)
  a.match(await page.innerText('#lpBounds2311'),/0\.0005 WHYPE.*0\.035 USDC/)
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:out+'/synthetic-half.png',fullPage:true})
  await step(4)
  await page.waitForFunction(()=>document.getElementById('lpMy2311').textContent.includes('Participation 33.3333%'))
  a.deepEqual(await state(),['2','1500000000000000','1500000000000000','105000','500000000000000','500000000000000','35123','123','0','123'])
  await page.click('#lpPct2311100')
  a(await page.isEnabled('#lpReview2311'))
  a.match(await page.innerText('#lpBounds2311'),/Fees paid to you 0 USDC/)
  await page.setViewportSize({width:768,height:1024})
  await page.screenshot({path:out+'/synthetic-remainder.png',fullPage:true})
  await step(5)
  await page.waitForFunction(()=>document.getElementById('lpMy2311').textContent.includes('Participation 0%'))
  a.deepEqual(await state(),['1','1000000000000000','1000000000000000','70000','0','1000000000000000','70123','123','0','123'])
  a(await page.isDisabled('#lpReview2311'))
  await page.click('#eventsTab')
  await page.waitForFunction(()=>document.getElementById('lpActivity2311').textContent.includes('Gas paid 0.000125 HYPE'))
  const activity=await page.innerText('#lpActivity2311')
  a.equal((activity.match(/Withdrawal/g)||[]).length,2)
  a.equal((activity.match(/Deposit/g)||[]).length,1)
  const result=await page.evaluate(()=>({messages:window.test.messages,times:window.test.blockTimes,rpc:window.test.rpc}))
  a.deepEqual(result.messages,['approve','approve','join','exit','exit'])
  a.equal(new Set(result.times).size,1)
  a(result.rpc.includes('previewJoin')&&result.rpc.includes('previewExit'))
  a.deepEqual(errors,[]);a.deepEqual(external,[])
  console.log('LP2311A SYNTHETIC two exact approvals, atomic deposit, 50% then 100% of remainder at same timestamp, peer principal and fee credit intact, no proof requests')
 }catch(e){
  console.log('SYNTHETIC_FAILURE',errors,external,await page.locator('body').innerText().then(t=>t.slice(-1000)))
  throw e
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.slice(0,380),e.stack?.split('\n').filter(x=>x.includes('immediate2311a.browser.cjs:')));process.exitCode=1})