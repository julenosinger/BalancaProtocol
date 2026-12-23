'use strict'
// Public Step 4 only, before setLimits. An isolated EIP-1193 address fixture
// cannot open a wallet, sign or send. MAINNET_ROLES stays off Git.
const {chromium}=require('playwright')
const {BaseProvider}=require('@metamask/providers')
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const {keccak256}=require('../v5/hash23.mjs')
const {generate,compiler}=require('../v5/portable232.cjs')
const raw=fs.readFileSync(process.env.MAINNET_ROLES,'utf8')
const p=generate('mainnet',JSON.parse(raw),compiler(fs.readFileSync(__dirname+'/../v5/compiler232.json','utf8')),'600000000')
assert(require('../v5/recovery233a.cjs').scope(p))
const hashes=require('../v5/recovery233a.cjs').recover(p,{hashes:[]},false).hashes
const local=process.env.LOCAL_BUILD,sparse=process.argv.includes('--sparse'),seed=process.argv.includes('--journal')
const origin='https://balanca-automation-preview.julenosinger.workers.dev'
const h=hashes[2]
const path=process.argv[2],numbered=process.argv.includes('--numbered-only'),reload=process.argv.includes('--reload')
assert(path&&!path.startsWith('--'))
const allowed=/^eth_(?:chainId|getBlockByNumber|getTransactionReceipt|getTransactionByHash|getTransactionCount|getCode|getStorageAt|getBalance|gasPrice|call|estimateGas)$/
const digest=x=>crypto.createHash('sha256').update(x).digest('hex')
const result={origin,localBuild:!!local,sparse,seed,started:new Date().toISOString(),plan:p.planHash,hash:h,numbered,reload,accountFixture:p.roles.treasury,
 rpc:p.rpc,provider:'@metamask/providers BaseProvider, no keys',calls:[],forbidden:[],errors:[]}
