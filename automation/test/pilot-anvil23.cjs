'use strict'
const Q=require('../v5/quorum23.cjs'),{rig,empty}=require('./pilot-fixture23.cjs')
const assert=require('node:assert/strict')
module.exports=async function({p,people,h,amm,invoke,call,anchor}){
 const base=+(await call('eth_getBlockByNumber',['latest',false])).timestamp
 // Source fixtures follow the disposable EVM clock, which can differ from wall time after snapshot rollback.
 await call('evm_setNextBlockTimestamp',[base+3]);await call('evm_mine')
 const begin=Date.now(),clock=()=>1000*(base+3)+Date.now()-begin
 const cfg={...p,genesis:{marketId:await h.marketId(),revision:String(await amm.revision())}}
 const state=empty(cfg,clock(),anchor)
 assert.equal(+cfg.genesis.revision,state.revision)
 assert.equal(await h.sequence(),1n)
 const {args,saved}=rig(cfg,people,state,clock)
 const t=Date.now(),q=await Q.aggregate(args)
 const values=[q.order,q.pair,q.prices,q.signatures]
 await call('evm_setNextBlockTimestamp',[Math.floor(clock()/1000)+1]);await call('evm_mine')
 const treasury=p.roles.treasury
 const {simulate,confirmed}=require('../v5/receipt23.cjs')
 const F=require('../v5/finality.cjs')
 const header=async()=>call('eth_getBlockByNumber',['latest',false])
 const current=await header()
 const prepared=await simulate(cfg,{...state,block:current},q,call,()=>+current.timestamp*1000)
 assert.equal(prepared.maySign,false)
 const expected=await amm.connect(people.treasury).recordPilot.staticCall(...values)
 const r=await invoke(treasury,amm,'recordPilot',values)
 assert.equal(saved.size,4)
 assert.equal(prepared.digest,expected)
 const after={block:await header(),pilotDigest:await amm.pilotDigest(),paused:await amm.paused(),sequence:await h.sequence(),
  revision:await amm.revision(),referenceTime:await amm.referenceTime(),nonce:await amm.nonces(treasury),
  economicExposure:await amm.economicExposure(),usdc:await amm.available(p.tokens?.[1]||await amm.usd()),
  marginFresh:await h.marginFresh(),operator:await h.operator()}
 await call('anvil_mine',['0x42','0x0'])
 const tx=await call('eth_getTransactionByHash',[r.hash])
 const journals=await Promise.all(['localA','localB'].map(async id=>{
  const j=F.start(p.chain,r.hash,null,id)
  const view=await F.readView(j,rows=>Promise.all(rows.map(([m,a])=>call(m,a))))
  return F.advance(j,view,+view.latest.timestamp*1000)
 }))
 const result=confirmed(prepared,...journals,tx,r.receipt,after)
 assert.equal(result.state,'FINALIZED_PAUSED_PROOF')
 assert.throws(()=>confirmed(prepared,...journals,tx,r.receipt,{...after,sequence:2}),/PARTIAL/)
 assert.throws(()=>confirmed(prepared,...journals,tx,{...r.receipt,logs:[]},after),/PILOT_EVENT/)
 const event=amm.interface.parseLog(r.receipt.logs[0])
 assert.equal(event.name,'PilotVerified');assert.equal(event.args.digest,expected)
 assert.equal(await amm.pilotDigest(),expected)
 assert.equal(await h.sequence(),1n);assert.equal(await amm.paused(),true)
 assert.equal(await amm.nonces(treasury),0n);assert.equal(await amm.economicExposure(),0n)
 assert.equal(await h.marginFresh(),false)
 await assert.rejects(amm.connect(people.treasury).recordPilot.staticCall(...values),/pilot closed/)
 return {scope:'LOCAL_FIXTURES_ONLY',signatures:q.signatures.length,gas:r.gas,hash:r.hash,block:r.block,digest:expected,
  estimatedGas:prepared.gas,finality:result.state,sequenceUnchanged:true,paused:true,elapsedToReceipt:Date.now()-t,assemblyMs:q.elapsed,inclusionMs:r.elapsed}
}
