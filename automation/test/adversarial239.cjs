'use strict'
// Admission failures use real balances, allowances and V5 contracts on local
// Anvil. Transport faults are injected deliberately, never treated as fills.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {lab}=require('./lab239.cjs')
const {create}=require('../settlement239/relay.cjs')
const codec=require('../../vault/intent239.cjs')
const ui=require('../../vault/intent239-ui.cjs')
const abi=require('../v5/out/IntentSettlement239.sol/IntentSettlement239.json').abi
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function exercise(l){
 const {config:c,primary,audit,signer,router,pool}=l
 const input=l.tokens[0]
 const q={buy:false,size:100000000000000n,budget:100000000000007n,minOut:6000n,maxPoolFee:12n,slippageBps:50}
 for(const fault of ['EMPTY','INSUFFICIENT','AMM_ONLY','REJECTED','CANCEL','UNFUNDED','CANDLES','QUORUM','MARGIN','LIQUIDITY','ADVERSE','DUPLICATE_PROOF','TOO_LATE']){
  const w=await l.wallet(),owner=w.address
  const trader=codec.predict(c.router,c.implementation,owner)
  const dest=fault==='AMM_ONLY'?pool.target:trader
  await l.receipt(input.connect(w).approve(dest,q.budget))
  if(fault==='EMPTY'||fault==='INSUFFICIENT'){
   const bal=await input.balanceOf(owner)
   await l.receipt(input.connect(w).transfer(signer.address,fault==='EMPTY'?bal:bal-q.budget+1n))
  }
  await l.call('evm_mine')
  const now=(await primary.getBlock('latest')).timestamp
  const i=codec.terms(c,owner,{...q,minOut:fault==='ADVERSE'?10000n:q.minOut},
   {nonce:0,marketNonce:0,timestamp:now,paused:false})
  const before=await input.balanceOf(owner),sequence=await pool.revision()
  const packet={intent:i,signature:await w.signTypedData(codec.encode(c,i).domain,codec.types,i)}
  let proofs=0,signs=0
  const proof=async req=>{
   proofs++
   if(fault==='CANDLES')return {error:'STALE_CANDLES'}
   if(fault==='QUORUM')return {error:'SIGNER_UNAVAILABLE'}
   if(fault==='MARGIN')return {error:'MARGIN_INSUFFICIENT'}
   if(fault==='LIQUIDITY')return {error:'LIQUIDITY'}
   await l.call('evm_mine')
   const b=await l.clients.proof(req)
   assert(!b.error,b.error)
   if(fault==='DUPLICATE_PROOF')b.signatures[3]=b.signatures[1]
   if(fault==='TOO_LATE')b.expires=Date.now()-1
   return b
  }
  const relay=create({file:':memory:',primary,audit,abi,config:c,proof,price:async()=>fault!=='UNFUNDED',
   signer:{address:signer.address,signTransaction:async()=>{signs++;throw Error('unexpected sign')}}})
  try{
   let status='REJECTED_BEFORE_PROOFS'
   if(fault==='REJECTED'){
    let delivered=0
    const ctx={provider:{request:async({method})=>method==='eth_accounts'?[owner]:E.toQuantity(c.chain)},
     owner,c,valid:()=>true,providers:[primary,audit],records:()=>[],remote:{add:()=>{delivered++}}}
    await assert.rejects(ui.perform(ctx,q,{ask:async()=>true,handoff:async()=>{throw Object.assign(Error('rejected'),{code:4001})}}),{code:4001})
    assert.equal(delivered,0)
   }else if(['EMPTY','INSUFFICIENT','AMM_ONLY'].includes(fault)){
    await assert.rejects(relay.add(packet),/funding/)
   }else{
    const row=await relay.add(packet)
    if(fault==='CANCEL')await l.receipt(router.connect(w).cancel(i.nonce))
    await relay.tick()
    const result=relay.status(row.id)
    assert.equal(result.hash,null)
    status=result.stage+' '+result.reason
    const wanted={CANDLES:'QUEUED STALE_CANDLES',QUORUM:'QUEUED SIGNER_UNAVAILABLE',
     UNFUNDED:'REFUSED UNFUNDED',ADVERSE:'REFUSED OUTSIDE_LIMITS',MARGIN:'REFUSED PROOF_REFUSED',
     LIQUIDITY:'REFUSED PROOF_REFUSED',DUPLICATE_PROOF:'REFUSED EVIDENCE',TOO_LATE:'QUEUED EXPIRED_PROOF'}
    if(fault==='CANCEL')assert.equal(result.stage,'REFUSED')
    else assert.equal(status,wanted[fault])
    assert.equal(proofs,['CANCEL','UNFUNDED'].includes(fault)?0:1)
    if(result.stage==='QUEUED')assert.equal(await relay.tick(),undefined)
   }
   assert.equal(signs,0)
   assert.equal(await input.balanceOf(owner),before)
   assert.equal(await input.balanceOf(trader),0n)
   assert.equal(await pool.nonces(trader),0n)
   assert.equal(await pool.revision(),sequence)
   assert.equal(await router.nonces(owner),fault==='CANCEL'?1n:0n)
   console.log('REFUSAL239',c.chain,fault,JSON.stringify({status,proofs,signs}))
  }finally{relay.close()}
  if(['ADVERSE','DUPLICATE_PROOF'].includes(fault))await sleep(1600)
 }
}
async function main(){
 const l=await lab(process.argv[2])
 try{await exercise(l)}finally{await l.close()}
}
main().catch(e=>{console.error(e.shortMessage||e.message.slice(0,210),e.stack.split('\n').slice(1,5).map(x=>x.slice(0,150)));process.exit(1)})
