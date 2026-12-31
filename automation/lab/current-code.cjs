'use strict'
// Separate current-state verification. Do not resubmit the archive queries.
// Never follow a redirect, load JS, request an offer or connect a wallet.
const E=require('../../vault/node_modules/ethers')
const {createHash}=require('node:crypto')
const {setTimeout:wait}=require('node:timers/promises')
const fs=require('node:fs'),path=require('node:path')
const sha=b=>createHash('sha256').update(b).digest('hex')
const verify=(ok,code='INVALID')=>{if(!ok)throw Error(code)}
function read(name,pin){
 const b=fs.readFileSync(path.resolve(__dirname,'../..',name))
 verify(sha(b)===pin)
 return JSON.parse(b)
}
const cfg=read('automation/live239/release.json','5459af562dac78def6b5628dfcae677ed56ee48b1e1e1840d576cc9249278335')
const names=read('reports/prommx-2312a/ACTIVATION.json','654fadbebe86317bba4d2c410d203b66c1d21e04625302f31835f1c4b3b75021').protected.map(x=>x.name)
const urls=['https://elysium-rpc.publicnode.com','https://elysium.drpc.org']
const opts=()=>({redirect:'manual',signal:AbortSignal.timeout(9500)})
async function readSites(){
 let n=0
 for(const s of [...names,'prommx-2312a-preview']){
  verify(/^prommx-(?:swap|23[0-9a-c]+-preview)$/.test(s))
  await wait(1350)
  const url='https://'+s+'.julenosinger.workers.dev/'
  try{
   const r=await fetch(url,opts())
   if(r.status>=300&&r.status<400){
    const loc=new URL(r.headers.get('location')||'',url)
    const dest=names.concat(['prommx-2312a-preview']).find(k=>loc.origin==='https://'+k+'.julenosinger.workers.dev')
    console.log('HTML',s,r.status,dest||'OTHER','REDIRECT_NOT_FOLLOWED')
    await r.body?.cancel()
   }else if(r.status===200&&r.headers.get('content-type')?.includes('text/html')){
    const b=Buffer.from(await r.arrayBuffer())
    verify(b.length>256&&/<html[ >]/i.test(b.toString()))
    console.log('HTML',s,200,sha(b));n++
   }else{console.log('HTML',s,r.status,'NO_DOCUMENT');await r.body?.cancel()}
  }catch(e){
    const code=e.cause?.code
    console.log('HTML',s,['ENOTFOUND','ECONNRESET','EAI_AGAIN','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT','CERT_HAS_EXPIRED'].includes(code)?code:
      e.name==='TimeoutError'?'TIMEOUT':'OTHER')
  }
 }
 console.log('DIRECT_HTML_ONLY',n,8)
 return n
}
let seq=0
async function paired(method,params){
 verify(['eth_chainId','eth_getBlockByNumber','eth_getCode'].includes(method))
 await wait(1100)
 const result=await Promise.allSettled(urls.map(async(url,i)=>{
   const id=++seq
   const r=await fetch(url,{...opts(),method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',method,params,id})})
   if(!r.ok){console.log('HTTP',i,method,r.status);throw Error()}
   const j=await r.json()
   if(j.error){
     console.log('RPC',i,method,Number.isInteger(j.error.code)?j.error.code:'UNKNOWN')
     throw Error()
   }
   verify(j.id===id&&j.jsonrpc==='2.0'&&j.result!=null)
   return j.result
 }))
 verify(result.every(r=>r.status==='fulfilled'))
 return result.map(r=>r.value)
}
async function current(){
 verify((await paired('eth_chainId',[])).every(x=>BigInt(x)===99901n))
 const heads=await paired('eth_getBlockByNumber',['latest',false])
 const nums=heads.map(h=>Number(h.number))
 verify(nums.every(Number.isSafeInteger)&&Math.abs(nums[0]-nums[1])<=8)
 const n=Math.min(...nums),tag=E.toQuantity(n)
 const anchor=heads[nums.indexOf(n)].hash
 verify(n>33702626&&E.isHexString(anchor,32))
 async function confirm(){
  const x=await paired('eth_getBlockByNumber',[tag,false])
  verify(x.every(h=>Number(h.number)===n&&h.hash===anchor&&Math.abs(Date.now()-Number(h.timestamp)*1000)<30000))
 }
 await confirm()
 const pairs=Object.entries({...cfg.expected,router:cfg.codeHash,implementation:cfg.implementationHash})
 verify(pairs.length===5)
 for(const [k,pin] of pairs){
   const code=await paired('eth_getCode',[cfg[k],tag])
   verify(code.every(b=>E.keccak256(b)===pin))
   console.log('CURRENT_CODE',k,'2/2')
 }
 await confirm()
 console.log('PAIRED_BYTECODE',n,anchor,'5/5')
}
Promise.allSettled([current(),readSites()]).then(([state,pages])=>{
 console.log('CODE_MATCH',state.status==='fulfilled','HTML_200',pages.value??0,'CERTIFIED=0')
 if(state.status!=='fulfilled'||pages.value!==8)process.exitCode=1
}).catch(()=>{process.exitCode=1})
