'use strict'
// One immutable transaction. Each fixed path at most once. No redirects,
// credentials, tokens, raw responses or payment/settlement requests.
const {receiptURL}=require('../../worker/explorer234.cjs')
const archive=require('../v5/testnet-history233.json')
const hash=archive.hashes[0],row=archive.history[0]
const urls={
 LEGACY:'https://testnet.elysium.kinetiq.xyz/api?module=proxy&action=eth_getTransactionReceipt&txhash='+hash,
 DEDICATED:receiptURL('testnet',hash),
 PREVIEW:'https://prommx-237-preview.julenosinger.workers.dev/api/v5/fee-receipt?network=testnet&hash='+hash,
 CHECKPOINT:'https://prommx-237-preview.julenosinger.workers.dev/api/activation?network=testnet'
}
function classify(kind,r,x){
 if(r.status>=300&&r.status<400)
  return r.headers.get('location')===urls.DEDICATED?'EXACT_MIGRATION':'UNKNOWN_REDIRECT'
 if(x===undefined)return 'NOT_JSON'
 if(kind==='CHECKPOINT'){
  const c=x?.authenticatedCheckpoint
  return r.ok&&c?.source==='Alchemy'&&c?.chain===99801&&c.scope==='HISTORICAL_ONLY'&&
   c.writes===0&&c.maySign===false&&Number(c.finalized?.number)>=archive.finalized.height?'FINALIZED':'UNAVAILABLE'
 }
 if(x?.error==='EXPLORER_UNAVAILABLE')return 'EXPLORER_UNAVAILABLE'
 if(x?.error==='INVALID_EVIDENCE')return 'INVALID_EVIDENCE'
 if(x?.error?.code===-32601)return 'UNSUPPORTED'
 if(x?.error)return 'RPC_ERROR'
 const v=kind==='PREVIEW'?x:x?.result
 if(!v)return 'NO_RESULT'
 try{
  if(!r.ok||v.transactionHash!==hash||v.blockHash!==row.hash||BigInt(v.blockNumber)!==BigInt(row.height)||
   BigInt(v.transactionIndex)!==BigInt(row.idx)||BigInt(v.gasUsed)!==BigInt(row.bill.used)||
   BigInt(v.status)!==1n||BigInt(v.effectiveGasPrice)!==BigInt(row.bill.effectiveWei))return 'CONFLICT'
  return 'MATCH'
 }catch{return 'BAD_FIELDS'}
}
async function run(){
 for(const [kind,url] of Object.entries(urls)){
  let status=0,tag='TRANSPORT',hint=false
  try{
   const r=await fetch(url,{headers:{accept:'application/json'},credentials:'omit',redirect:'manual',
    signal:AbortSignal.timeout(9000)})
   status=r.status
   hint=r.headers.has('retry-after')
   let x
   if(r.status>=300&&r.status<400||Number(r.headers.get('content-length'))>524288)await r.body?.cancel()
   else x=await r.json().catch(()=>undefined)
   tag=classify(kind,r,x)
   if([-32017,-32005,429].includes(x?.error?.code))tag='THROTTLED'
  }catch(e){if(e.name==='TimeoutError')tag='TIMEOUT'}
  console.log('FEE_ROUTE',kind,'HTTP='+status,tag,'HINT='+Number(hint))
  if(hint||[403,429].includes(status)||tag==='THROTTLED')break
  await new Promise(resolve=>setTimeout(resolve,1000))
 }
}
if(require.main===module)run().catch(()=>{console.log('FEE_ROUTE_STOP');process.exitCode=1})