let phase='loading',id=0
function record(source,requests,answers,ms,http){
 const calls=[].concat(requests).map(({id,method,params})=>{
  const x=[].concat(answers).find(r=>r?.id===id)
  const b=x?.result
  const row={method,error:x?.error?.code}
  if(method==='eth_getBlockByNumber')Object.assign(row,{tag:params[0],height:b?.number,blockHash:b?.hash,timestamp:b?.timestamp})
  if(method==='eth_call'){
   row.selector=params[0].to?params[0].data.slice(0,10):'CREATE'
   row.height=params[1]
   if(row.selector==='CREATE'&&b){
    row.runtime=keccak256(b)
    row.inputHash=keccak256(params[0].data)
    row.from=params[0].from
   }
  }
  if(method==='eth_estimateGas'&&b)row.estimate=Number(b)
  return row
 })
 result.calls.push({phase,source,ms,http,calls})
}
const provider=new BaseProvider({rpcMiddleware:[(req,res,next,end)=>{
 const {method,params=[]}=req
 if(['eth_requestAccounts','eth_accounts'].includes(method)){res.result=[p.roles.treasury];return end()}
 if(!allowed.test(method)){result.forbidden.push(method);return end(Error('DENIED'))}
 // Optional compatibility test. Refuse both named tags instead of returning
 // invented headers. The production fallback must fetch its own checkpoint.
 if(numbered&&method==='eth_getBlockByNumber'&&['safe','finalized'].includes(params[0]))
  return end(Object.assign(Error('Unsupported block tag'),{code:4200}))
 const q={id:++id,method,params,jsonrpc:'2.0'},t=Date.now()
 fetch(p.rpc,{method:'POST',body:JSON.stringify(q),headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000)})
  .then(async r=>{
   const x=r.ok?await r.json():null
   record('wallet',q,x,Date.now()-t,r.status)
   if(!x||x.error||x.id!==q.id)return end(Object.assign(Error('RPC read failed'),{code:x?.error?.code??r.status}))
   // Optional projection fixture. No price, receipt or chain outcome is invented.
   if(method==='eth_getTransactionByHash'&&x.result&&sparse){
    delete x.result.maxFeePerGas
    delete x.result.maxPriorityFeePerGas
   }
   res.result=x.result;end()
  }).catch(end)
}]})
async function run(){
 const br=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 try{
  const page=await br.newPage({ignoreHTTPSErrors:process.env.PROXY_TEST_TLS==='1',viewport:{width:1380,height:1020}})
  page.setDefaultTimeout(170000)
  await page.exposeFunction('mmRead',async q=>{
   try{return {value:await provider.request(q)}}catch(e){return {error:e.code??-32603}}
  })
  await page.exposeFunction('capture',record)
  await page.exposeFunction('anchor',cp=>{result.anchor=cp})
  page.on('pageerror',e=>result.errors.push(e.name))
  await page.addInitScript(({rpc,pattern})=>{
   const w={on(){},removeListener(){},async request(q){
    const reply=await mmRead(q)
    if(reply.error)throw Object.assign(Error('EIP-1193 read'),{code:reply.error})
    return reply.value
   }}
   window.addEventListener('eip6963:requestProvider',()=>window.dispatchEvent(new CustomEvent('eip6963:announceProvider',
    {detail:{info:{name:'MetaMask BaseProvider (read-only)',uuid:'6250c334-8fe0-4b49-8b39-c89ed4743e35',rdns:'io.metamask'},provider:w}})))
   // Observe, never rewrite requests or responses.
   const direct=window.fetch
   window.fetch=async(...args)=>{
    const u=new URL(args[0],location.href)
    const t=Date.now(),q=args[1]?.body&&JSON.parse(args[1].body)
    if(q&&(u.href!==new URL(rpc).href||[].concat(q).some(x=>!new RegExp(pattern).test(x.method))))throw Error('Denied')
    const r=await direct(...args)
    if(q)await capture('public',q,await r.clone().json().catch(()=>null),Date.now()-t,r.status)
    if(u.pathname==='/api/activation'&&r.ok){
     const c=(await r.clone().json()).authenticatedCheckpoint
     if(c)await anchor({source:c.source,chain:c.chain,scope:c.scope,finalized:c.finalized,asOf:c.asOf})
    }
    return r
   }
  },{rpc:p.rpc,pattern:allowed.source})
  const asset=page.waitForResponse(r=>r.url()===origin+'/v5/deploy.js')
  const ready=async()=>{
   await page.waitForFunction(()=>document.querySelector('#connection')?.innerText.includes('Treasury connected')&&
    document.querySelector('#discovery').innerText.length>0)
   assert((await page.innerText('#scope')).includes(p.planHash))
  }
  if(local){
   const app=(await import(require('url').pathToFileURL(require('path').resolve(local)))).default
   await page.route(origin+'/**',async route=>{
    const response=await app.fetch(new Request(route.request().url()))
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()})
   })
  }
  if(seed)await page.addInitScript(({plan,hashes})=>localStorage.setItem('balanca.v5.journal.'+plan,JSON.stringify({hashes,uncertain:false})),{plan:p.planHash,hashes})
  await page.goto(origin+'/v5/mainnet',{waitUntil:'domcontentloaded'})
  result.bundle=digest(await (await asset).body())
  const progress=setInterval(async()=>{
   try{console.log(await page.evaluate(()=>['status','connection','discovery'].map(id=>document.getElementById(id)?.innerText.slice(0,115))),result.calls.length)}catch{}
  },15000)
  progress.unref()
  page.on('close',()=>clearInterval(progress))
  await page.setInputFiles('#rolesFile',{name:'roles.json',mimeType:'application/json',buffer:Buffer.from(raw)})
  await page.fill('#priceCap','0.6')
  await page.click('#usePlan')
  await ready()
  assert(await page.isDisabled('#confirm'))
  assert.equal(await page.innerText('#step'),'Step 4 of 8')
  assert.match(await page.innerText('#action'),/setLimits · nonce 3/)
  assert.deepEqual(await page.locator('#receipts a').evaluateAll(links=>links.map(x=>x.href.split('/').pop())),hashes)
  const journal=()=>page.evaluate(k=>localStorage.getItem('balanca.v5.journal.'+k),p.planHash)
  const saved=await journal()
  phase='review'
  const t=Date.now()
  await page.click('#review')
  await page.waitForFunction(()=>!document.querySelector('#review').disabled)
  result.reviewMs=Date.now()-t
  result.review=await page.evaluate(()=>Object.fromEntries(['status','step','costs','action','discovery','connection','estimate'].map(k=>[k,document.getElementById(k).innerText])))
  result.enabled=await page.isEnabled('#confirm')
  await page.screenshot({path:path+'.png',fullPage:true})
  console.log(result.review.status,result.enabled,result.reviewMs,result.review.estimate)
  assert.equal(await journal(),saved)
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.forbidden,[])
  if(process.argv.includes('--before')){
   assert.match(result.review.status,/Fee records disagree/)
   assert.equal(result.enabled,false)
   return
  }
  assert(result.enabled)
  assert.match(result.review.status,/Simulation passed/)
  assert.match(result.review.costs,/0\.00605695677803 of 0\.00984/)
  assert.match(result.review.estimate,/EIP-1559/)
  assert.match(result.review.discovery,/finalized steps 3 of 8 · Treasury nonce 3/)
  if(reload){
   await page.reload()
   await page.setInputFiles('#rolesFile',{name:'roles.json',mimeType:'application/json',buffer:Buffer.from(raw)})
   await page.fill('#priceCap','0.6')
   await page.click('#usePlan')
   await ready()
   assert.equal(await page.innerText('#step'),'Step 4 of 8')
   assert(await page.isDisabled('#confirm'))
   assert.equal(await journal(),saved)
  }
 }finally{
  await br.close()
  fs.writeFileSync(path+'.json',JSON.stringify(result,null,2)+'\n')
 }
}
run().catch(e=>{console.error(e.message.slice(0,250));process.exitCode=1})
