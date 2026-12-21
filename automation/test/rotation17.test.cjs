'use strict'
// Replay the ABI checks offline against the public RPC evidence. Only this test
// reconstructs a minimal transaction-index array. Live verification requests the full block.
const {decode}=require('../audit/receipt17.cjs')
const {rotation:r}=require('../evidence/phase17.json')
const test=require('node:test'),assert=require('node:assert/strict')
const {postRotation:p}=require('../config.cjs')
const C=require('../chain.cjs'),{afterRotation}=require('../rotation.cjs')
function replay({tx={},receipt={},block={},finalized={}}={}){
 const transactions=[]
 transactions[Number(r.receipt.transactionIndex)]=r.hash
 return decode(r.id,{...r.transaction,hash:r.hash,input:r.transaction.data,blockHash:r.block.hash,blockNumber:r.block.number,...tx},
  {...r.receipt,...receipt},{...r.block,transactions,...block},{...r.finalized,...finalized})
}
test('public rotation recomputes V4 event arguments, nonce, chain, gas fee and exact roles',()=>{
 const result=replay()
 assert.deepEqual(result.decoded,[p.reconciler,p.witness])
 assert.deepEqual(result.events,[['PositionInvalidated',p.treasury,1n],['Mandate',p.operator,0n,0n]])
 assert.equal(String(result.feeWei),r.feeWei)
 assert.equal(C.quantity(r.receipt.gasUsed),99877n)
 assert.equal(r.after.guardian,p.guardian)
 assert.equal(r.after.witness,p.witness)
 assert.equal(r.after.reconciler,p.reconciler)
 assert.equal(r.after.operator,p.operator)
 assert.equal(r.after.paused,true)
 for(const k of ['positionAt','marginAt','pending'])assert.equal(r.after[k],'0')
 for(const [k,v]of Object.entries(afterRotation))assert.equal(r.after[k],String(v))
})
test('a different chain, sender, recipient, amount, position in block or finality cannot pass',()=>{
 for(const tx of [{from:p.guardian},{to:p.amm},{input:r.transaction.data+'00'},{chainId:'0x1'},{nonce:'0xb'},{value:'0x1'}])
  assert.throws(()=>replay({tx}))
 for(const x of [{receipt:{status:'0x0'}},{block:{hash:p.market}},{block:{transactions:[]}},
  {finalized:{number:r.before.block.number}},{receipt:{logs:r.receipt.logs.map(l=>({...l,removed:true}))}}])
  assert.throws(()=>replay(x))
})

test('remote drills reproduce exact attestPosition hashes and cannot upgrade to a signed operation',()=>{
 const {reconstruct}=require('../audit/replay17.cjs')
 const list=require('../evidence/phase17-drills.json')
 const heights=new Set()
 for(const {data:d} of list){
  const tx=reconstruct(d)
  heights.add(d.block.hash)
  assert.equal(tx.to,p.mandate)
  assert.equal(tx.value,'0x0')
  assert.equal(tx.from,p.witness)
  assert.equal(d.blocked,'DIVERGENT_PRICE')
  assert.equal(d.maySign,false)
  const values=C.h.decodeFunctionData('attestPosition',tx.data)[0]
  assert.equal(values.next,3n);assert.equal(values.freeMargin,0n)
  for(const change of [{infoTime:d.witness.infoTime+1},{position:'1'},{infoHash:p.market},{hash:p.market}])
   assert.throws(()=>reconstruct({...d,witness:{...d.witness,...change}}))
  assert.throws(()=>reconstruct({...d,maySign:true}))
 }
 assert.equal(heights.size,6)
})
