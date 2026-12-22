'use strict'
// Disposable keys only. Price/position fixtures here never leave the local Anvil process.
const assert=require('node:assert/strict'),{mock}=require('node:test')
const E=require('../../vault/node_modules/ethers')
const C=require('../chain.cjs'),S=require('../activation21/session.cjs')
const {inventory}=require('../fleet.cjs')
module.exports=async function({p,call,provider,observers,c}){
 assert.equal(provider._getConnection().url,'http://127.0.0.1:18677')
 assert.match(await call('web3_clientVersion'),/anvil/i)
 const snap=await call('evm_snapshot')
 const head=async()=>call('eth_getBlockByNumber',['latest',false])
 const clock=async()=>Number((await head()).timestamp)*1000
 const rows=[],records={}
 const spec=require('../networks.cjs').profile(p)
 const sources=async(io,p,g)=>{
  const b=g.block,time=Number(b.timestamp)*1000
  const shared={user:p.account,coin:'HYPE',id:p.hyper,index:spec.index,time,position:0n,free:0n}
  const info={...shared,source:'Hyperliquid Info',responseHash:E.id('lab/'+time)}
  const native={...shared,source:'HyperEVM L1Read',height:b.number,hash:b.hash}
  const prices={index:spec.index,mark:60n*10n**18n,oracle:60n*10n**18n}
  return {info,native,tape:{key:c.key,index:spec.index,chain:p.chain,coin:'HYPE',started:time,
   context:{...prices,szDecimals:2,received:time,funding:0},external:{...native,...prices,account:p.account,chain:p.hyper},
   orders:{user:p.account,at:time,all:0},fills:{user:p.account,complete:true,end:time,start:time-86400000,rows:[]}}}
 }
 try{
  mock.timers.enable({apis:['Date'],now:await clock()})
  const advance=async()=>{
   await call('evm_increaseTime',[2])
   await call('anvil_mine',['0x42','0x0'])
   mock.timers.setTime(await clock())
  }
  await advance()
  const g=await C.monitorSnapshot(call,p),ledger=await inventory(call,g,p),t=Date.now()/1000
  const a=S.review(p,g,ledger,t,t+300,100000000000n,{witness:500000n,reconciler:500000n})
  const control=async()=>({stopped:0,emergency_stop:0,review:a.id,breaker:'CLOSED'})
  const io={call,l1:async(m,args)=>m==='eth_chainId'?E.toQuantity(p.hyper):call(m,args)}
  const request={a,io,p,sources,control,records}
  await assert.rejects(S.prepare({...request,control:async()=>({...await control(),stopped:1})}),/EMERGENCY_STOP/)
  await assert.rejects(S.prepare({...request,records:{witness:{}}}),/RECOVERY_REQUIRED/)
  for(const [i,role] of ['witness','reconciler'].entries()){
   const wallet=observers[i]
   assert.equal(wallet.address,p[role])
   const ready=await S.prepare(request)
   assert.equal(ready.role,role)
   assert.equal(ready.risk.exposure,4000000000000000n)
   assert.equal(ready.risk.marginDeficit,true)
   assert.equal(ready.maySign,false)
   const raw=await wallet.signTransaction({chainId:p.chain,to:p.mandate,nonce:Number(ready.review.nonce),
    type:0,data:ready.tx.data,gasLimit:BigInt(ready.fees.ceiling),gasPrice:BigInt(ready.fees.priceWei),value:0n})
   const tx=E.keccak256(raw)
   records[role]={...ready.review,tx}
   const pending=await S.confirm(call,p,a,records[role],role)
   assert.equal(pending.finality,'UNCERTAIN')
   await call('eth_sendRawTransaction',[raw]) // deliberately discard response
   await advance()
   const restored=JSON.parse(JSON.stringify(records[role]))
   const confirmed=await S.confirm(call,p,a,restored,role)
   assert.equal(confirmed.finality,'FINALIZED')
   const receipt=await call('eth_getTransactionReceipt',[tx])
   rows.push({role,tx,block:confirmed.block,gas:Number(receipt.gasUsed),finality:confirmed.finality})
  }
  await assert.rejects(S.prepare(request),/RECOVERY_REQUIRED/)
  const state=await C.monitorSnapshot(call,p)
  assert.equal(state.sequence,g.sequence+1n)
  assert.equal(state.revision,g.revision+2n)
  assert(state.marginFresh&&state.positionFresh&&state.marginDeficit&&!state.paused)
  assert.deepEqual((await inventory(call,state,p)).rows,ledger.rows)
  console.log(JSON.stringify({labOnly:true,chain:c.chain,openPair:rows,sequence:String(state.sequence),revision:String(state.revision),reservesUnchanged:true}))
 }finally{mock.timers.reset();assert.equal(await call('evm_revert',[snap]),true)}
}
