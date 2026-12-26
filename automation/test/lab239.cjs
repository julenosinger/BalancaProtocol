'use strict'
const E=require('../../vault/node_modules/ethers')
const assert=require('node:assert/strict')
// Local chain does not deploy Multicall3. Resolve the exact same tagged
// getters directly. This override exists in the isolated test process only.
require('../group.cjs').grouped=direct=>direct
const {fixture}=require('./operation-fixture232.cjs')
const {lanes}=require('./lanes239.cjs')
const {create}=require('../settlement239/relay.cjs')
const codec=require('../../vault/intent239.cjs')
const abi=require('../v5/compiler232.json').AtomicAMM.abi
const fs=require('node:fs')
async function lab(network){
 const x=await fixture({network,publicTrading:true}),{p,people}=x
 const chain=p.chain
 const url='http://127.0.0.1:18691'
 const rpc=()=>new E.JsonRpcProvider(url,chain,{cacheTimeout:-1,pollingInterval:30})
 const primary=rpc(),audit=rpc(),call=(m,args=[])=>primary.send(m,args)
 assert(/^anvil/i.test(await call('web3_clientVersion')))
 assert.equal(Number(await call('eth_chainId')),chain)
 assert.equal(await call('eth_blockNumber'),'0x0')
 const [deploy]=await primary.listAccounts()
 const fund=owner=>call('anvil_setBalance',[owner,E.toQuantity(E.parseEther('100'))])
 const receipt=async pending=>{
  const tx=await pending,r=await tx.wait()
  assert.equal(r.status,1);return r
 }
 const art=(src,n)=>require('../v5/out/'+src+'.sol/'+n+'.json')
 const code=(to,bytes)=>call('anvil_setCode',[to,bytes])
 await code(E.toBeHex(100,20),art('Arb239','LocalArb239').deployedBytecode.object)
 const token=art('Atomic.t','Token')
 const tokens=[]
 for(const [k,to] of p.tokens.entries()){
  const t=await new E.ContractFactory(token.abi,token.bytecode.object,deploy).deploy(k?6:18)
  await t.waitForDeployment()
  await code(to,await primary.getCode(t.target))
  tokens.push(new E.Contract(to,token.abi,deploy))
 }
 const owner=people.treasury.connect(primary)
 await fund(owner.address)
 await call('anvil_setNonce',[owner.address,E.toQuantity(p.limits.nonce)])
 for(const a of p.actions){
  const r=await receipt(owner.sendTransaction({to:a.to,data:a.data,nonce:Number(a.nonce),gasLimit:a.gas}))
  if(!a.to)assert.equal(r.contractAddress,a.name==='AtomicAMM'?p.amm:p.mandate)
 }
 const pool=new E.Contract(p.amm,abi,owner)
 await receipt(pool.resume())
 for(const [k,t] of tokens.entries()){
  const qty=k?5000000n:4000000000000000n
  await receipt(t.mint(owner.address,qty))
  await receipt(t.connect(owner).approve(pool.target,qty))
  await receipt(pool.deposit(t.target,qty))
 }
 const a=art('IntentSettlement239','IntentSettlement239')
 const router=await new E.ContractFactory(a.abi,a.bytecode.object,deploy).deploy(p.amm)
 const deployReceipt=await receipt(router.deploymentTransaction())
 const implementation=await router.implementation()
 const config={chain,amm:p.amm,mandate:p.mandate,tokens:p.tokens,planHash:p.planHash,router:router.target,implementation,
  maxSize:p.limits.maxSize,gasCap:'2000000',gasPriceCap:'5000000000',executorFees:['7','9'],
  codeHash:E.keccak256(await primary.getCode(router.target)),implementationHash:E.keccak256(await primary.getCode(implementation))}
 console.log('LOCAL_DEPLOY',chain,deployReceipt.gasUsed.toString(),config.codeHash)
 const signer=E.Wallet.createRandom()
 await fund(signer.address)
 const clients=await lanes(x,primary),timing=[],events=[]
 const db=fs.mkdtempSync(require('node:os').tmpdir()+'/prommx-')+'/jobs.sqlite'
 const open=()=>create({file:db,config,primary,audit,signer,proof:async q=>{await call('evm_mine');const b=await clients.proof(q);await call('evm_mine');return b},abi:a.abi,price:async()=>true,log:event=>events.push(event)})
 const wallet=async()=>{
  const w=E.Wallet.createRandom().connect(primary)
  await fund(w.address)
  for(const [k,t] of tokens.entries())await receipt(t.mint(w.address,k?50000000n:10000000000000000n))
  return w
 }
 const relay=open()
 const mine=async()=>{await call('anvil_mine',['0x42','0x0'])}
 return {p,primary,audit,clients,signer,events,config,open,relay,wallet,receipt,tokens,pool,router,timing,call,mine,
  close:async()=>{relay.close();await clients.close();primary.destroy();audit.destroy()}}
}
async function smoke(l){
 const {config:c,pool,router,tokens,relay,events,mine}=l
 const w=await l.wallet(),owner=w.address
 for(const buy of [false,true]){
  const trader=codec.predict(c.router,c.implementation,owner)
  const i=codec.terms(c,owner,{buy,size:100000000000000n,budget:buy?7009n:100000000000007n,
   minOut:buy?100000000000000n:6000n,maxPoolFee:12n},
   {paused:await pool.paused(),timestamp:(await l.primary.getBlock('latest')).timestamp,
    nonce:await router.nonces(owner),marketNonce:await pool.nonces(trader)})
  const startBlock=(await l.primary.getBlock('latest')).number
  const token=tokens[+buy]
  assert.equal(await token.allowance(owner,trader),0n)
  await l.receipt(token.connect(w).approve(trader,i.maxIn))
  const signed=await w.signTypedData(codec.encode(c,i).domain,codec.types,i)
  console.log('CLOCK',i.validAfter,Math.floor(Date.now()/1000),i.expires)
  const packet={intent:i,signature:signed}
  const row=await relay.add(packet)
  assert.deepEqual(await relay.add(packet),row)
  // Drop the RPC reply AFTER Anvil accepted the bytes. Recovery must use
  // the durable hash even if the service did not see a successful response.
  const send=l.primary.send.bind(l.primary)
  let submissions=0
  l.primary.send=async(method,args)=>{
   const result=await send(method,args)
   if(method==='eth_sendRawTransaction'){
    submissions++
    if(buy)throw Object.assign(Error('TIMEOUT'),{code:'TIMEOUT'})
   }
   return result
  }
  await Promise.all([relay.tick(),relay.tick()])
  const pending=relay.status(row.id)
  console.log('LOCAL_STATUS',JSON.stringify(pending))
  assert.equal(pending.stage,buy?'UNCERTAIN':'PENDING')
  await mine()
  const recovered=l.open()
  const done=await recovered.tick()
  recovered.close()
  assert.equal(submissions,1)
  l.primary.send=send
  console.log('LOCAL_RECEIPT',JSON.stringify(done))
  assert.equal(done.stage,'FINALIZED')
  assert.equal(await token.allowance(owner,trader),0n)
  assert.equal(await pool.nonces(trader),BigInt(i.marketNonce)+1n)
  assert.equal(await router.nonces(owner),BigInt(i.nonce)+1n)
  assert.equal(await token.balanceOf(trader),0n)
  assert.equal(await token.balanceOf(l.signer.address),buy?9n:7n)
  assert.equal((await relay.add(packet)).stage,'FINALIZED')
  const client=require('../../vault/intent239-ui.cjs')
  const ctx={c,owner,providers:[l.primary,l.audit],valid:()=>true,save:()=>{},refresh:async()=>{},remote:{status:async()=>{throw Error('offline')}}}
  const approval=await client.track(ctx,{startBlock,intent:i,amount:i.maxIn,stage:'APPROVAL_REQUESTED'})
  assert.equal(approval.stage,'APPROVED')
  const found=await client.track(ctx,{id:row.id,startBlock,intent:i,stage:'DELIVERY_UNCERTAIN'})
  assert.equal(found.hash,done.hash)
  assert.equal(found.stage,'FINALIZED')
  console.log('RECOVER239',c.chain,buy,approval.stage,found.stage,submissions)
  await new Promise(r=>setTimeout(r,1800))
 }
 const api=require('../../vault/intent239-ui.cjs')
 const startBlock=(await l.primary.getBlock('latest')).number
 const holder=await l.wallet(),recipient=holder.address
 const i=codec.terms(c,recipient,{buy:false,size:100000000000000n,budget:100000000000007n,minOut:6000n,maxPoolFee:12n},
  {paused:false,timestamp:(await l.primary.getBlock('latest')).timestamp,nonce:0,marketNonce:0})
 const ctx={c:{...c,approvalGasCap:'120000',approvalPriceCap:c.gasPriceCap},owner:recipient,
   providers:[l.primary,l.audit],valid:()=>true,save:()=>{},refresh:async()=>{},
   provider:{request:async({method})=>method==='eth_accounts'?[recipient]:E.toQuantity(c.chain)}}
 const entry={id:codec.encode(c,i).digest,intent:i,startBlock,stage:'AUTHORIZED'}
 const ui={ask:async()=>true,finish:()=>{},handoff:async(_,q)=>{
  assert.equal(q.method,'eth_sendTransaction')
  const [tx]=q.params
  assert.equal(tx.data,codec.iface.encodeFunctionData('cancel',[0]))
  const receipt=await l.receipt(holder.sendTransaction({to:tx.to,data:tx.data,gasLimit:tx.gas}))
  await mine()
  return receipt.hash
 }}
 await api.cancel(ctx,entry,ui)
 assert.equal((await api.track(ctx,entry)).stage,'CANCELLED')
 assert.equal(await router.nonces(recipient),1n)
 console.log('CANCEL239',c.chain,entry.stage,entry.cancelHash)
 console.log('PERF',JSON.stringify(events))
}
async function main(){
 const l=await lab(process.argv[2]||'testnet')
 try{await smoke(l)}finally{await l.close()}
}
module.exports={lab,smoke}
if(require.main===module)main().catch(e=>{console.error(e.shortMessage||e.message.slice(0,180),e.stack.split('\n').slice(1,5).map(x=>x.slice(0,200)));process.exit(1)})
