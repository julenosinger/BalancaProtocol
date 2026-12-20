// Optional end-to-end check. Run against a disposable local Anvil node only.
const {chromium}=require('playwright')
const {ethers:E}=require('ethers')
const solc=require('solc')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const crypto=require('node:crypto')
const {pathToFileURL}=require('node:url')
const p=new E.providers.JsonRpcProvider('http://127.0.0.1:18547')
p.pollingInterval=50
const book='0x75F07B1b21389D51cD2b357107c1C79DE7b1180f'
const A='0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234',B='0x7D29d8047B905000459c0E80c34a26CeedcB47b2'
const content=`pragma solidity ^0.8.24;
contract Token {
 mapping(address=>uint) public balanceOf;
 mapping(address=>mapping(address=>uint)) public allowance;
 function mint(address a,uint n) external {balanceOf[a]+=n;}
 function approve(address a,uint n) external returns(bool){allowance[msg.sender][a]=n;return true;}
 function transfer(address to,uint n) public returns(bool){balanceOf[msg.sender]-=n;balanceOf[to]+=n;return true;}
 function transferFrom(address from,address to,uint n) external returns(bool){
   allowance[from][msg.sender]-=n;balanceOf[from]-=n;balanceOf[to]+=n;return true;
 }
}`
async function main(){
 const runtime=JSON.parse(fs.readFileSync(process.argv[2])).result
 assert.equal(crypto.createHash('sha256').update(Buffer.from(runtime.slice(2),'hex')).digest('hex'),'5924a455f3ffceaa330ce4400d4f0f16795bd3970790116471687536523be40d')
 assert.match(await p.send('web3_clientVersion',[]),/anvil/i)
 assert.equal((await p.getNetwork()).chainId,99801)
 assert.equal(await p.getCode(book),'0x')
 const [maker,buyer]=await p.listAccounts()
 const token=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{'T.sol':{content}},settings:{outputSelection:{'*':{'*':['abi','evm.deployedBytecode']}}}}))).contracts['T.sol'].Token
 for(const addr of [A,B])await p.send('anvil_setCode',[addr,'0x'+token.evm.deployedBytecode.object])
 await p.send('anvil_setCode',[book,runtime])
 await p.send('anvil_setStorageAt',[book,'0x0',E.utils.hexZeroPad('0x01',32)])
 const a=new E.Contract(A,token.abi,p.getSigner()),b=a.attach(B)
 await a.mint(maker,E.constants.WeiPerEther.mul(2))
 await b.mint(buyer,100000000)
 const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']})
 try{
 const page=await browser.newPage({viewport:{width:390,height:850}})
 page.setDefaultTimeout(6000)
 const errors=[],sent=[]
 page.on('pageerror',e=>errors.push(e))
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,120))})
 await page.exposeFunction('localRpc',async(method,params)=>{
   if(method==='eth_sendTransaction'){
     sent.push(params[0])
     assert.equal(params[0].chainId,'0x185d9')
     assert.equal(params[0].value,'0x0')
     assert([book,A,B].includes(params[0].to))
     params[0].gas='0x100000'
   }
   return p.send(method,params)
 })
 await page.addInitScript(account=>{
   window.account=account
   window.chain='0x185d9'
   window.ethereum={on(){},removeListener(){},request:async({method,params})=>{
     if(method==='eth_chainId')return window.chain
     if(['eth_requestAccounts','eth_accounts'].includes(method))return [window.account]
     if(method==='eth_sendTransaction')return window.localRpc(method,params)
     throw Error(method)
   }}
   window.fetch=async(url,{body})=>{
     const {method,params,id}=JSON.parse(body)
     if(!method||method==='eth_getBlockByNumber'||url.includes('rpc.elysium')&&!url.includes('testnet'))return {ok:false,status:503}
     if(method==='eth_getCode'&&window.timeoutOnce){
       window.timeoutOnce=false
       throw new DOMException('Timed out','AbortError')
     }
     const result=await window.localRpc(method,params)
     return {ok:true,json:async()=>({id,result,jsonrpc:'2.0'})}
   }
 },maker)
 await page.goto(pathToFileURL(__dirname+'/index.html').href)
 const click=id=>page.click('#'+id)
 const ready=()=>page.locator('#sellReview:enabled').waitFor()
 const submit=async id=>{
   await click(id)
   await click('signTrade');await click('txConfirm');await click('txCancel')
   await page.locator('#tradeHistory p:first-child').filter({hasText:'Confirmed'}).waitFor()
   await ready()
 }
 try{
 await click('monitorBtn');await click('tradeTab');await click('connect');await ready()
 await page.evaluate(()=>window.timeoutOnce=true)
 await click('syncBook');await ready()
 assert.equal(await page.evaluate(()=>window.timeoutOnce),false)
 assert.equal(await page.innerText('#tradeA'),'2.00')
 await page.fill('#sellAmount','1');await page.fill('#sellPrice','50')
 await click('sellReview')
 await page.evaluate(()=>window.chain='0x1863d')
 await click('signTrade')
 await page.getByText('Switch to Elysium Testnet.').waitFor()
 assert.equal(sent.length,0)
 await page.evaluate(()=>window.chain='0x185d9')
 await submit('sellReview')
 assert.equal(sent.length,1)
 assert((await a.allowance(maker,book)).eq(E.constants.WeiPerEther))
 await submit('sellReview')
 assert((await a.balanceOf(book)).eq(E.constants.WeiPerEther))
 async function switchTo(who){
   await click('accountMenu');await click('unlink');await page.evaluate(w=>window.account=w,who);await click('connect');await ready()
 }
 await switchTo(buyer)
 await page.click('#chainOrders button')
 await page.fill('#buyAmount','0.5')
 await submit('buyReview')
 assert.equal(+(await b.allowance(buyer,book)),25000000)
 await submit('buyReview')
 assert.equal(+(await b.balanceOf(maker)),24925000)
 assert.equal(+(await b.balanceOf('0x01de545e8fea5ecaab78ec2c09e6d98117f7687d')),75000)
 assert((await a.balanceOf(buyer)).eq(E.constants.WeiPerEther.div(2)))
 await switchTo(maker)
 await page.click('#chainOrders button')
 await click('signTrade');await click('txConfirm');await click('txCancel');await ready()
 assert((await a.balanceOf(book)).isZero())
 assert((await a.balanceOf(maker)).eq(E.utils.parseEther('1.5')))
 assert.equal(sent.length,5)
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.selectOption('#netSelect','mainnet')
 assert(await page.isHidden('#trading'))
 assert.equal(await page.textContent('#tradeHistory'),'')
 assert.deepEqual(errors,[])
 console.log('PASS: wrong chain, exact approvals, create, partial fill, fee, refund, environment isolation')
 }catch(e){console.log((await page.innerText('#monitor')).slice(-1700));throw e}
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
