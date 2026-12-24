'use strict'
// Capture public, already-finalized V4 history for the existing offline test suite.
// The replay clock and historical tags exist only in these ephemeral test inputs.
const fs=require('node:fs'),assert=require('node:assert/strict')
const C=require('../../multi/registry'),V=require('../../vault/manifest.cjs')
const S=require('../../vault/snapshot.cjs'),pin=require('../../vault/forge-build.json')
const origin='https://balanca-automation-preview.julenosinger.workers.dev'
const address='0x5a43058c5508e2A9196b28bA0919aC8470d9f4e8'
const chain=C.get('testnet'),head=37512000
const hex=n=>'0x'+n.toString(16)
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const retry=async fn=>{
 for(let i=0;;i++)try{return await fn()}catch(e){
  if(i===4)throw e
  await wait(750*2**i)
 }
}
let id=0
async function query(method,params=[]){
 assert(/^eth_(chainId|getBlockByNumber|getTransactionByHash|getTransactionReceipt|getCode|call|getLogs)$/.test(method))
 const q={jsonrpc:'2.0',id:++id,method,params}
 return retry(async()=>{
  const res=await fetch('https://testnet-rpc.elysium.kinetiq.xyz',{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),body:JSON.stringify(q)})
  assert(res.ok,method+' HTTP '+res.status)
  const r=await res.json()
  assert(r.id===q.id&&!r.error&&r.result!=null,method+' RPC '+r.error?.code)
  return r
 })
}
async function run(){
 const manifest=await retry(async()=>{
  const response=await fetch(origin+'/api/protocol?network=testnet&address='+address,{redirect:'error',signal:AbortSignal.timeout(18000)})
  assert(response.ok,'Manifest HTTP '+response.status)
  const {manifest}=await response.json()
  assert.equal(manifest?.contracts?.[0].address,address)
  return manifest
 })
 await V.validate(manifest,chain,pin)
 const final=await query('eth_getBlockByNumber',['finalized',false])
 assert(Number(final.result.number)>=head)
 const rows=[],cache=new Map()
 let queue=Promise.resolve()
 const rpc=(method,params=[])=>{
  const key=JSON.stringify([method,params])
  if(cache.has(key))return cache.get(key)
  const p=queue.then(async()=>{
   await wait(115)
   const args=params.slice()
   if(method==='eth_getBlockByNumber'){
    if(args[0]==='latest')args[0]=hex(head)
    if(args[0]==='finalized')args[0]=hex(head-200)
   }
   const r=await query(method,args)
   rows.push([{method,params,id:r.id,jsonrpc:'2.0'},r])
   return r.result
  })
  queue=p.catch(()=>{})
  cache.set(key,p)
  return p
 }
 const block=await rpc('eth_getBlockByNumber',['latest',false])
 const now=Date.now
 Date.now=()=>Number(block.timestamp)*1000
 try{
  const session=await S.snapshot({...C,rpc:()=>rpc},chain,new AbortController().signal,manifest,pin,()=>{})
  const contracts=await V.verify(manifest,chain,session.call,pin,session.block)
  const summary=await V.inspect(contracts,session.block,session.call)
  assert.equal(summary.paused,true)
  await Promise.all(cache.values())
  session.close()
 }finally{Date.now=now}
 assert.equal((await query('eth_getBlockByNumber',[hex(head),false])).result.hash,block.hash)
 console.log('Historical V4 replay only',head,block.hash,'reads',rows.length)
 fs.writeFileSync(process.env.BALANCA_MANIFEST,JSON.stringify(manifest),{flag:'wx'})
 fs.writeFileSync(process.env.RPC_CAPTURE,JSON.stringify(rows),{flag:'wx'})
}
run().catch(e=>{console.error(e.name,e.message.slice(0,160),e.stack.split('\n').slice(1,5));process.exitCode=1})
