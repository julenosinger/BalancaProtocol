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

const {reader,measure}=require('./estimate-creation.cjs')
test('2311 creation simulation refuses signing, submission and mutations before fetch',async()=>{
 const op=reader('https://example.invalid')
 for(const method of ['eth_sign','personal_sign','eth_sendTransaction','eth_sendRawTransaction','wallet_sendCalls','anvil_setBalance'])
  await assert.rejects(op(method,[]),/READ_ONLY/)
})
test('2311 only independent, chain-matched provider readings can yield a quote',async()=>{
 const fixtureData=ceremony(fixture(99801)),txs=[]
 let index=0
 const data=await measure(99801,()=>{
  const ok=index++===0
  return async(method,params)=>{
   if(method==='eth_chainId')return ok?'0x185d9':'0x1863d'
   if(method==='eth_getCode')return '0x'
   assert.equal(ok,true)
   assert.equal(method,'eth_estimateGas')
   txs.push(params[0])
   return '0x432100'
  }
 })
 assert.equal(txs.length,2)
 assert(data.providers.some(x=>x.error==='CHAIN_ID'))
 for(const [i,tx] of txs.entries()){
  assert.deepEqual(tx,{from:fixtureData.roles.deployer,data:fixtureData.actions[i].data,value:'0x0'})
  assert.equal(data.actions[i].status,'SINGLE_SOURCE_UNVERIFIED')
  assert.equal(data.actions[i].quote,undefined)
 }
 assert.equal(data.actions[2].status,'REQUIRES_DEPLOYED_NEW_MARKET')
 assert.equal(data.actions[3].status,'REQUIRES_THREE_VERIFIED_DEPLOYMENTS')
})
test('2311 refuses accidental synthetic-market collision and hides untrusted RPC error payloads',async()=>{
 const data=await measure(99801,()=>async(method)=>{
  if(method==='eth_chainId')return '0x185d9'
  if(method==='eth_getCode')return '0x01'
  throw Error('untrusted data: do not print')
 })
 assert.equal(data.actions[2].status,'UNVERIFIED_MARKET_COLLISION')
 assert.equal(data.actions[0].quote,undefined)
 assert.equal(data.actions[1].quote,undefined)
 assert(!JSON.stringify(data).includes('untrusted data'))
})

test('2311 rehearsal uses one unmodified parent and never treats a simulation as a receipt',async()=>{
 const p=ceremony(fixture(99801))
 const ph=E.id('SIMULATED_TEST_PARENT')
 const word=a=>E.zeroPadValue(a,32).toLowerCase()
 const {controller,market,mandate,inert}=p.profile
 let payload,source=0
 const data=await measure(99801,()=>{
  const ok=source++===0
  return async(method,params)=>{
   if(method==='eth_chainId')return ok?'0x185d9':'0x1863d'
   if(method==='eth_getCode')return '0x'
   if(method==='eth_getBlockByNumber')return {number:'0x40',hash:ph}
   if(method==='eth_getTransactionCount')return '0x0'
   if(method==='eth_estimateGas')return '0x400000'
   if(method!=='eth_simulateV1')throw Error('UNEXPECTED_METHOD')
   payload=params
   const calls=p.actions.map((a,i)=>({
    status:'0x1',gasUsed:'0x100',returnData:i===3?'0x':'0x'+'00'.repeat(p.hashes[a.name].runtimeBytes),
    logs:i!==3?[]:[{address:controller,topics:[E.id('Activated(address,address,address)'),word(market),word(mandate)],data:word(inert)}]
   }))
   return [{parentHash:ph,calls,transactions:['discard-this-synthetic-hash']}]
  }
 },true)
 const calls=p.actions.map((a,i)=>({
  from:p.roles.deployer,...(i===3?{to:controller}:{}),nonce:E.toQuantity(i),value:'0x0',data:a.data
 }))
 assert.deepEqual(payload,[{blockStateCalls:[{calls}]},'0x40'])
 assert.equal(data.simulations.length,1)
 assert.equal(data.simulations[0].status,'SIMULATED_ONLY')
 assert.equal(data.simulations[0].priced,false)
 assert.equal(data.simulations[0].observations.length,4)
 assert(!JSON.stringify(data).includes('discard-this-synthetic-hash'))
})
