'use strict'
// Public, read-only evidence for the interval between the first and second
// deployments. A disposable browser never touches a user's profile or keys.
// MetaMask's BaseProvider uses the public address as its account fixture.
// Everything about the chain, including the CREATE result, comes from RPC.
const {chromium}=require('playwright')
const {BaseProvider}=require('@metamask/providers')
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const {keccak256}=require('../v5/hash23.mjs')
const p=require('../v5/manifest23.json')
const origin='https://balanca-automation-preview.julenosinger.workers.dev'
const h='0xaa03ea33537e1de241761c38b8feb0a297fd9e7713e838991c6d21c768eed640'
const path=process.argv[2],numbered=process.argv.includes('--numbered-only'),reload=process.argv.includes('--reload')
assert(path&&!path.startsWith('--'))
const allowed=/^eth_(?:chainId|getBlockByNumber|getTransactionReceipt|getTransactionByHash|getTransactionCount|getCode|getStorageAt|getBalance|gasPrice|call|estimateGas)$/
const digest=x=>crypto.createHash('sha256').update(x).digest('hex')
const result={origin,started:new Date().toISOString(),plan:p.planHash,hash:h,numbered,reload,accountFixture:p.roles.treasury,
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
   res.result=x.result;end()
  }).catch(end)
}]})
async function run(){
 const br=await chromium.launch({executablePath:process.env.CHROME,...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})})
 try{
  const page=await br.newPage({ignoreHTTPSErrors:process.env.PROXY_TEST_TLS==='1',viewport:{width:1380,height:1020}})
  page.setDefaultTimeout(120000)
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
  await page.goto(origin+'/v5/testnet',{waitUntil:'domcontentloaded'})
  result.bundle=digest(await (await asset).body())
  await ready()
  assert.equal(await page.innerText('#step'),'Step 1 of 8')
  phase='recover'
  await page.fill('#tx',h);await page.click('#recover')
  await page.waitForFunction(()=>!document.querySelector('#recover').disabled)
  result.recovery=await page.innerText('#status')
  console.log(result.recovery)
  assert.match(result.recovery,/Finalized transaction recovered/)
  result.recoveredHeader=await page.innerText('#discovery')
  assert.match(result.recoveredHeader,/Finalized steps 1 of 8/)
  if(reload){phase='reload';await page.reload();await ready()}
  assert.equal(await page.innerText('#step'),'Step 2 of 8')
  assert((await page.innerText('#receipts')).includes(h))
  assert(await page.isDisabled('#confirm'))
  phase='review'
  const t=Date.now()
  await page.click('#review')
  await page.waitForFunction(()=>!document.querySelector('#review').disabled)
  result.reviewMs=Date.now()-t
  result.review=await page.evaluate(()=>Object.fromEntries(['status','step','estimate','countdown','action','discovery','connection'].map(k=>[k,document.getElementById(k).innerText])))
  result.enabled=await page.isEnabled('#confirm')
  await page.screenshot({path:path+'.png',fullPage:true})
  console.log(result.review.status,result.enabled,result.review.estimate)
  assert(result.enabled)
  assert.match(result.review.discovery,/finalized steps 1 of 8 · Treasury nonce 18/)
  assert.match(result.review.action,/Create AtomicMandate[\s\S]+nonce 18/)
  for(const source of ['wallet','public']){
   const calls=result.calls.filter(r=>r.phase==='review'&&r.source===source).flatMap(r=>r.calls)
   assert(calls.some(x=>x.runtime===p.expectedRuntime.mandate&&x.inputHash===p.actions[1].dataHash&&x.from===p.roles.treasury))
   assert(calls.some(x=>x.estimate>0&&x.estimate<=p.actions[1].gas))
   assert(calls.some(x=>x.height==='0x2400eb2'&&x.blockHash==='0x886175459dc09d4108bb10b60e4f156a5564ba9e6351f5cd9fa098ac89b7cd99'))
   if(numbered)assert(result.anchor?.source==='Alchemy'&&calls.some(x=>x.blockHash===result.anchor.finalized.hash))
  }
  if(process.argv.includes('--refresh')){
   phase='refresh'
   await page.waitForTimeout(46000)
   await page.waitForFunction(()=>!document.querySelector('#review').disabled)
   result.refresh={enabled:await page.isEnabled('#confirm'),status:await page.innerText('#status'),countdown:await page.innerText('#countdown')}
   console.log(result.refresh)
   assert(result.refresh.enabled||result.refresh.status.includes('parameters changed'))
  }
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.forbidden,[])
 }finally{
  await br.close()
  fs.writeFileSync(path+'.json',JSON.stringify(result,null,2)+'\n')
 }
}
run().catch(e=>{console.error(e.message.slice(0,250));process.exitCode=1})
