'use strict'
// Run only against an empty local Anvil instance. Use the wallet's contract
// for approvals, a variable-length signature and a cancellation. No public
// signer or RPC is used. Exercise exactly the browser and relay paths.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {lab}=require('../test/lab239.cjs')
const client=require('../../vault/intent239-ui.cjs')
const codec=require('../../vault/intent239.cjs')
async function exercise(l){
 const {primary,audit,tokens,router,relay,receipt,mine,pool}=l
 const providers=[primary,audit]
 const c={...l.config,slippageBps:50,approvalGasCap:'180000',approvalPriceCap:'5000000000'}
 assert.equal(c.chain,99901)
 const a=require('../v5/out/ContractWallet239.t.sol/Mock1271.json')
 const [deployer]=await primary.listAccounts()
 const vote='0x'+'a7'.repeat(192)
 for(const scenario of ['sell','buy','revoke','cancel']){
  const w=await new E.ContractFactory(a.abi,a.bytecode.object,deployer).deploy(c.router)
  await w.waitForDeployment()
  const owner=w.target,buy=scenario==='buy',t=tokens[+buy],out=tokens[+!buy]
  const trader=await router.traderFor(owner)
  const quote={buy,size:100000000000000n,budget:buy?7009n:100000000000007n,minOut:buy?100000000000000n:6000n,maxPoolFee:12n,slippageBps:50}
  await receipt(t.mint(owner,quote.budget))
  await l.call('anvil_setBalance',[owner,E.toQuantity(E.parseEther('1'))])
  const provider={request:async({method})=>{
   assert(['eth_chainId','eth_accounts'].includes(method))
   return method==='eth_chainId'?E.toQuantity(c.chain):[owner]
  }}
  const saved=new Map()
  const remote={
   async add(packet){
    assert.equal(packet.signature,vote)
    assert.equal(packet.intent.owner,owner)
    await assert.rejects(codec.verifyNow(c,{...packet,signature:'0xffff'},providers))
    const row=await relay.add(packet)
    if(scenario==='revoke')await receipt(w.policy(1))
    if(scenario==='cancel')await receipt(w.cancel())
    await relay.tick()
    const result=relay.status(row.id)
    if(scenario==='cancel'||scenario==='revoke'){
     assert.equal(result.stage,'REFUSED')
     assert.equal(result.hash,null)
    }else{
     assert.equal(result.stage,'PENDING',JSON.stringify(result))
    }
    await mine()
    if(result.hash)assert.equal((await relay.tick()).stage,'FINALIZED')
    return row
   },status:async id=>relay.status(id)
  }
  const ctx={provider,owner,c,providers,valid:()=>true,k:client.key(c,owner),remote,save:r=>saved.set(r.uid,{...r}),
    records:()=>Array.from(saved.values()),refresh:async()=>{}}
  const ui={ask:async()=>true,stage(){},close(){},handoff:async(_,req)=>{
   if(req.method==='eth_sendTransaction'){
    const [tx]=req.params
    assert.equal(tx.from,owner)
    assert.equal(tx.to,t.target)
    assert.equal(tx.data,codec.erc.encodeFunctionData('approve',[trader,quote.budget]))
    const approval=await receipt(w.allow(t.target,trader,quote.budget,E.ZeroHash,'0x'))
    await mine()
    return approval.hash
   }
   assert.equal(req.method,'eth_signTypedData_v4')
   const payload=JSON.parse(req.params[1])
   const digest=E.TypedDataEncoder.hash(payload.domain,codec.types,payload.message)
   // Deterministically model a deployed wallet's decision for this digest.
   await receipt(w.allow(t.target,trader,quote.budget,digest,vote))
   return vote
  }}
  const done=await client.perform(ctx,quote,ui)
  assert(ctx.records().some(r=>r.stage==='APPROVED'))
  if(scenario==='cancel'||scenario==='revoke'){
   assert.equal(await out.balanceOf(owner),0n)
   assert.equal(await t.balanceOf(owner),quote.budget)
   assert.equal(await pool.nonces(trader),0n)
   assert.equal(await router.nonces(owner),scenario==='cancel'?1n:0n)
   if(scenario==='cancel')assert.equal(done.stage,'CANCELLED')
   else assert.equal(relay.status(done.id).stage,'REFUSED')
  }else{
   assert.equal(done.stage,'FINALIZED')
   assert.equal(await router.nonces(owner),1n)
   assert(await out.balanceOf(owner)>=quote.minOut)
   assert.equal(await t.allowance(owner,trader),0n)
   assert.equal(await t.allowance(trader,pool.target),0n)
   assert.equal(await t.balanceOf(trader),0n)
  }
  console.log('LOCAL_SMART239',scenario,done.stage,relay.status(done.id).stage)
  await new Promise(resolve=>setTimeout(resolve,1800))
 }
}
async function run(){
 const l=await lab('mainnet')
 try{await exercise(l)}finally{await l.close()}
}
run().catch(e=>{console.error(e.shortMessage||e.message.slice(0,180),e.stack.split('\n').slice(1,5));process.exitCode=1})
