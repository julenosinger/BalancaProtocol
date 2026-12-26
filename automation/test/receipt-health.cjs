'use strict'
// Independent, read-only cross-check of the eight public deployment receipts.
// Never trust a redirection supplied by an explorer or a client.
const assert=require('node:assert/strict')
const {hashes,history}=require('../v5/testnet-history233.json')
const {receiptURL}=require('../../worker/explorer234.cjs')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const read=async(i,kind)=>{
 const hash=hashes[i],preview=kind==='preview'
 const url=preview?'https://prommx-237-preview.julenosinger.workers.dev/api/v5/fee-receipt?network=testnet&hash='+hash:receiptURL('testnet',hash)
 const r=await fetch(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(12000),redirect:'manual'})
 const body=await r.json().catch(()=>null),x=preview?body:body?.result
 const meta={step:i+1,kind,http:r.status,retry:r.headers.get('retry-after'),type:typeof x,
  resultStatus:body?.status,message:String(body?.message??body?.error??'').slice(0,90)}
 if(typeof x==='string')meta.result=x.slice(0,110)
 if(x&&typeof x==='object'){
  meta.hash=x.transactionHash===hash
  meta.block=/^0x[0-9a-f]{64}$/i.test(x.blockHash)
  for(const k of ['transactionIndex','blockNumber','gasUsed','effectiveGasPrice','status'])meta[k]=String(x[k]).slice(0,68)
 }
 console.log('auditReceipt',JSON.stringify(meta))
 return r.ok&&meta.hash&&meta.block&&['transactionIndex','blockNumber','gasUsed','effectiveGasPrice','status'].every(k=>/^0x[0-9a-f]{1,64}$/i.test(meta[k]))&&
  BigInt(x.gasUsed)===BigInt(history[i].bill.used)&&BigInt(x.effectiveGasPrice)===BigInt(history[i].bill.effectiveWei)&&BigInt(x.status)===1n
}
;(async()=>{
 assert.equal(hashes.length,8)
 for(const kind of ['explorer','preview']){
  for(let i=0;i<8;i++){
   const ok=await read(i,kind)
   if(!ok){
    await wait(7400)
    assert(await read(i,kind),'missing or invalid receipt '+kind+' '+(i+1))
   }
   await wait(1250)
  }
 }
})().catch(e=>{console.error(e.message);process.exitCode=1})
