'use strict'
// Invoked by rehearse23.cjs --wallet --browser --fee-browser, loopback Anvil only.
// The provider fixtures exercise EIP-1193 interfaces, not installed extensions.
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {toQuantity,keccak256}=require('../v5/hash23.mjs')
module.exports=async function run(p,call){
 assert.match(await call('web3_clientVersion'),/^anvil/i)
 assert.equal(+(await call('eth_chainId')),p.chain)
 const src=execFileSync(process.execPath,['worker/build.cjs'],{maxBuffer:6e6})
 const app=(await import('data:text/javascript;base64,'+src.toString('base64'))).default
 const br=await chromium.launch({executablePath:process.env.CHROME})
 const origin='https://fees.invalid',main=p.chain===99901
 const alternate=process.env.V5_LAB_ALTERNATE==='1'
 const name=main!==alternate?'Rabby':'MetaMask'
 const history=[],requests=[],errors=[]
 let premium=0,decline=true
 const read=async(m,params)=>{
  assert.match(m,/^eth_(get|call|estimateGas|chainId|gasPrice)/)
  if(m==='eth_gasPrice')return toQuantity(100000000+premium)
  return call(m,params)
 }
 try{
  const page=await br.newPage({viewport:{width:390,height:844}})
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async r=>{
   const q=r.request()
   if(q.url().startsWith(origin+'/v5/')){
    const x=await app.fetch(new Request(q.url()))
    return r.fulfill({status:x.status,headers:Object.fromEntries(x.headers),body:await x.text()})
   }
   if(new URL(q.url()).origin!==new URL(p.rpc).origin||q.method()!=='POST')return r.abort()
   const rows=await Promise.all(q.postDataJSON().map(async x=>({id:x.id,jsonrpc:x.jsonrpc,result:await read(x.method,x.params)})))
   await r.fulfill({json:rows,headers:{'Access-Control-Allow-Origin':origin}})
  })
  await page.exposeFunction('local',async({method,params})=>{
   if(['eth_accounts','eth_requestAccounts'].includes(method))return [p.roles.treasury]
   if(method!=='eth_sendTransaction')return read(method,params)
   const a=p.actions[history.length],t=params[0]
   assert.equal(t.type,'0x2');assert.equal(t.gasPrice,undefined)
   assert.equal(+t.chainId,p.chain);assert.equal(+t.nonce,+a.nonce);assert.equal(+t.value,0)
   assert.equal(keccak256(t.data),a.dataHash);assert.equal(t.from,a.from);assert.equal(t.to??null,a.to)
   assert(+t.gas<=a.gas);assert.equal(+t.maxPriorityFeePerGas,premium)
   assert.equal(+t.maxFeePerGas,history.length===3?115000000:+p.priceCapWei)
   requests.push({step:history.length+1,gas:+t.gas,tip:premium,cap:+t.maxFeePerGas})
   if(history.length===3&&decline){decline=false;return null}
   const hash=await call(method,params)
   history.push(hash);return hash
  })
  await page.addInitScript(name=>{
   const provider={on(){},removeListener(){},async request(q){
    const result=await window.local(q)
    if(q.method==='eth_sendTransaction'&&result===null)throw Object.assign(Error('Rejected'),{code:4001})
    return result
   }}
   if(name==='Rabby')window.addEventListener('eip6963:requestProvider',()=>window.dispatchEvent(
    new CustomEvent('eip6963:announceProvider',{detail:{info:{name},provider}})))
   else window.ethereum={...provider,isMetaMask:true}
  },name)
  await page.goto(origin+'/v5/'+p.network)
  if(main){
   await page.setInputFiles('#rolesFile',{name:'roles.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({chain:p.chain,...p.roles,...p.limits}))})
   await page.fill('#priceCap','0.6');await page.click('#usePlan')
  }
  const wait=async re=>{try{await page.locator('#status').filter({hasText:re}).waitFor({timeout:25000})}
   catch{throw Error(await page.innerText('#status'))}}
  await wait(/Treasury connected/)
  const mine=async()=>{
   await call('anvil_mine',['0x42','0x0'])
   await call('anvil_setNextBlockBaseFeePerGas',['0x5f5e100'])
   await call('evm_mine')
  }
  for(let i=0;i<8;i++){
   await mine()
   if(i===3){
    await page.click('#gasControls summary')
    await page.fill('#stepPrice','0,115')
    assert(await page.isDisabled('#confirm'))
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    premium=16000000
    await page.click('#review');await wait(/outside the approved limits/)
    assert(await page.isDisabled('#confirm'))
   }
   premium=0
   await page.click('#review');await wait(/Simulation passed/)
   assert.match(await page.innerText('#estimate'),/EIP-1559/)
   if(i===3){
    await page.click('#confirm');await wait(/rejected/)
    assert.equal(history.length,3);assert(await page.isDisabled('#confirm'))
    await mine()
    await page.click('#review');await wait(/Simulation passed/)
   }
   premium=(i+1)*10000
   await page.click('#confirm');await wait(/Submitted/)
   assert.equal(history.length,i+1)
  }
  await mine();await page.click('#review');await wait(/All eight/)
  assert.equal(requests.length,9);assert.equal(new Set(history).size,8)
  assert.equal(await page.isDisabled('#confirm'),true);assert.deepEqual(errors,[])
  assert.doesNotMatch(await page.innerText('#costs'),/wallet changed|Outside policy/)
  console.error(JSON.stringify({name,localOnly:true,requests,rejected:1,transactions:8}))
  return history
 }finally{await br.close()}
}
