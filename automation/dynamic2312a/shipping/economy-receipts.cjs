'use strict'
const E=require('../../../vault/node_modules/ethers')
const {snapshot}=require('../segregation.cjs')
const {verify}=require('../signed-source.cjs')
const legacy=require('../../live239/release.json')
const {batch}=require('../../live2311/cost-policy.cjs')
const ok=(v,k)=>{if(!v)throw Error(k)}
const eq=(a,b)=>E.getAddress(a)===E.getAddress(b)
const approver=new E.Interface(['function approve(address,uint256)','function allowance(address,address) view returns(uint256)'])
const wrap=new E.Interface(['function withdraw(uint256)'])
function dedicated(c){
 const all=[c.pool,c.owner,c.hedge,c.executor,c.base,c.usd,c.guardian,...c.observers,c.conversionTarget].map(E.getAddress)
 const denied=[legacy.amm,legacy.executor,legacy.router,legacy.implementation,legacy.mandate,legacy.proofs,
   E.ZeroAddress,...c.excluded].map(E.getAddress)
 ok(all.length===12&&new Set(all).size===all.length&&!all.some(x=>denied.includes(x))&&
   E.isHexString(c.conversionCodeHash,32)&&c.conversionCodeHash!==E.ZeroHash,'SEGREGATION')
}
// Only the two preconfigured archive RPCs are read. No receipt submitted by
// the browser, hypothetical gas conversion or cached quote can close a cycle.
async function history(rpc,c,abi,s,orders){
 const pool=new E.Interface(abi)
 const final=await rpc.getBlock('finalized')
 const book=async height=>{
  const b=await rpc.getBlock(height),tag=E.toQuantity(height)
  ok(b.number===height&&b.hash&&height<=final.number,'CANONICAL')
  const v=await snapshot(rpc,c,{at:{blockTag:height},block:b.hash,now:BigInt(b.timestamp)})
  const data=approver.encodeFunctionData('allowance',[c.executor,c.conversionTarget])
  const allowance=await rpc.send('eth_call',[{to:c.usd,data},tag])
  ok(E.isHexString(allowance,32)&&v.lp.every(x=>x===0n)&&v.hashes.every((h,i)=>h===legacy.tokensHash[i])&&
   E.keccak256(await rpc.send('eth_getCode',[c.conversionTarget,tag]))===c.conversionCodeHash&&
   E.keccak256(await rpc.send('eth_getCode',[c.pool,tag]))===c.codeHash&&
   (await rpc.send('eth_getBlockByNumber',[tag,false])).hash===b.hash,'PIN')
  return {height,at:b.timestamp*1000,block:b.hash,native:v.native,whype:v.amounts[0][1],
    usdc:v.amounts[1][1],allowance:BigInt(allowance),nonces:v.nonce}
 }
 let last,index=0
 const rows=[]
 for(const {hash,kind} of s.receipts){
  const [r,t]=await Promise.all([rpc.getTransactionReceipt(hash),rpc.getTransaction(hash)])
  ok(t.hash===hash&&r.hash===hash&&t.chainId===99901n&&r.blockNumber===t.blockNumber&&r.blockNumber<=final.number&&
    t.blockHash===r.blockHash&&t.value===0n&&eq(t.from,c.executor)&&eq(r.from,t.from)&&eq(t.to,r.to)&&
    r.status===(kind==='reverted'?0:1),'FINALITY')
  if(!last){
   last=await book(r.blockNumber-1)
   ok(last.native===c.openingNative&&last.nonces[0]===c.firstNonce&&!last.whype&&!last.usdc&&!last.allowance,'OPENING')
  }
  const next=await book(r.blockNumber)
  ok(next.block===r.blockHash&&last.height<next.height&&next.nonces[0]===last.nonces[0]+1n&&
    BigInt(t.nonce)===last.nonces[0]&&(kind==='approve'||next.allowance===0n),'NONCE')
  const row={...next,kind,hash,cost:r.fee,gas:r.gasUsed,nonce:BigInt(t.nonce),
    dw:next.whype-last.whype,du:next.usdc-last.usdc,dn:next.native-last.native}
  if(kind==='settle'||kind==='reverted'){
   ok(eq(t.to,c.pool),'SETTLE')
   const args=pool.decodeFunctionData('settle',t.data)
   ok(pool.encodeFunctionData('settle',args)===t.data&&eq(args[0].executor,c.executor),'CALLDATA')
   row.buy=args[0].buy
   if(kind==='reverted')ok(!r.logs.length,'REVERSION')
   else{
    const o=orders[index++]
    const tuple=pool.getFunction('firm').inputs[1]
    const frame=E.keccak256(E.AbiCoder.defaultAbiCoder().encode([tuple],[args[1]]))
    ok(o.hash===hash&&o.block===next.block&&o.ticket.message.frame===frame&&
     row.buy===o.ticket.message.buy&&eq(args[0].owner,c.owner)&&
     BigInt(args[0].size)===o.plan.f.pricedSize&&
     verify(c,abi,o.plan.f,o.plan.sig)===frame,'SIGNED_FRAME')
   }
  }else if(kind==='approve'){
   ok(eq(t.to,c.usd)&&t.data===approver.encodeFunctionData('approve',[c.conversionTarget,batch]),'APPROVAL')
  }else if(kind==='unwrap'){
   ok(eq(t.to,c.base)&&row.dw<0n&&t.data===wrap.encodeFunctionData('withdraw',[-row.dw]),'WITHDRAWAL')
  }else ok(kind==='batch'&&eq(t.to,c.conversionTarget)&&last.allowance===batch,'CONVERSION')
  rows.push(row)
  last=next
 }
 ok(last.block===s.closingAnchor&&last.nonces.every(n=>n===last.nonces[0])&&index===orders.length,'CUTOFF')
 return rows
}
module.exports={history,dedicated}
