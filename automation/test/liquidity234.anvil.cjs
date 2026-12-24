'use strict'
// Called by lab.cjs on an isolated Anvil node with disposable accounts only.
// Revert the snapshot before the V4/V5 gas and trade comparison.
const assert=require('node:assert/strict')

module.exports=async function roundTrip({call,roles,amm,tokens,invoke}){
 assert.match(await call('web3_clientVersion'),/^anvil/i)
 const checkpoint=await call('evm_snapshot')
 const treasury=roles.treasury
 const results={tokens:[]}
 async function submit(...args){
  const {receipt,...evidence}=await invoke(...args)
  assert.equal(BigInt(receipt.status),1n)
  return evidence
 }
 try{
  for(const [index,token] of tokens.entries()){
   const t=token.target,amount=index===0?1000000000000n:1000n
   const before=await token.balanceOf(treasury)
   const row={token:t,amount:String(amount),tx:[]}
   row.tx.push(await submit(treasury,token,'approve',[amm.target,amount]))
   row.tx.push(await submit(treasury,amm,'deposit',[t,amount]))
   assert.equal(await amm.available(t),amount)
   assert.equal(await token.allowance(treasury,amm.target),0n)
   row.tx.push(await submit(treasury,amm,'earmark',[t,amount/2n,0]))
   assert.equal(await amm.available(t),amount/2n)
   await assert.rejects(amm.withdraw.staticCall(t,amount,false,{from:treasury}),/committed/)
   row.tx.push(await submit(treasury,amm,'withdraw',[t,amount/2n,false]))
   assert.equal(await amm.available(t),0n)
   row.tx.push(await submit(treasury,amm,'earmark',[t,0,0]))
   row.tx.push(await submit(treasury,amm,'withdraw',[t,amount/2n,false]))
   assert.equal(await amm.available(t),0n)
   assert.equal(await token.balanceOf(treasury),before)
   const [actual,tracked]=await amm.reconcile(t)
   assert.equal(actual,0n)
   assert.equal(tracked,0n)
   results.tokens.push({...row,committedRejected:true,finalLedger:String(tracked),balanceRestored:true})
  }
  results.guardianPause=await submit(roles.guardian,amm,'pause')
  assert.equal(await amm.paused(),true)
  for(const token of tokens)await assert.rejects(amm.deposit.staticCall(token.target,1n,{from:treasury}),/EnforcedPause/)
  results.reopen=await submit(treasury,amm,'resume')
  assert.equal(await amm.paused(),false)
  return results
 }finally{
  assert.equal(await call('evm_revert',[checkpoint]),true)
 }
}
