'use strict'
// Exercise the existing public V5 proof service for the two approved
// adapter addresses. No wallet, intent, signature storage or transaction.
const c=require('./release.json'),p=require('./acceptance.json')
const {predict}=require('../../vault/intent239.cjs')
const reasons=require('../v5/failure235.cjs')
async function probe(j){
 const phase=Date.now()%60000
 if(phase>48500)await new Promise(resolve=>setTimeout(resolve,61500-phase))
 const start=Date.now(),buy=!!j,trader=predict(c.router,c.implementation,p.addresses[1+j])
 const payload={chain:c.chain,planHash:c.planHash,trader,buy,size:p.trade}
 const r=await fetch(c.source+'/api/v5/quote',{method:'POST',headers:{Origin:c.source,'Content-Type':'application/json'},redirect:'error',body:JSON.stringify(payload),signal:AbortSignal.timeout(21000)})
 const v=await r.json()
 const ok=r.ok&&v?.order?.trader===trader&&v.order.buy===buy&&String(v.order.size)===p.trade&&
  v.planHash===c.planHash&&v.chain===c.chain&&v.method==='swapAtomic'&&v.signatures?.length===4&&v.expires>Date.now()
 const code=reasons.code(v.error)||(['REQUEST_DENIED','NO_AUTHORIZED_QUORUM','INVALID_ATOMIC_REQUEST','CANDLE_ROLLOVER'].includes(v.error)?v.error:'UNCLASSIFIED')
 const f=reasons.failure(v)
 console.log('RESULT PROBE',JSON.stringify({buy,http:r.status,ms:Date.now()-start,ok,...(ok?{
  nonce:String(BigInt(v.order.nonce)),remaining:v.expires-Date.now(),maxIn:String(BigInt(v.order.maxIn)),minOut:String(BigInt(v.order.minOut))
 }:{reason:code,stage:f.stage,role:f.role})}))
 return ok
}
async function main(){const sale=await probe(0);if(!sale||!await probe(1))process.exitCode=1}
main().catch(()=>{console.log('RESULT UNAVAILABLE');process.exitCode=1})
