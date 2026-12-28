'use strict'
// Public RPC only. No wallet provider, transaction or signing method.
const fs=require('node:fs'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers'),{chromium}=require('playwright')
const c=require('../live239/release.json')
const owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const data='0x7ecebe0000000000000000000000000001de545e8fea5ecaab78ec2c09e6d98117f7687d'
const abi=['function nonces(address) view returns(uint256)']
assert.equal(new E.Interface(abi).encodeFunctionData('nonces',[owner]),data)
assert.equal(E.version,'6.16.0')
const calls=[],results=[],wait=n=>new Promise(r=>setTimeout(r,n))
const read=(method,params,id=1)=>({method,params,id,jsonrpc:'2.0'})
const call=(tag,i=1,d=data)=>read('eth_call',[{to:c.router,data:d},tag],i)
async function rpc(url,request,label){
 const row={url,label,request,at:new Date().toISOString()}
 calls.push(row)
 try{
  const r=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5500),headers:{'Content-Type':'application/json'},body:JSON.stringify(request)})
  row.status=r.status;row.retry=r.headers.get('retry-after');row.body=await r.text()
  const obj=JSON.parse(row.body)
  if(!r.ok||!(Array.isArray(request)?Array.isArray(obj)&&obj.length===request.length&&request.every(q=>obj.filter(a=>a.id===q.id&&a.result!=null&&!a.error).length===1):obj.id===request.id&&obj.result!=null&&!obj.error))throw Error(JSON.stringify(Array.isArray(obj)?obj.find(a=>a.error)||obj[0]:obj).slice(0,240))
  row.ok=true
  return Array.isArray(request)?request.map(q=>obj.find(a=>a.id===q.id).result):obj.result
 }catch(e){row.error=e.message.slice(0,240);console.log('READ_FAIL',url,label,row.status,row.retry,row.error);return null}
 finally{await wait(220)}
}
async function probe(url){
 const chain=await rpc(url,read('eth_chainId',[]),'chain')
 const block=t=>rpc(url,read('eth_getBlockByNumber',[t,false]),'block '+t)
 const head=await block('latest'),final=await block('finalized')
 if(!chain||!head||!final)return
 assert.equal(Number(chain),99901)
 const row={url,head:head.number,final:final.number,tests:[]};results.push(row)
 for(const tag of ['latest',head.number,'finalized',final.number]){
  const code=await rpc(url,read('eth_getCode',[c.router,tag]),'code '+tag)
  const hash=code&&E.keccak256(code)
  const raw=await rpc(url,call(tag),'nonce '+tag)
  const batch=await rpc(url,[call(tag),read('eth_chainId',[],2)],'pair '+tag)
  const value=x=>x&&/^0x[0-9a-f]{64}$/i.test(x)?BigInt(x).toString():null
  const item={tag,hash,nonce:value(raw),pair:value(batch?.[0])}
  row.tests.push(item);console.log('NONCE',url,JSON.stringify(item))
  if(hash)assert.equal(hash,c.codeHash)
 }
 const other=new E.Interface(abi)
 for(const addr of [c.executor,E.ZeroAddress]){
  const raw=await rpc(url,call(head.number,1,other.encodeFunctionData('nonces',[addr])),'control '+addr)
  console.log('CONTROL',url,addr,raw)
 }
 for(const n of [12,16]){
  const batch=await rpc(url,Array.from({length:n},(_,i)=>i===0?call(head.number):read('eth_chainId',[],i+1)),'mixed '+n)
  console.log('MIXED',url,n,batch?.[0])
 }
 const after=await block(head.number)
 console.log('PIN',url,head.number,head.hash,after?.hash===head.hash)
 assert.equal(after?.hash,head.hash)
}
async function run(){
 await Promise.all(c.rpc.map(probe))
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true})
 try{
 const page=await browser.newPage()
 await page.route('https://prommx-2311c-preview.julenosinger.workers.dev/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}))
 await page.goto('https://prommx-2311c-preview.julenosinger.workers.dev/')
 await page.addScriptTag({path:'vault/node_modules/ethers/dist/ethers.umd.min.js'})
 for(const url of c.rpc){
  const rows=await page.evaluate(async({url,owner,c,abi})=>{
   const E=window.ethers,rows=[]
   for(const n of [1,16]){
    const row={version:E.version,url,n,debug:[]};rows.push(row)
    const req=new E.FetchRequest(url);req.timeout=5500
    const p=new E.JsonRpcProvider(req,c.chain,{cacheTimeout:-1,batchMaxCount:n})
    p.on('debug',e=>row.debug.push(JSON.stringify(e,(k,v)=>typeof v==='bigint'?String(v):v)))
    try{
     const b=await p.getBlock('latest');row.block=b.number
     const [nonce,code,chain]=await Promise.all([new E.Contract(c.router,abi,p).nonces(owner,{blockTag:b.number}),p.getCode(c.router,b.number),p.send('eth_chainId',[]),...Array.from({length:n===16?12:0},()=>p.send('eth_chainId',[]))])
     row.nonce=String(nonce);row.hash=E.keccak256(code);row.chain=Number(chain);row.canonical=(await p.getBlock(b.number)).hash===b.hash
    }catch(e){row.error=[e.code,e.shortMessage,e.info?.error?.message]}finally{p.destroy()}
    await new Promise(r=>setTimeout(r,350))
   }
   return rows
  },{url,owner,c,abi})
  for(const {debug,...row} of rows)console.log('BROWSER',JSON.stringify(row))
  calls.push(...rows)
 }
 }finally{await browser.close()}
 assert.equal(results.length,2)
 for(const r of results)assert(r.tests.some(t=>t.hash===c.codeHash&&t.nonce!==null),'no verified nonce at '+r.url)
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.writeFileSync('rpc-matrix.json',JSON.stringify({commit:process.env.GITHUB_SHA,calls,results},null,2)))
