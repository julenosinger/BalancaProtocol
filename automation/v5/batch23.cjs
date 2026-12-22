'use strict'
// Only for reads from the pinned public endpoint. No wallet send enters this queue.
const safe=/^eth_(?:chainId|getBlockByNumber|getTransactionReceipt|getTransactionByHash|getTransactionCount|getCode|getStorageAt|getBalance|gasPrice|call|estimateGas)$/
function budget(fetchRows,sleep=ms=>new Promise(r=>setTimeout(r,ms))){
 let until=0
 return async function batch(q){
  if(!q.length||q.length>64||q.some(([m])=>!safe.test(m)))throw Error('BATCH_DENIED')
  const result=[]
  for(let i=0;i<q.length;i+=8){
   const rows=q.slice(i,i+8).map(([method,params],id)=>({id,method,params,jsonrpc:'2.0'}))
   for(let n=0;n<2;n++){
    if(until>Date.now())await sleep(until-Date.now())
    let answer
    try{answer=await fetchRows(rows)}
    catch(e){if(e.status===429)answer=[{error:{code:429}}];else throw Error('RPC_UNAVAILABLE')}
    until=Date.now()+420
    if(!Array.isArray(answer))throw Error('RPC_UNAVAILABLE')
    if(answer.some(x=>[429,-32017,-32005].includes(x.error?.code))){
     until=Date.now()+(n?4200:1600)
     if(n)throw Error('RPC_THROTTLED')
     continue
    }
    if(rows.length!==answer.length)throw Error('RPC_INCOMPLETE')
    for(const {id} of rows){
     const r=answer.find(x=>x.id===id)
     if(!r||r.error||!('result' in r))throw Error('RPC_REJECTED')
     result.push(r.result)
    }
    break
   }
  }
  return result
 }
}
module.exports={budget}
