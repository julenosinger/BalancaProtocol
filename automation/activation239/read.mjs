import {keccak256,toQuantity} from '../../vault/node_modules/ethers/lib.esm/index.js'
import {check,p,a,same,envelope,verifyTx} from './envelope.mjs'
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
async function preflight(call,tag){
 const tx=envelope(),block=await call('eth_getBlockByNumber',tag,false)
 check(block?.number===tag&&block.hash&&Math.abs(Number(block.timestamp)*1000-Date.now())<=30000,'STALE')
 check(BigInt(block.baseFeePerGas)<=BigInt(p.maxFeePerGas),'GAS')
 const code=(addr)=>call('eth_getCode',addr,tag)
 const [from,router,trader]=await Promise.all([p.from,p.address,p.implementation].map(code))
 check(router==='0x'&&trader==='0x','EXISTS')
 check(from==='0x','ACCOUNT')
 const hashes=await Promise.all([p.pool,a.mandate,a.proofs].map(async addr=>keccak256(await code(addr))))
 check(hashes.every((h,i)=>h===p.expected[['amm','mandate','proofs'][i]]),'V5')
 const [n,m,funds]=await Promise.all([p.address,p.implementation].map(addr=>call('eth_getTransactionCount',addr,tag)).concat(call('eth_getBalance',p.from,tag)))
 check(BigInt(n)===0n&&BigInt(m)===0n,'EXISTS')
 check(BigInt(funds)>=BigInt(p.cap),'FUNDS')
 const [run,impl,estimate]=await Promise.all([call('eth_call',tx,tag),call('eth_call',{from:p.address,data:a.adapterCreation+a.constructorArgs.slice(2),value:'0x0'},tag),call('eth_estimateGas',tx)])
 check(keccak256(run)===p.runtime&&keccak256(impl)===p.implementationHash,'RUNTIME')
 check(BigInt(estimate)>0n&&BigInt(estimate)<=BigInt(p.gasLimit),'GAS')
 const [nonce,pending,again]=await Promise.all([call('eth_getTransactionCount',p.from,'latest'),
  call('eth_getTransactionCount',p.from,'pending'),call('eth_getBlockByNumber',tag,false)])
 check(Number(nonce)===p.nonce&&Number(pending)===p.nonce,'NONCE')
 check(again?.hash===block.hash,'REORG')
 return {block:block.hash,estimate:Number(estimate),balance:funds}
}
async function receipt(call,hash){
 const [r,tx]=await Promise.all([call('eth_getTransactionReceipt',hash),call('eth_getTransactionByHash',hash)])
 if(tx)verifyTx(tx,hash)
 if(!r||!tx)return null
 check(r.status==='0x1','REVERTED')
 check(r.transactionHash===hash&&r.blockHash===tx.blockHash&&tx.blockNumber===r.blockNumber&&r.to===null&&same(r.from,p.from)&&
  same(r.contractAddress,p.address)&&BigInt(r.gasUsed)<=BigInt(p.gasLimit)&&BigInt(r.effectiveGasPrice)<=BigInt(p.maxFeePerGas),'RECEIPT')
 const [b,f]=await Promise.all([r.blockNumber,'finalized'].map(n=>call('eth_getBlockByNumber',n,false)))
 check(b?.hash===r.blockHash&&b.transactions[Number(r.transactionIndex)]===hash,'REORG')
 const [router,impl]=await Promise.all([p.address,p.implementation].map(addr=>call('eth_getCode',addr,r.blockNumber)))
 check(keccak256(router)===p.runtime&&keccak256(impl)===p.implementationHash,'RUNTIME')
 return {height:Number(r.blockNumber),block:r.blockHash,gas:Number(r.gasUsed),cost:String(BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice)),
  finalized:!!f&&BigInt(f.number)>=BigInt(r.blockNumber)}
}
export async function inspect(hash){
 const calls=urls.map(client)
 const both=fn=>Promise.all(calls.map(fn))
 const heads=await both(call=>Promise.all([call('eth_chainId'),call('eth_blockNumber')]))
 check(heads.every(([n])=>Number(n)===p.chain),'CHAIN')
 if(hash){
  check(/^0x[0-9a-f]{64}$/.test(hash),'HASH')
  const [r,s]=await both(call=>receipt(call,hash))
  if(!r||!s)return {state:'PENDING'}
  check(r.block===s.block&&r.height===s.height&&r.gas===s.gas&&r.cost===s.cost,'REORG')
  return {...r,finalized:r.finalized&&s.finalized,state:r.finalized&&s.finalized?'FINALIZED':'INCLUDED'}
 }
 const height=Math.min(...heads.map(a=>Number(a[1])))
 const [x,y]=await both(call=>preflight(call,toQuantity(height)))
 check(x.block===y.block&&BigInt(x.balance)===BigInt(y.balance),'REORG')
 return {state:'READY',height,block:x.block,estimate:Math.max(x.estimate,y.estimate),hash:p.creationHash,at:Date.now()}
}
