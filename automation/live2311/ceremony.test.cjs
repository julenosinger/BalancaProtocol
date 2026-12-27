'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {ceremony,fixture}=require('./ceremony.cjs')
test('2311 offline ceremony pins actual compiler inputs and encodes zero-value deployment only',()=>{
 const args=fixture()
 const p=ceremony(args)
 assert.equal(p.state,'UNSIGNED_OFFLINE_ONLY')
 assert.equal(p.actions.length,4)
 assert.equal(p.authorization,null);assert.equal(p.gasBudget,null)
 assert(Object.keys(p.hashes).length===5&&Object.keys(p.sources).length>8)
 for(const [i,a] of p.actions.entries()){
  assert.equal(a.nonce,i);assert.equal(a.value,'0')
  assert.equal(E.keccak256(a.data),a.dataHash)
  if(i<3){
   assert.equal(a.to,null)
   assert.equal(E.getCreateAddress({from:args.deployer,nonce:i}),a.expected)
  }
 }
 assert.equal(p.actions[1].args[2],p.profile.controller)
 assert.equal(p.actions[2].args[0],p.profile.market)
 assert.equal(p.actions[3].to,p.profile.controller)
 const iface=new E.Interface(['function activate(address,address)'])
 assert.equal(p.actions[3].data,iface.encodeFunctionData('activate',[p.profile.market,p.profile.mandate]))
 assert.equal(p.profile.externalChain,999)
 assert.equal(p.profile.asset,159)
 assert.equal(p.profile.roleDomain.verifyingContract,p.profile.proofs)
 assert.equal(BigInt(p.profile.arbSys),100n)
 assert.equal(Object.keys(p.profile.witnesses).length,4)
 assert.notEqual(ceremony({...args,nonce:1}).manifestHash,p.manifestHash)
 const q=ceremony(fixture(99801))
 assert.notEqual(q.manifestHash,p.manifestHash)
 assert.notEqual(q.profile.marketId,p.profile.marketId)
 assert.equal(q.profile.externalChain,998)
 assert.equal(q.profile.asset,135)
})
test('2311 no authority reuse, zero price, signer collision or unknown fields',()=>{
 const p=fixture()
 for(const bad of [{chain:999},{deployer:p.witness},{bootstrapPrice:'0'},{bootstrapPrice:1.5},{nonce:-1},
  {deployer:E.ZeroAddress},{account:'unknown'},{reporter:p.guardian},{witness:p.reconciler},
  {deployer:'0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66'}])
  assert.throws(()=>ceremony({...p,...bad}))
})
