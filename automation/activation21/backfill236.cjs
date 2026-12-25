'use strict'
const {verify}=require('./finality236.cjs')
if(require.main===module){
 const key=process.argv[2]
 const n=require('../networks.cjs').profiles[key].network
 const url=key==='mainnet'?'https://elysium-rpc.publicnode.com':n.rpcURL
 const rows=JSON.parse(require('fs').readFileSync(0,'utf8'))
 let id=0
 const call=async(method,params)=>{
  const myId=++id
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),body:JSON.stringify({jsonrpc:'2.0',method,params,id:myId})})
  const x=await r.json()
  if(x.id!==myId||x.error||!r.ok)throw Error('RPC_UNAVAILABLE')
  return x.result
 }
 ;(async()=>{
  const ok=[]
  for(let i=0;i<rows.length;i+=4){
   for(let retry=0;retry<4;retry++){
    try{ok.push(...await verify(rows.slice(i,i+4),n.chain,call));break}
    catch{await new Promise(r=>setTimeout(r,1200*2**retry))}
   }
   await new Promise(r=>setTimeout(r,900))
  }
  console.log(JSON.stringify(ok))
 })()
}
