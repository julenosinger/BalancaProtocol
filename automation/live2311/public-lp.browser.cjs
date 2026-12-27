'use strict'
// Browser fixture only. The test page, RPCs, tokens, receipts and provider
// are simulated in memory. This is never a published or financial validation.
const {chromium}=require('playwright'),a=require('node:assert/strict'),fs=require('node:fs')
const {build}=require('../../vault/node_modules/esbuild')
const text=path=>fs.readFileSync(path,'utf8')
const out=process.argv[2]||'lp2311-synthetic'
fs.mkdirSync(out,{recursive:true})
async function test(){
 const origin='http://localhost:49271/'
 const index=text('index.html')
 const shell='<!doctype html><html lang="en"><meta charset="utf-8"><style>'+index.split('<style>')[1].split('</style>')[0]+
 text('vault/liquidity.css')+'</style><body><h3>LOCAL SIMULATION · NO FUNDS · NO NETWORK</h3>'+
 '<div id="liquidityManager"><section class="lp-assets" hidden></section></div>'+
 '<section id="activityFeed"><div id="manualHistory"></div></section>'+
 index.slice(index.indexOf('<div id="capitalPair"'),index.indexOf('<div id="capitalSingle"'))+
 '<button id="eventsTab">Activity</button></body></html>'
 const fixture=`
 const P=require('./vault/lp2311-model.cjs'),{mount}=require('./vault/public-lp2311.cjs')
 const T=window.test={messages:[],actions:[],reads:0}
 const owner='0x'+'1'.repeat(40),controller='0x'+'2'.repeat(40),U=10n**15n
 const user={shares:0n,assets0:0n,assets1:0n,deposited0:0n,deposited1:0n,withdrawn0:0n,withdrawn1:0n,claimed:0n,earned:0n,unlockedAt:0n}
 const s={controller,account:owner,b:0n,q:0n,free:[0n,0n],totalFees:0n,fees:0n,supply:0n,providers:0n,version:12n,
  wallet:[U,70000n],allowance:[0n,0n],canJoin:true,canExit:false,bootstrapPrice:70000000n,
  tag:'0x20',hash:'0x'+'3'.repeat(64),capB:50n*U,capQ:5000000n,user}
 const account={main:true,tab:'readTab',account:owner,busy:false}
 const fake=async(method,args)=>{
  if(method==='eth_call'){
   const data=args[0].data
   const f=P.abi.parseTransaction({data})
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
 P.C.controller=controller
 P.enabled=()=>true
 P.snapshot=async()=>{T.reads++;s.time=BigInt(Math.floor(Date.now()/1000));return structuredClone(s)}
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
   if(tx.to!==controller||f.args[2]!==U||f.args[3]!==s.version)throw Error('WRONG_JOIN')
   s.version+=2n;s.b=user.deposited0=user.assets0=s.supply=user.shares=U
   s.q=user.deposited1=user.assets1=70000n;s.free=[s.b,s.q];s.wallet=[0n,0n]
   s.providers=1n;s.canExit=true;user.unlockedAt=s.time+3600n
  }else if(f.name==='exit'){
   if(tx.to!==controller||f.args[0]!==U/2n||f.args[1]!==U/2n||f.args[2]!==35000n||f.args[3]!==s.version)throw Error('WRONG_EXIT')
   user.shares=s.supply=s.b=user.assets0=user.withdrawn0=U/2n
   user.assets1=user.withdrawn1=s.q=35000n;s.free=[s.b,s.q];s.version+=2n
   user.claimed=user.earned;user.earned=s.fees=0n
  }else throw Error('WRONG_ACTION')
  T.messages.push(f.name)
  return '0x'+String(T.messages.length).padStart(64,'0')
 }}
 const sync=mount({t:en=>en,state:()=>account,after:async()=>{},exclusive:f=>f(),
  pairs:(id,v)=>{document.getElementById(id).textContent=Object.entries(v).map(([k,x])=>k+' '+x).join(' | ')}})
 document.getElementById('eventsTab').onclick=()=>{account.tab='eventsTab';sync()}
 T.unlock=()=>{user.unlockedAt=0n;user.earned=s.totalFees=s.fees=123n;document.getElementById('lpRefresh2311').click()}
 sync()
 `
 const js=await build({stdin:{contents:fixture,resolveDir:process.cwd()},platform:'browser',format:'iife',target:'es2022',bundle:true,write:false})
 const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:true})
 const page=await browser.newPage({viewport:{width:1440,height:960}})
 page.setDefaultTimeout(9500)
 const external=[],errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{
  if(r.request().url()===origin)return r.fulfill({contentType:'text/html',body:shell})
  external.push(r.request().url());return r.abort()
 })
 try{
  await page.goto(origin)
  await page.addScriptTag({content:text('review.js')})
  await page.addScriptTag({content:js.outputFiles[0].text})
  await page.waitForSelector('#lpInput23110:enabled')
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
   await page.click('#txConfirm:visible')
   await page.waitForFunction(n=>window.test.messages.length===n&&document.getElementById('txCancel').textContent==='Close',i)
   await page.click('#txCancel')
  }
  await page.screenshot({path:out+'/synthetic-add.png',fullPage:true})
  await step(1);await step(2);await step(3)
  await page.waitForFunction(()=>document.getElementById('lpMy2311').textContent.includes('100%'))
  await page.click('#lpExit2311')
  await page.click('#lpPct231150')
  a(await page.isDisabled('#lpReview2311'))
  await page.evaluate(()=>window.test.unlock())
  await page.waitForSelector('#lpReview2311:enabled')
  a.match(await page.innerText('#lpBounds2311'),/0\.000123 USDC/)
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:out+'/synthetic-exit.png',fullPage:true})
  await step(4)
  await page.click('#eventsTab')
  await page.waitForFunction(()=>document.getElementById('lpActivity2311').textContent.includes('Withdrawal'))
  await page.waitForFunction(()=>document.getElementById('lpActivity2311').textContent.includes('Gas paid 0.000125 HYPE'))
  a.deepEqual(await page.evaluate(()=>window.test.messages),['approve','approve','join','exit'])
  a.deepEqual(errors,[]);a.deepEqual(external,[])
  console.log('LP2311 SYNTHETIC cancel, both exact approvals, joint deposit, locked exit, released 50%, fee credit, Activity passed')
 }catch(e){
  console.log('SYNTHETIC_FAILURE',errors,external,await page.locator('body').innerText().then(t=>t.slice(-1000)))
  throw e
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e.message.slice(0,380),e.stack?.split('\n').filter(x=>x.includes('public-lp.browser.cjs:')));process.exitCode=1})