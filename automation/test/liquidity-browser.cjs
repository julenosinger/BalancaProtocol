'use strict'
// Wallet and public RPC requests are confined to the same disposable Anvil instance.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
module.exports=async function exercise({manifest,owner,call,c}){
 assert.match(await call('web3_clientVersion'),/anvil/i)
 await call('anvil_setIntervalMining',[1])
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 const page=await browser.newPage({viewport:{width:390,height:844}})
 const faults=[],sent=[]
 page.on('pageerror',e=>faults.push(e.message))
 page.setDefaultTimeout(42000)
 try{
  await page.route('https://**/*',r=>r.abort())
  await page.exposeFunction('lab',async(method,params=[])=>{
   if(['eth_requestAccounts','eth_accounts'].includes(method))return [owner]
   if(method==='eth_sendTransaction'){
    assert.equal(params[0].from,owner)
    assert.equal(Number(params[0].chainId),c.chain)
    sent.push(params[0].data.slice(0,10))
    params[0].gas='0xf4240'
   }else assert.match(method,/^eth_(call|chainId|estimateGas|get\w+|gasPrice)$/)
   return call(method,params)
  })
  await page.addInitScript(({url})=>{
   window.ethereum={on(){},removeListener(){},request:({method,params})=>lab(method,params)}
   window.fetch=async(endpoint,opts)=>{
    if(!String(endpoint).includes(new URL(url).hostname)||!opts?.body)return Response.json({error:'isolated lab'},{status:404})
    const body=JSON.parse(opts.body)
    const read=async({method,params,id})=>({id,jsonrpc:'2.0',result:await lab(method,params)})
    return Response.json(Array.isArray(body)?await Promise.all(body.map(read)):await read(body))
   }
  },{url:c.rpcURL})
  await page.goto(pathToFileURL(resolve('index.html')).href+'#'+c.key+'/liquidity')
  await page.locator('#lpAdd').waitFor()
  await page.setInputFiles('#forgeManifest',{name:'lab.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(manifest))})
  await page.click('#lpConnect')
  const wait=fn=>page.waitForFunction(fn)
  const review=async(selector,label)=>{
   await page.click(selector)
   await wait(()=>!txConfirm.hidden||!txCancel.hidden&&txCancel.textContent==='Close'&&txReview.open)
   assert.match(await page.innerText('#txReview'),label)
   await page.click('#txConfirm')
   await wait(()=>!txCancel.hidden&&txCancel.textContent==='Close')
   const result=await page.innerText('#txReview [role=status]')
   console.log('Browser',c.key,result.slice(0,65))
   assert.match(result,/confirmed/)
   await page.click('#txCancel')
  }
  await wait(()=>!lpResume.disabled)
  if(process.env.WRAP_LAB_DIR){
   await page.click('#lpAdd')
   await page.click('#lpWrapPanel summary')
   await page.fill('#lpWrapAmount','0.001')
   await review('#lpWrap',/Wrap HYPE/)
   await wait(()=>!lpResume.disabled)
   assert.equal(sent[0],'0xd0e30db0')
  }
  await review('#lpResume',/Resume Market/)
  await wait(()=>lpStatus.textContent.startsWith('Open'))
  await page.click('#lpAdd')
  await page.selectOption('#lpToken','quote')
  await page.fill('#lpAmount','1')
  await wait(()=>!lpSubmit.disabled&&lpSubmit.textContent.includes('Approve'))
  await review('#lpSubmit',/Approval/)
  await wait(()=>!lpSubmit.disabled&&lpSubmit.textContent==='Review deposit')
  await review('#lpSubmit',/Deposit/)
  await page.click('#lpRemove')
  await page.fill('#lpAmount','0.5')
  await wait(()=>!lpSubmit.disabled&&lpSubmit.textContent==='Review withdrawal')
  await review('#lpSubmit',/Withdrawal/)
  await wait(()=>!lpPause.disabled)
  await review('#lpPause',/Pause Market/)
  await wait(()=>lpStatus.textContent.startsWith('Paused'))
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.click('#eventsTab')
  const count=process.env.WRAP_LAB_DIR?6:5
  assert.equal(await page.locator('#manualHistory a').count(),count)
  assert.equal(sent.length,count)
  assert.deepEqual(faults,[])
  console.log('PASS UI approvals, deposit, withdrawal, pause, resume, Activity',c.chain)
 }catch(e){
  console.error(JSON.stringify(await page.evaluate(()=>[lpNotice.textContent,lpStatus.textContent,lpHint.textContent,lpSubmit.textContent,lpRole.textContent,txReview.innerText.slice(-320),forgeStatus.textContent])),faults)
  throw e
 }finally{await browser.close()}
}
