import {keccak256,toQuantity} from '../../vault/node_modules/ethers/lib.esm/index.js'
import {check,p,a,same,envelope,verifyTx} from './envelope.mjs'
const urls=['https://rpc.elysium.kinetiq.xyz','https://elysium-rpc.publicnode.com']
function client(url){
 let seq=0
 return async(method,...params)=>{
  const id=++seq
  const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json','cache-control':'no-store'},
   body:JSON.stringify({jsonrpc:'2.0',method,id,params}),redirect:'error',signal:AbortSignal.timeout(11000)})
  check(response.ok,'RPC')
  const row=await response.json()
  check(row.id===id&&row.jsonrpc==='2.0'&&!row.error&&'result' in row,'RPC_'+method)
  return row.result
 }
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
 const networks=await both(call=>call('eth_chainId'))
 check(networks.every(n=>Number(n)===p.chain),'CHAIN')
 if(hash){
  check(/^0x[0-9a-f]{64}$/.test(hash),'HASH')
  const [r,s]=await both(call=>receipt(call,hash))
  if(!r||!s)return {state:'PENDING'}
  check(r.block===s.block&&r.height===s.height&&r.gas===s.gas&&r.cost===s.cost,'REORG')
  return {...r,finalized:r.finalized&&s.finalized,state:r.finalized&&s.finalized?'FINALIZED':'INCLUDED'}
 }
 const height=Math.min(...(await both(call=>call('eth_blockNumber'))).map(Number))
 const [x,y]=await both(call=>preflight(call,toQuantity(height)))
 check(x.block===y.block&&BigInt(x.balance)===BigInt(y.balance),'REORG')
 return {state:'READY',height,block:x.block,estimate:Math.max(x.estimate,y.estimate),hash:p.creationHash,at:Date.now()}
}
