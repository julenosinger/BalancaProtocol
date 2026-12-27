'use strict'
// Only public chain reads. The input is two mined transaction hashes.
// No calldata or wallet signatures are written to the evidence file.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const E=require('../../vault/node_modules/ethers')
const {iface,erc,predict}=require('../../vault/intent239.cjs')
const v5=new E.Interface(require('../v5/compiler232.json').AtomicAMM.abi)
const c=require('./release.json'), p=require('./acceptance.json')
const hashes=process.argv.slice(2)
assert(hashes.length===2&&new Set(hashes).size===2&&hashes.every(x=>E.isHexString(x,32)))
const rpcs=[c.rpc[1],'https://elysium.drpc.org'].map(url=>new E.JsonRpcProvider(url,c.chain,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1}))
async function inspect(rpc,hash,j){
 const owner=p.addresses[j+1],buyer=!!j
 const [chain,receipt,tx,final]=await Promise.all([rpc.send('eth_chainId',[]),rpc.getTransactionReceipt(hash),rpc.getTransaction(hash),rpc.getBlock('finalized')])
 assert.equal(Number(chain),99901)
 assert.equal(receipt.status,1)
 assert.equal(receipt.hash,hash)
 assert.equal(receipt.from,c.executor)
 assert.equal(receipt.to,c.router)
 assert.equal(tx.chainId,99901n)
 assert.equal(tx.value,0n)
 assert.equal(tx.from,c.executor)
 assert.equal(tx.to,c.router)
 assert.equal(tx.nonce,j)
 assert.equal(tx.type,2)
 assert(tx.gasLimit<=1420000n&&tx.maxFeePerGas<=507000000n&&tx.gasLimit*tx.maxFeePerGas<=719940000000000n)
 assert(receipt.fee<=719940000000000n&&receipt.gasUsed<=tx.gasLimit)
 const h=receipt.blockNumber,b=await rpc.getBlock(h)
 assert(final.number>=h&&b.hash===receipt.blockHash&&tx.blockHash===b.hash&&b.transactions[receipt.index]===hash)
 function logs(addr,abi,ev){
  const topic=abi.getEvent(ev).topicHash
  return receipt.logs.filter(l=>l.address===addr&&!l.removed&&l.topics[0]===topic).map(l=>abi.parseLog(l).args)
 }
 function single(addr,abi,name){
  const items=logs(addr,abi,name)
  assert.equal(items.length,1)
  return items[0]
 }
 const fill=single(c.router,iface,'Settled'),swap=single(c.amm,v5,'Swap'),atomic=single(c.amm,v5,'AtomicTrade')
 assert(fill.id===swap[0]&&atomic.id===fill.id&&fill.owner===owner&&fill.executor===c.executor&&fill.nonce===0n)
 assert.equal(fill.trader,predict(c.router,c.implementation,owner))
 assert(swap[1]===fill.trader&&swap[2]===buyer&&swap[3]===2000000000000000n)
 assert(swap[4].fee===fill.poolFee&&fill.spent===swap[4].input+fill.executorFee&&fill.received===swap[4].output)
 assert(fill.spent<=BigInt(buyer?p.buyMax:p.wrap)&&fill.received>=BigInt(buyer?p.trade:p.sellMin))
 assert(fill.executorFee>0n&&fill.executorFee<=BigInt(c.executorFeeCaps[j]))
 const transfers=c.tokens.flatMap(token=>logs(token,erc,'Transfer').map(x=>({token,from:x.from,to:x.to,value:x.value})))
 const states=await Promise.all(c.tokens.map(async(token,k)=>{
  const contract=new E.Contract(token,erc,rpc)
  const [before,after]=await Promise.all([h-1,h].map(blockTag=>contract.balanceOf(owner,{blockTag})))
  const delta=transfers.filter(t=>t.token===token).reduce((n,t)=>n+(t.to===owner?t.value:0n)-(t.from===owner?t.value:0n),0n)
  assert.equal(delta,k===j?-fill.spent:fill.received)
  assert.equal(after-before,delta)
  return {token,before,after}
 }))
 const fees=transfers.filter(v=>v.to===c.executor&&v.token===c.tokens[j]).reduce((n,v)=>n+v.value,0n)
 assert.equal(fees,fill.executorFee)
 assert.equal((await rpc.getBlock(h)).hash,b.hash)
 return {hash,status:receipt.status,chain:99901,block:h,blockHash:b.hash,timestamp:b.timestamp,owner,buyer,
  gas:receipt.gasUsed,cost:receipt.fee,gasLimit:tx.gasLimit,maxFeePerGas:tx.maxFeePerGas,nonce:tx.nonce,
  events:{Settled:fill.authorization,Swap:swap[0],AtomicTrade:atomic.id,transfers},
  paid:fill.spent,received:fill.received,poolFee:fill.poolFee,executorFee:fill.executorFee,states}
}
async function main(){
 const refuseBefore=32393401
 for(let n=0;n<18;n++){
  const tips=await Promise.all(rpcs.map(async r=>{
   const [h,f]=await Promise.all([r.getBlock('latest'),r.getBlock('finalized')])
   return {head:h.number,final:f.number,stamp:f.timestamp,lag:h.timestamp-f.timestamp}
  }))
  console.log('CHECKPOINT239',JSON.stringify(tips))
  if(tips.every(t=>t.final>=refuseBefore))break
  if(n===17)throw Error('AWAIT_FINALITY')
  await new Promise(f=>setTimeout(f,60000))
 }
 const records=[]
 for(const [j,hash] of hashes.entries()){
  const [a,b]=await Promise.all(rpcs.map(async (r,i)=>{
   for(let k=0;k<3;k++){
    try{return await inspect(r,hash,j)}catch(e){
     console.error('PROVIDER_READ',i,j,k,e.code,Number(e.response?.statusCode)||0,e.action||null,e.info?.error?.code||null,e.stack?.split('\n').find(l=>l.includes('receipt-evidence239.cjs:'))?.trim())
     if(k===2||!['SERVER_ERROR','TIMEOUT','NETWORK_ERROR'].includes(e.code))throw e
     await new Promise(f=>setTimeout(f,1500*(k+1)))
    }
   }
  }))
  assert.deepEqual(a,b)
  records.push(a)
 }
 assert.notEqual(records[0].events.Settled,records[1].events.Settled)
 assert.notEqual(records[0].events.Swap,records[1].events.Swap)
 assert(records[0].cost+records[1].cost<=1439880000000000n)
 fs.writeFileSync('settlements239.json',JSON.stringify(records,(_,v)=>typeof v==='bigint'?String(v):v,2))
 console.log('CONFIRMED_TWO_FINAL_SETTLEMENTS')
}
main().catch(e=>{console.error(e.code||'VALIDATION_FAILED');process.exitCode=1}).finally(()=>rpcs.forEach(p=>p.destroy()))
