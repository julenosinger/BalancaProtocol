// Immutable transaction observed through both public endpoints, no signing.
import {JsonRpcProvider,keccak256,Contract,getAddress} from '../../vault/node_modules/ethers/lib.esm/index.js'
import {check,p,a,same,verifyTx,envelope} from './envelope.mjs'
const hash='0x1261fa46326b1e589a8f63c2a988e38ca8662b5af3b8dff69776d2397e7cc397'
import identity from './executor-99901.json' with {type:'json'}
import runtime from '../v5/runtime234.cjs'
const market=runtime.plans().mainnet
const gas=getAddress(identity.address)
check(identity.chain===99901&&identity.router===p.address&&!Object.values(market.roles).filter(v=>typeof v==='string').map(v=>v.toLowerCase()).includes(gas.toLowerCase())&&
 ![p.pool,p.address,p.implementation,a.mandate,a.proofs,...a.tokens,p.from].includes(gas),'ISOLATION')
const urls=['https://elysium-rpc.publicnode.com','https://rpc.elysium.kinetiq.xyz']
const clients=urls.map(url=>new JsonRpcProvider(url,p.chain,{batchMaxCount:1,cacheTimeout:-1}))
const raw=(rpc,m,...args)=>rpc.send(m,args)
const row=v=>JSON.stringify(v,(_,n)=>typeof n==='bigint'?n.toString():n)
async function inspect(rpc,index){
 const kind=new URL(urls[index]).host
 const tx=await raw(rpc,'eth_getTransactionByHash',hash)
 check(tx?.hash===hash,'MISSING')
 const receipt=await raw(rpc,'eth_getTransactionReceipt',hash)
 check(receipt?.transactionHash===hash,'RECEIPT')
 const tag=receipt.blockNumber,block=await raw(rpc,'eth_getBlockByNumber',tag,false)
 const final=await raw(rpc,'eth_getBlockByNumber','finalized',false)
 const envelopeFields=envelope()
 const changed=Object.keys(envelopeFields).filter(k=>k==='data'?tx.input!==envelopeFields[k]:k==='from'?!same(tx.from,p.from):tx[k]==null||BigInt(tx[k])!==BigInt(envelopeFields[k]))
 const report={chain:Number(tx.chainId),block:Number(tag),blockHash:block.hash,stamp:Number(block.timestamp),status:receipt.status,from:tx.from,
  to:tx.to,address:receipt.contractAddress,nonce:Number(tx.nonce),value:BigInt(tx.value),type:Number(tx.type),gas:Number(tx.gas),
  maxFee:Number(tx.maxFeePerGas),priority:Number(tx.maxPriorityFeePerGas),used:Number(receipt.gasUsed),effective:Number(receipt.effectiveGasPrice),
  cost:BigInt(receipt.gasUsed)*BigInt(receipt.effectiveGasPrice),creation:keccak256(tx.input),logs:receipt.logs.length,changed}
 console.log('TX239',kind,row(report),'finalized height',Number(final.number))
 check(Number(await raw(rpc,'eth_chainId'))===99901&&block.hash===receipt.blockHash&&block.hash===tx.blockHash&&tx.blockNumber===tag&&
  block.transactions[Number(receipt.transactionIndex)]===hash,'CANONICAL')
 check(same(receipt.from,p.from)&&receipt.to===null&&receipt.status==='0x1'&&same(receipt.contractAddress,p.address)&&report.logs===0,'RECEIPT')
 check(tx.to===null&&report.creation===p.creationHash&&report.nonce===20&&report.value===0n&&same(tx.from,p.from)&&report.chain===99901,'CREATION')
 const snapshot=async tag=>{
  const opts={blockTag:tag}
  const pool=new Contract(p.pool,['function ledger(address) view returns(uint128,uint128,uint128,uint128)','function paused() view returns(bool)','function revision() view returns(uint256)'],rpc)
  const mandate=new Contract(a.mandate,['function lastObservation() view returns(uint256)','function sequence() view returns(uint256)','function minMargin() view returns(uint128)'],rpc)
  const ledger=[]
  for(const token of a.tokens)ledger.push(Array.from(await pool.ledger(token,opts)))
  return {ledger,revision:await pool.revision(opts),paused:await pool.paused(opts),lastObservation:await mandate.lastObservation(opts),
   sequence:await mandate.sequence(opts),minMargin:await mandate.minMargin(opts)}
 }
 const head=await rpc.getBlock('latest'),opts={blockTag:head.number}
 const codes=[]
 for(const addr of [p.address,p.implementation,p.pool,a.mandate,a.proofs])codes.push(keccak256(await rpc.getCode(addr,head.number)))
 check(row(codes)===row([p.runtime,p.implementationHash,p.expected.amm,p.expected.mandate,p.expected.proofs]),'RUNTIME')
 const router=new Contract(p.address,a.abi,rpc),trader=new Contract(p.implementation,a.adapterAbi,rpc)
 check(same(await router.pool(opts),p.pool)&&same(await router.implementation(opts),p.implementation)&&
   same(await trader.factory(opts),p.address)&&same(await trader.pool(opts),p.pool),'LINKS')
 const current=await snapshot(head.number)
 const code=await rpc.getCode(gas,head.number)
 const balance=await rpc.getBalance(gas,head.number)
 const nonce=await rpc.getTransactionCount(gas,head.number)
 const pending=await rpc.getTransactionCount(gas,'pending')
 check(code==='0x','GAS_IDENTITY')
 console.log('EXECUTOR_READ239',kind,row({address:gas,chain:99901,balance,nonce,pending,height:head.number,code:false}))
 check((await rpc.getBlock(head.number)).hash===head.hash,'REORG')
 console.log('LINKED239',kind,head.number,row(current))
 let historical=false
 try{
  const before=await snapshot(Number(tag)-1),after=await snapshot(Number(tag))
  console.log('BEFORE_AFTER239',kind,row({before,after}))
  check(row(before)===row(after),'POOL_CHANGE')
  historical=true
 }catch(e){
  if(e.message==='POOL_CHANGE')throw e
  console.log('HISTORY_UNAVAILABLE',kind,e.code)
 }
 // Keep the original exact check intact. Fail closed on an unknown
 // discrepancy. Classify this one observed receipt separately, never as an
 // exact match and never as a template for new wallet requests.
 let exact=true
 try{verifyTx(tx,hash)}catch(e){if(e.message!=='CHANGED')throw e;exact=false}
 console.log('ORIGINAL_AUTHORIZATION239',kind,exact?'MATCH':'MISMATCH',changed)
 check(!exact&&row(changed)===row(['gas','maxFeePerGas','maxPriorityFeePerGas'])&&
  block.hash==='0xc9030f6a38f67b5ae7ba417af3cd382dbcbf9824dbe117e78f4e44358b3a78dd'&&report.block===32100020&&
  tx.input===a.creation&&tx.type==='0x2'&&(!tx.accessList||tx.accessList.length===0)&&report.gas===4905467&&
  report.maxFee===716100000&&report.priority===1000000&&report.used===3243400&&report.effective===501200000&&
  report.cost===1625592080000000n&&BigInt(report.gas)*BigInt(report.maxFee)<=BigInt(p.cap),'UNKNOWN_TRANSACTION')
 check(report.used<=Number(p.gasLimit)&&report.effective<=Number(p.maxFeePerGas)&&report.cost<=BigInt(p.cap),'CAP')
 check((await raw(rpc,'eth_getBlockByNumber',tag,false)).hash===block.hash,'REORG')
 return {report,current,historical,final:Number(final.number)>=Number(tag)}
}
try{
 const results=await Promise.allSettled(clients.map(inspect))
 for(const r of results)if(r.status==='rejected')console.log('CHECK_FAILURE239',r.reason.shortMessage||r.reason.message.slice(0,140))
 check(results.every(x=>x.status==='fulfilled'),'CHECKS')
 const [x,y]=results.map(r=>r.value)
 check(row(x.report)===row(y.report)&&row(x.current)===row(y.current),'DISAGREEMENT')
 check(x.final&&y.final,'FINALITY')
 console.log('CREATION_RECEIPT239',hash,row(x.report),x.final&&y.final?'FINALIZED':'AWAITING_FINALITY')
 console.log('AUTHORIZATION_FIELDS_MATCH=false AUTOMATIC_RELEASE=false')
}finally{clients.forEach(c=>c.destroy())}
