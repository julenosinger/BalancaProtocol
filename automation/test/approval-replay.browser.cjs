'use strict'
// An isolated replay exercise, not a new approval. Inject only the two
// historical pre-approval reads (nonce, allowance) in this browser context.
// The adapter returns the existing 0.001 approval hash once, then rejects
// the swap. Receipt, post-approval state and signed trade come from live RPC.
const assert=require('node:assert/strict'),{chromium}=require('playwright')
const {plans}=require('../v5/runtime234.cjs')
const p=plans().mainnet
const hash='0x92d189188931015822bb43aa3d2e38f176a9a9c5260d520e1a46ab04bb3f7841'
const root='https://prommx-237-preview.julenosinger.workers.dev'
const read=async(method,params)=>{
 const result=await fetch(p.rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
 return (await result.json()).result
}
async function run(){
 const language=process.argv[2]??'pt'
 assert(['en','pt'].includes(language))
 const tx=await read('eth_getTransactionByHash',[hash])
 assert.equal(tx.hash,hash)
 assert.equal(tx.from.toLowerCase(),p.roles.treasury.toLowerCase())
 assert.equal(tx.to.toLowerCase(),p.tokens[0].toLowerCase())
 const b=await chromium.launch({executablePath:process.env.CHROME})
 const page=await b.newPage({viewport:{width:1440,height:1024}})
 page.setDefaultTimeout(56000)
 try{
  await page.addInitScript(({tx,rpc})=>{
   const f=window.fetch,account=tx.from
   const a=window.replay={requests:[],quotes:0,invalid:[]}
   const same=addr=>addr?.toLowerCase()===account.toLowerCase()
   const nonce=q=>q.method==='eth_getTransactionCount'&&same(q.params[0])&&q.params[1]==='pending'
   window.fetch=async(url,opts)=>{
    if(String(url).endsWith('/api/v5/quote'))a.quotes++
    if(url!==rpc||!opts?.body||a.requests.length)return f(url,opts)
    const body=JSON.parse(opts.body)
    const list=Array.isArray(body)?body:[body]
    const res=await f(url,opts)
    if(!res.ok)return res
    const v=await res.json()
    for(const row of Array.isArray(v)?v:[v]){
     const q=list.find(req=>req.id===row.id)
     if(!q||row.error)continue
     if(nonce(q))row.result=tx.nonce
     if(q.method==='eth_call'&&q.params[0].to.toLowerCase()===tx.to.toLowerCase()&&
       q.params[0].data.toLowerCase().startsWith('0xdd62ed3e')&&q.params[0].data.toLowerCase().includes(account.slice(2).toLowerCase()))
      row.result='0x'+'0'.repeat(64)
    }
    return Response.json(v)
   }
   window.ethereum={isMetaMask:true,on(){},removeListener(){},async request(q){
    const {method,params}=q
    if(method==='eth_accounts'||method==='eth_requestAccounts')return [account]
    if(method==='eth_chainId')return '0x1863d'
    if(method==='eth_sendTransaction'){
     const t=params[0]
     a.requests.push({selector:t.data.slice(0,10),to:t.to,quotes:a.quotes})
     if(a.requests.length===1&&t.to.toLowerCase()===tx.to.toLowerCase()&&t.data.toLowerCase()===tx.input.toLowerCase()&&
        t.nonce===tx.nonce&&same(t.from))return tx.hash
     throw Object.assign(Error('Replay ended · swap rejected locally'),{code:4001})
    }
    if(!a.requests.length&&nonce(q))return tx.nonce
    if(!['eth_getBalance','eth_getTransactionCount'].includes(method)){a.invalid.push(method);throw Error(method)}
    return (await (await f(rpc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})).json()).result
   }}
  },{tx,rpc:p.rpc})
  await page.goto(root+'/?v5=99901&lang='+language+'#mainnet/overview',{waitUntil:'domcontentloaded'})
  await page.click('#swapConnect')
  await page.waitForFunction(()=>/^\d/.test(document.getElementById('swapWalletWHYPE')?.textContent)&&document.getElementById('deskCosts').textContent.includes('0.1%'))
  await page.fill('#deskAmount','0,001')
  await page.waitForTimeout(1200)
  const start=Date.now()
  await page.click('#deskReview')
  await page.waitForSelector('#txConfirm')
  assert.equal(await page.evaluate(()=>document.documentElement.lang.startsWith('pt')),language==='pt')
  if(language==='en')assert.equal(await page.innerText('#txBadge'),'Approval')
  else assert.equal(await page.innerText('#txBadge'),'Aprovação')
  console.log('approval preparation ms (replay)',Date.now()-start)
  assert.equal(await page.evaluate(()=>window.replay.quotes),0)
  await page.click('#txConfirm')
  const swapLabel=language==='pt'?'Troca':'Swap'
  await page.waitForFunction(label=>document.getElementById('txBadge').textContent===label&&
   window.prommxSwapDiagnostics().state==='SWAP_READY'&&document.getElementById('txConfirm').offsetWidth>0,swapLabel)
  assert.equal(await page.innerText('#txBadge'),swapLabel)
  assert.equal(await page.inputValue('#deskAmount'),'0,001')
  assert.equal(await page.inputValue('#forgeDirection'),'sell')
  assert.equal(await page.evaluate(()=>window.replay.requests.length),1)
  await page.evaluate(()=>{const btn=document.getElementById('txConfirm');btn.click();btn.click()})
  await page.waitForFunction(()=>window.replay.requests.length===2)
  await page.waitForTimeout(450)
  const result=await page.evaluate(()=>window.replay)
  assert.deepEqual(result.invalid,[])
  assert.deepEqual(result.requests.map(r=>r.selector),['0x095ea7b3','0xa6b3ad6a'])
  assert.equal(result.requests[0].quotes,0)
  assert.equal(result.requests[1].to,p.amm)
  console.log('replay complete, broadcasts 0',JSON.stringify(result))
 }finally{
  console.log('replay trace',JSON.stringify(await page.evaluate(()=>({replay:window.replay,trace:window.prommxSwapDiagnostics?.(),
   status:document.querySelector('#txReview [role=status]')?.textContent?.slice(0,225)}))))
  await b.close()
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})
