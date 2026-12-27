import {keccak256} from '../../vault/node_modules/ethers/lib.esm/index.js'
import {check,p,a,same} from './envelope.mjs'
const urls=['https://rpc.elysium.kinetiq.xyz','https://elysium-rpc.publicnode.com']
// Serialize requests per endpoint. This gateway throttles individual batch members.
function client(url){
 let seq=0,queued=[],scheduled=false,tail=Promise.resolve(),next=0
 const label=url===urls[0]?'KINETIQ':'PUBLICNODE'
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 async function send(rows){
  for(let attempt=0;attempt<2;attempt++){
   if(next>Date.now())await wait(next-Date.now())
   next=Date.now()+(label==='KINETIQ'?245:115)
   const batch=rows.map(x=>x.body)
   const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(batch.length===1?batch[0]:batch),credentials:'omit',redirect:'error',signal:AbortSignal.timeout(9000)})
   if(!attempt&&[429,502,503,504].includes(response.status)){
    await response.body?.cancel()
    await wait(1250)
    continue
   }
   check(response.ok,'RPC_'+label+'_'+response.status)
   const results=[].concat(await response.json())
   check(results.length===rows.length,'RPC_'+label+'_COUNT')
   const first=results[0]
   if(first?.error&&([-32005,-32016,429].includes(first.error.code)||/rate limit|too many requests/i.test(first.error.message))){
    if(!attempt){await wait(1500);continue}
    throw Error('RPC_'+label+'_429')
   }
   const values=batch.map(({id,method})=>{
    const row=results.find(item=>item.id===id)
    check(row?.jsonrpc==='2.0'&&!row.error&&'result' in row,'RPC_'+label+'_'+method+(row?.error?.code?'_'+Math.abs(row.error.code):''))
    return row.result
   })
   rows.forEach((r,i)=>r.resolve(values[i]))
   return
  }
 }
 return (method,...params)=>new Promise((resolve,reject)=>{
  queued.push({body:{jsonrpc:'2.0',method,id:++seq,params},resolve,reject})
  if(!scheduled){
   scheduled=true
   queueMicrotask(()=>{
    scheduled=false
    while(queued.length){
     const group=queued.splice(0,1)
     tail=tail.then(()=>send(group)).catch(err=>group.forEach(q=>q.reject(err)))
    }
   })
  }
 })
}

// Pinned to one already included creation. No connection to wallet providers.
export const hash='0x1261fa46326b1e589a8f63c2a988e38ca8662b5af3b8dff69776d2397e7cc397'
const blockHash='0xc9030f6a38f67b5ae7ba417af3cd382dbcbf9824dbe117e78f4e44358b3a78dd'
const height=32100020
async function verify(url){
 const call=client(url)
 const [chain,receipt,tx]=await Promise.all([call('eth_chainId'),call('eth_getTransactionReceipt',hash),call('eth_getTransactionByHash',hash)])
 check(Number(chain)===p.chain&&tx?.hash===hash&&receipt?.transactionHash===hash&&receipt.status==='0x1'&&
  tx.to===null&&receipt.to===null&&same(receipt.contractAddress,p.address)&&same(receipt.from,p.from)&&same(tx.from,p.from),'RECEIPT')
 check(tx.type==='0x2'&&Number(tx.chainId)===p.chain&&Number(tx.nonce)===20&&BigInt(tx.value)===0n&&
  Number(tx.gas)===4905467&&Number(tx.maxFeePerGas)===716100000&&Number(tx.maxPriorityFeePerGas)===1000000&&
  tx.input===a.creation&&keccak256(tx.input)===p.creationHash&&(!tx.accessList||tx.accessList.length===0),'TX')
 check(Number(receipt.gasUsed)===3243400&&Number(receipt.effectiveGasPrice)===501200000&&receipt.logs.length===0,'GAS')
 check(Number(tx.blockNumber)===height&&Number(receipt.blockNumber)===height&&receipt.blockHash===blockHash&&tx.blockHash===blockHash,'REORG')
 const block=await call('eth_getBlockByNumber',receipt.blockNumber,false)
 check(block.hash===blockHash&&block.transactions[Number(receipt.transactionIndex)]===hash,'BLOCK')
 const head=await call('eth_getBlockByNumber','latest',false)
 check(head?.hash&&Number(head.number)>=height&&Math.abs(Number(head.timestamp)*1000-Date.now())<45000,'STALE')
 for(const [addr,expected] of [[p.address,p.runtime],[p.implementation,p.implementationHash],[p.pool,p.expected.amm]]){
  check(keccak256(await call('eth_getCode',addr,head.number))===expected,'CODE')
 }
 const final=await call('eth_getBlockByNumber','finalized',false)
 check(final?.hash&&Number.isSafeInteger(Number(final.number))&&Number(final.number)<=Number(head.number)&&
  (await call('eth_getBlockByNumber',head.number,false))?.hash===head.hash,'REORG')
 return Number(final.number)
}
export async function read(){
 const heights=await Promise.all(urls.map(verify))
 return {hash,blockHash,height,heights,finalized:Math.min(...heights)>=height,at:Date.now()}
}
