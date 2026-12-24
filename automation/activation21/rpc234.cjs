'use strict'
// Read-only alternate for the congested Elysium Mainnet gateway. Never
// substitute this path for a user's wallet, finality quorum or signing input.
const {check}=require('../config.cjs')
const {profiles}=require('../networks.cjs')
const alternate='https://elysium-rpc.publicnode.com'
function gateway(network,request=fetch){
 const c=profiles[network]?.network
 check(c?.chain===99901||c?.chain===99801,'WRONG_CHAIN')
 const primary=c.chain===99901?alternate:c.rpcURL
 // Latched for this read only. A transport failure restarts the entire read
 // on the other endpoint, never a subset of a response or an identity check.
 return async function run(task){
  async function attempt(url){
   const send=async(target,body,signal,ms=8500)=>{
    const jobs=[].concat(body)
    check(target===c.rpcURL&&jobs.length>0&&jobs.length<=5&&jobs.every(x=>
     /^eth_(chainId|getBlockByNumber|getCode|getStorageAt|call|getTransactionByHash|getTransactionReceipt|getTransactionCount|getBalance|gasPrice)$/.test(x.method)),'RPC_DENIED')
    const r=await request(url,{method:'POST',headers:{'content-type':'application/json'},redirect:'manual',
     credentials:'omit',signal:AbortSignal.any([signal,AbortSignal.timeout(ms)]),body:JSON.stringify(body)})
    if(!r.ok||r.redirected)throw Object.assign(Error('RPC_UNAVAILABLE'),{status:r.status,retryAfter:r.headers.get('Retry-After')})
    const text=await r.text()
    check(text.length<800000,'RESPONSE_TOO_LARGE')
    return JSON.parse(text)
   }
   return task(send,url===alternate?'PublicNode':'Kinetiq')
  }
  try{return await attempt(primary)}
  catch(e){
   if(primary===c.rpcURL||!e.temporary||e.revertData||e.rpcCode||e.name==='AbortError')throw e
   return attempt(c.rpcURL)
  }
 }
}
module.exports={gateway}
