'use strict'
// Only public receipt and pinned state reads. Do not emit user signatures.
const assert=require('node:assert/strict'),fs=require('node:fs')
const c=require('../live239/release.json'),E=require('../../vault/node_modules/ethers')
const {iface,erc,encode}=require('../../vault/intent239.cjs')
const {verifyEvents}=require('../settlement239/relay.cjs')
const amm=require('../v5/compiler232.json').AtomicAMM.abi
const execute=new E.Interface([{type:'function',name:'execute',stateMutability:'nonpayable',outputs:[{type:'bytes32'}],
 inputs:[...JSON.parse(iface.getFunction('validate').format('json')).inputs,...amm.find(x=>x.type==='function'&&x.name==='swapAtomic').inputs]}])
const swaps=['0x716141aed88b30f13a7112ec758cea8b33a2594d15e66709d5c5c2afcb49d89d','0x5a3b519ad01c30b6bf785149abd23f9c0c52d21e00d5d5ef7e1ae8fee03b6d20','0xf02f30c331ec3948389a8ed7ab30daecbc1b7f41fcb1159dd74298eb783b89ca']
const owner='0x01dE545e8Fea5EcAAb78eC2C09E6D98117f7687d'
const wait=n=>new Promise(r=>setTimeout(r,n))
async function inspect(url,hash){
 let seq=0
 async function read(method,...params){
  assert(['eth_chainId','eth_call','eth_getBlockByNumber','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getCode'].includes(method))
  await wait(230)
  const id=++seq
  const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(5500),body:JSON.stringify({id,jsonrpc:'2.0',method,params})})
  const r=await res.json()
  if(!res.ok||r.id!==id||r.error||r.result==null)throw Error([url,method,res.status,r.error?.code].join(' '))
  return r.result
 }
 assert.equal(Number(await read('eth_chainId')),99901)
 const t=await read('eth_getTransactionByHash',hash),receipt=await read('eth_getTransactionReceipt',hash)
 const block=await read('eth_getBlockByNumber',t.blockNumber,false)
 assert.equal(t.hash,hash);assert.equal(Number(t.chainId),99901)
 assert.equal(E.getAddress(t.to),c.router);assert.equal(E.getAddress(t.from),c.executor)
 assert.equal(receipt.from,t.from);assert.equal(receipt.to,t.to)
 assert.equal(BigInt(t.value),0n);assert.equal(receipt.status,'0x1')
 assert.equal(receipt.transactionHash,hash);assert.equal(t.blockHash,block.hash)
 assert.equal(receipt.blockHash,block.hash);assert.equal(block.transactions[Number(receipt.transactionIndex)],hash)
 assert(receipt.logs.every(l=>l.transactionHash===hash&&!l.removed&&l.blockHash===block.hash))
 assert.equal(E.keccak256(await read('eth_getCode',c.router,t.blockNumber)),c.codeHash)
 const [raw,,order,,,proofs]=execute.decodeFunctionData('execute',t.input)
 const intent=Object.fromEntries(Object.entries(raw.toObject()).map(([k,v])=>[k,typeof v==='bigint'?String(v):v]))
 const id=encode(c,intent).digest
 assert.equal(intent.owner,owner);assert.equal(order.trader,intent.trader)
 assert.equal(order.nonce,raw.marketNonce);assert.equal(order.size,raw.size)
 assert.equal(proofs.length,4);assert.equal(new Set(proofs).size,4)
 const ledger=verifyEvents(c,intent,id,{...receipt,from:c.executor})
 const transfers=receipt.logs.filter(l=>c.tokens.includes(E.getAddress(l.address))&&l.topics[0]===erc.getEvent('Transfer').topicHash).map(l=>{
  const {from,to,value}=erc.parseLog(l).args
  return {token:E.getAddress(l.address),from,to,amount:String(value)}
 })
 const nonce=async tag=>{
  const v=await read('eth_call',{to:c.router,data:iface.encodeFunctionData('nonces',[owner])},tag)
  assert(E.isHexString(v,32))
  return BigInt(v)
 }
 const after=await nonce(t.blockNumber),before=await nonce(E.toQuantity(BigInt(t.blockNumber)-1n))
 assert.equal(before,raw.nonce);assert.equal(after,before+1n)
 const canonical=await read('eth_getBlockByNumber',t.blockNumber,false)
 assert.equal(canonical.hash,block.hash)
 const finalized=await read('eth_getBlockByNumber','finalized',false)
 const cost=BigInt(receipt.gasUsed)*BigInt(receipt.effectiveGasPrice)
 const result={txNonce:Number(t.nonce),marketNonce:String(raw.marketNonce),hash,block:Number(block.number),blockHash:block.hash,time:new Date(Number(block.timestamp)*1000),owner,executor:c.executor,router:c.router,id,proofs:proofs.length,
   nonceBefore:String(before),nonceAfter:String(after),buy:raw.buy,size:String(raw.size),minimum:String(raw.minOut),spent:String(ledger.paid),received:String(ledger.received),poolFee:String(ledger.poolFee),executorFee:String(ledger.executorFee),gasUsed:Number(receipt.gasUsed),gasLimit:Number(t.gas),effectiveGasPrice:String(BigInt(receipt.effectiveGasPrice)),costWei:String(cost),transfers}
 console.log('OWNER_RPC',url,Number(finalized.number),JSON.stringify({...result,transfers:transfers.length}))
 return {url,finalized:Number(finalized.number),result}
}
async function run(hash){
 const rows=await Promise.all([c.rpc[1],'https://elysium.drpc.org'].map(url=>inspect(url,hash)))
 assert.deepEqual(rows[0].result,rows[1].result)
 const status=rows.every(r=>r.finalized>=r.result.block)?'FINALIZED':'INCLUDED'
 const out={status,rows}
 console.log('OWNER_RECEIPT',status)
 return out
}
async function verifyBoth(){
 const sell=await run(swaps[0]),buy=await run(swaps[1])
 const last=await run(swaps[2])
 const rows=[sell,buy,last]
 for(const r of rows)assert.equal(r.status,'FINALIZED')
 assert.equal(last.rows[0].result.buy,false)
 assert.equal(last.rows[0].result.nonceBefore,buy.rows[0].result.nonceAfter)
 assert.equal(buy.rows[0].result.nonceBefore,sell.rows[0].result.nonceAfter)
 const s=sell.rows[0].result,b=buy.rows[0].result
 assert.equal(s.buy,false);assert.equal(b.buy,true)
 console.log('SEQUENCE',s.nonceAfter,b.nonceBefore)
 fs.writeFileSync('owner-receipt.json',JSON.stringify(rows,null,2))
}
verifyBoth().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1})
