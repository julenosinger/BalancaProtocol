// Test lab only. Never obtain a signer from a remote account.
const {id}=require('ethers')
const assert=require('node:assert/strict')
module.exports=async function confirmLocal(p,h,witness,reconciler,size,freeMargin) {
 assert.match(await p.send('web3_clientVersion',[]),/anvil/i)
 const user=await h.account(),market=await h.marketId(),next=await h.sequence()+1n
 const sample=async source=>{
  await p.send('evm_increaseTime',[2]);await p.send('evm_mine',[])
  const t=(await p.getBlock('latest')).timestamp
  return [user,market,next,size,freeMargin,t,id('fixture-'+source+'-'+next+'-'+t)]
 }
 const a=await sample('A')
 await (await h.connect(witness).attestPosition(a)).wait()
 assert.equal(await h.positionFresh(),false)
 const b=await sample('B')
 const receipt=await (await h.connect(reconciler).reconcilePosition(a[6],b)).wait()
 assert.equal(await h.positionFresh(),true)
 assert.equal(await h.sequence(),next)
 assert.equal(await h.position(),size)
 assert.equal(await h.margin(),freeMargin)
 return receipt
}
