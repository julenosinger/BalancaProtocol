'use strict'
// Attach only to the disposable deployment built by readiness-local.cjs.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const O=require('../../vault/operations.cjs'),L=require('../../vault/operation-log.cjs')
module.exports=async function run({input,c,provider,manifest,call,keys,p,observers}){
 assert.match(await call('web3_clientVersion'),/anvil/i)
 assert.equal(provider._getConnection().url,'http://127.0.0.1:18677')
 const owner=input.treasury
 const actor=k=>new E.JsonRpcSigner(provider,input[k])
 for(const name of ['guardian','witness','reconciler','reporter','verifier']){
  if(!keys?.[name])await call('anvil_impersonateAccount',[input[name]])
  await call('anvil_setBalance',[input[name],E.toQuantity(10n**19n)])
 }
 // Mock contract storage only in this fresh lab. Addresses are deliberately the registry's.
 for(const token of [c.wrapped,c.usdc]){
  if(token===c.wrapped&&process.env.WRAP_LAB_DIR)continue
  const slot=E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['address','uint256'],[owner,0]))
  await call('anvil_setStorageAt',[token,slot,E.toBeHex(10n**25n,32)])
 }
 const reg={rpc:()=>call,block:require('../../multi/registry.js').block}
 const state=()=>O.open(reg,c,new AbortController().signal,manifest)
 const mem=new Map(),log=L.journal({setItem:(k,v)=>mem.set(k,v),getItem:k=>mem.get(k)},c.chain,owner)
 const wallet={request:({method,params})=>method==='eth_accounts'?[owner]:call(method,params)}
 const send=async(s,plan,drop=false)=>{
  const p=await O.simulate(s,plan)
  let hash
  const tx=async(w,request)=>{
   assert.equal(w,wallet)
   assert.equal(request.method,'eth_sendTransaction')
   const [arg]=request.params
   hash=await call(request.method,[{...arg,gas:E.toQuantity(BigInt(p.gas)*2n)}])
   if(drop)throw Error('Transport lost')
   return hash
  }
  const attempt=()=>L.dispatch({s,p,provider:wallet,log,handoff:tx,valid:()=>true})
  let row
  if(drop){
   await assert.rejects(attempt(),/Transport lost/)
   row=log.pending()
   assert.throws(()=>log.reserve(p),/pending/)
  }else row=await attempt()
  // Anvil can return a hash before mining. Poll the same receipt without resubmission.
  let mined
  for(let i=0;!mined&&i<80;i++){
   mined=await call('eth_getTransactionReceipt',[hash])
   if(!mined)await new Promise(resolve=>setTimeout(resolve,25))
  }
  assert.equal(mined?.transactionHash,hash)
  const r=await L.receipt(call,row,hash)
  assert.equal(r.included,true)
  assert.equal(r.reverted,false)
  log.put(r)
  assert.throws(()=>log.reserve(p),/Nonce/)
  console.log(JSON.stringify({labOnly:true,chain:c.chain,kind:r.kind,block:Number(r.block),hash,gas:Number(p.gas),recovered:drop}))
 }
 const Q=10n**18n,U=10n**6n
 let s=await state()
 if(process.env.WRAP_LAB_DIR){
  await send(s,await O.wrap(s,owner,Q))
  s=await state()
  assert.equal((await O.wallet(s,'base',owner)).balance,Q)
  assert.equal(s.base.reserves,0n)
 }
 const v=new E.Contract(s.a.address,O.abi,actor('treasury'))
 const h=new E.Contract(s.h.address,s.h.iface,actor('treasury'))
 assert.equal(s.paused,true)
 await assert.rejects(O.reserve(s,owner,'base','deposit',1n,false),/Paused/)
 assert.throws(()=>O.manual(s,input.guardian,'resume'),/Treasury/)
 const limits=[s.minInventory,s.maxInventory,s.maxGrossExposure,s.maxSkew,s.dailyVolumeLimit]
 await send(s,O.manual(s,owner,'setLimits',limits))
 s=await state()
 await send(s,O.manual(s,owner,'resume'))
 const perform=async(side,action,n,approval=false,lost=false)=>{
  const st=await state()
  const p=await O.reserve(st,owner,side,action,n,approval)
  await send(st,p,lost)
 }
 for(const [side,n] of [['base',Q/10n],['quote',100n*U]]){
  const current=await state()
  await assert.rejects(O.reserve(current,input.guardian,side,'deposit',n,false),/Treasury/)
  await assert.rejects(O.reserve(current,owner,side,'deposit',n,false),/Approval/)
  await perform(side,'deposit',n,true)
  await perform(side,'deposit',n,false,side==='base')
  assert.equal((await state())[side].reserves,n)
 }
 await (await v.earmark(c.usdc,10n*U,20n*U)).wait()
 await assert.rejects(perform('quote','withdraw',71n*U),/Committed/)
 await perform('quote','withdraw',20n*U)
 assert.equal((await state()).quote.available,50n*U)
 await perform('base','withdraw',Q/10n)
 assert.equal((await state()).base.reserves,0n)
 await perform('base','deposit',Q/10n,true)
 await perform('base','deposit',Q/10n)
 if(keys){
  await require('./oracle-local.cjs')({p,v,h,provider,call,keys,c,actor,observers})
  for(const k of Object.keys(keys))await call('anvil_impersonateAccount',[input[k]])
 }
 await require('../../vault/local-observation.cjs')(provider,h,actor('witness'),actor('reconciler'),0n,100n*U)
 const time=Number((await provider.getBlock('latest')).timestamp)
 await (await v.connect(actor('verifier')).attest(60n*U,time)).wait()
 await (await v.connect(actor('reporter')).observe([60n*U,60n*U,10n*Q,time,5,1,1,0])).wait()
 while(Date.now()<time*1000)await new Promise(resolve=>setTimeout(resolve,200))
 await call('evm_setNextBlockTimestamp',[Math.floor(Date.now()/1000)+1])
 await call('evm_mine')
 for(const buy of [true,false]){
  s=await state()
  const q=await O.trade(s,owner,buy,Q/100n)
  await send(s,O.approval(s,owner,q.v,q.w.allowance,q.required))
  s=await state()
  const ready=await O.trade(s,owner,buy,Q/100n)
  await send(s,ready)
  const after=await state()
  assert.equal(after.base.reserves,buy?9n*Q/100n:Q/10n)
  assert(after.quote.fees>s.quote.fees)
  await assert.rejects(call('eth_call',[ready.tx,'latest']))
 }
 if(process.env.SWAP_BROWSER==='1'){
  const slot=await call('evm_snapshot')
  try{
   const refreshPrices=async()=>{
    const t=(await provider.getBlock('latest')).timestamp
    await (await v.connect(actor('verifier')).attest(60n*U,t)).wait()
    await (await v.connect(actor('reporter')).observe([60n*U,60n*U,10n*Q,t,5,1,1,0])).wait()
   }
   await require('./liquidity-browser.cjs')({manifest,owner,call,c,swapOnly:true,refreshPrices})
  }finally{
   await call('anvil_setIntervalMining',[0])
   assert.equal(await call('evm_revert',[slot]),true)
   await call('evm_setAutomine',[true])
   // The browser can run longer than the restored head's freshness budget.
   const restored=await call('eth_getBlockByNumber',['latest',false])
   await call('evm_setNextBlockTimestamp',[Math.max(Math.floor(Date.now()/1000),Number(restored.timestamp)+1)])
   await call('evm_mine')
  }
 }
 s=await state()
 await send(s,O.manual(s,owner,'pause'))
 assert.equal((await state()).paused,true)
 if(process.env.CHROME&&process.env.SWAP_BROWSER!=='1')await require('./liquidity-browser.cjs')({manifest,owner,call,c})
 console.log('PASS V4 liquidity and both swap directions',c.chain)
}
