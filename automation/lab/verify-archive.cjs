'use strict'
// Public archive cross-check. Chain reads only. No quote, account import,
// signing, journal construction, deploy or live fee grant. No raw RPC logs.
const E=require('../../vault/node_modules/ethers')
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const {setTimeout:wait}=require('node:timers/promises')
const sha=b=>createHash('sha256').update(b).digest('hex')
const check=ok=>{if(!ok)throw Error('MISMATCH')}
function read(file,pin){
 const b=fs.readFileSync(path.resolve(__dirname,'../..',file))
 check(sha(b)===pin)
 return JSON.parse(b)
}
const data=read('reports/prommx-2312/FINALIZED-SAMPLE.json','a21fff8601fc9aa6a04e9c3b2ad36390b1ca788a80bfe155a5a193600261ea1f')
const cfg=read('automation/live239/release.json','5459af562dac78def6b5628dfcae677ed56ee48b1e1e1840d576cc9249278335')
const site=read('reports/prommx-2312a/ACTIVATION.json','654fadbebe86317bba4d2c410d203b66c1d21e04625302f31835f1c4b3b75021')
const urls=['https://elysium-rpc.publicnode.com','https://elysium.drpc.org']
const allow=['eth_chainId','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getBlockByNumber','eth_getCode']
const fetchOpts=()=>({redirect:'error',signal:AbortSignal.timeout(6800)})
const same=(a,b)=>E.getAddress(a)===E.getAddress(b)
async function source(url,index){
 let id=0,what='BEGIN',reason='INVALID',matched=0,code=0
 async function rpc(method,params){
  what=method;check(allow.includes(method));await wait(1100)
  reason='TRANSPORT'
  const r=await fetch(url,{...fetchOpts(),method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({jsonrpc:'2.0',method,id:++id,params})})
  reason='HTTP_'+r.status;check(r.ok)
  reason='BAD_ENVELOPE'
  const v=await r.json()
  check(v.id===id&&v.jsonrpc==='2.0')
  reason=v.error?'RPC_ERROR':'MISSING'
  check(!v.error&&v.result!=null)
  reason='MISMATCH'
  return v.result
 }
 try{
  check(BigInt(await rpc('eth_chainId',[]))===99901n)
  const archive=await rpc('eth_getBlockByNumber',[E.toQuantity(data.number),false])
  check(archive.hash===data.hash&&Number(archive.number)===data.number)
  for(const x of data.records){
   const r=await rpc('eth_getTransactionReceipt',[x.hash])
   check(r.transactionHash===x.hash&&r.blockHash===x.blockHash&&Number(r.blockNumber)===x.block&&
     BigInt(r.status)===1n&&BigInt(r.gasUsed)===BigInt(x.gas)&&BigInt(r.effectiveGasPrice)===BigInt(x.price)&&
     BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice)===BigInt(x.cost)&&same(r.from,cfg.executor)&&
     same(r.to,x.kind==='unwrap'?cfg.tokens[0]:cfg.router))
   const tx=await rpc('eth_getTransactionByHash',[x.hash])
   check(tx.hash===x.hash&&tx.blockHash===x.blockHash&&Number(tx.blockNumber)===x.block&&
     same(tx.from,r.from)&&same(tx.to,r.to)&&BigInt(tx.value)===0n&&BigInt(tx.chainId)===99901n&&
     Number(tx.nonce)===x.nonce&&BigInt(tx.gas)===BigInt(x.limit)&&BigInt(tx.maxFeePerGas)===BigInt(x.maxFee))
   matched++
  }
  // Fixed public checkpoint previously observed independently via gas-input.
  const tag=E.toQuantity(33702626),block=async()=>await rpc('eth_getBlockByNumber',[tag,false])
  const h=await block()
  check(Number(h.number)===33702626&&E.isHexString(h.hash,32))
  for(const [k,pin] of Object.entries({...cfg.expected,router:cfg.codeHash,implementation:cfg.implementationHash})){
    const bytes=await rpc('eth_getCode',[cfg[k],tag])
    check(E.keccak256(bytes)===pin);code++
  }
  check((await block()).hash===h.hash&&code===5&&matched===12)
  reason='MATCH'
  return h.hash
 }finally{
   console.log('ARCHIVE_RPC',index,'READS',id,'TX_RECEIPT_PAIRS',matched,'CODE',code,what,reason)
 }
}
async function roots(){
 let pass=0
 for(const {name} of [...site.protected,{name:'prommx-2312a-preview'}]){
   check(/^prommx-(?:swap|23[0-9a-c]+-preview)$/.test(name))
   await wait(1000)
   let reason='TRANSPORT'
   try{
    const r=await fetch('https://'+name+'.julenosinger.workers.dev/',fetchOpts())
    reason='HTTP_'+r.status;check(r.status===200)
    reason='NOT_HTML';check(r.headers.get('content-type')?.includes('text/html'))
    const b=Buffer.from(await r.arrayBuffer())
    check(b.length>256&&/<html[ >]/i.test(b.toString()))
    pass++;console.log('HTML_ONLY',name,sha(b))
   }catch{console.log('HTML_ONLY',name,reason)}
 }
 check(pass===8)
}
async function main(){
 const [a,b,sites]=await Promise.allSettled([...urls.map(source),roots()])
 const ok=a.status==='fulfilled'&&b.status==='fulfilled'&&a.value===b.value
 console.log('ARCHIVE_AGREE',ok,'HTML_8',sites.status==='fulfilled','CURRENT_SETTLEMENT=false CERTIFIED=0')
 if(!ok||sites.status!=='fulfilled')process.exitCode=1
}
main().catch(()=>{console.log('ARCHIVE_BLOCKED');process.exitCode=1})
