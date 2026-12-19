// One pinned deployment supplied by a trusted operator. Reads only.
const assert=require('node:assert/strict')
const {Contract,keccak256}=require('ethers')
const abi=require('./BalancaAMM.abi.json')
module.exports=async function observe(provider,{chain,address,runtime,tx,blockHash}){
 assert.equal((await provider.getNetwork()).chainId,BigInt(chain))
 const receipt=await provider.getTransactionReceipt(tx)
 assert(receipt?.status===1&&receipt.blockHash===blockHash&&receipt.to===address)
 const blockTag=receipt.blockNumber
 assert.equal(keccak256(await provider.getCode(address,blockTag)),runtime)
 const contract=new Contract(address,abi,provider)
 const events=receipt.logs.filter(l=>l.address===address&&!l.removed).map(l=>contract.interface.parseLog(l))
 const only=name=>{const xs=events.filter(e=>e.name===name);assert.equal(xs.length,1);return xs[0].args}
 const swap=only('Swap'),request=only('HedgeRequested')
 assert.equal(swap.id,request.id)
 assert.equal(swap.quote.exposure,request.exposure)
 assert.equal(swap.quote.version+2n,request.revision)
 const [base,usd,revision,unit,target]=await Promise.all(['base','usd','revision','unit','target'].map(k=>contract.getFunction(k)({blockTag})))
 assert.equal(revision,request.revision,'Block includes later transitions. Reconstruct from ordered logs first.')
 const balances=await Promise.all([base,usd].map(async token=>{
  const [actual,tracked]=await contract.reconcile(token,{blockTag})
  const [reserves,committed,hedge,fees]=await contract.ledger(token,{blockTag})
  assert(actual>=tracked&&tracked===reserves+fees&&committed+hedge<=reserves)
  return {token,reserves,committed,hedge,fees,available:reserves-committed-hedge}
 }))
 assert.equal(balances[0].reserves-target,request.exposure)
 assert.equal((await provider.getBlock(blockTag)).hash,blockHash)
 return {key:[chain,address,swap.id].join('/'),tx,blockHash,blockTag,revision,balances,target,unit,exposure:request.exposure,executable:false}
}
