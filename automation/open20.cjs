'use strict'
const {ZeroHash}=require('./readonly-ethers.mjs')
const {check}=require('./config.cjs')
const {compare}=require('./policy.cjs')

// No authority flows from the paused rehearsal. Info.capture separately rejects open orders.
function evaluate(g,ledger,info,native,p){
 const margin=compare(info,native,p)
 check(!g.paused&&!ledger.paused&&ledger.market===p.market&&g.marketId===p.market,'WRONG_MARKET')
 const [base,usd]=ledger.rows
 for(const [row,token] of [[base,p.base],[usd,p.usd]]){
  check(row.token===token&&row.reserves===row.committed+row.hedge+row.available&&row.available>=0n,'RESERVE_MISMATCH')
 }
 const inventory=base.reserves,position=info.position,exposure=inventory+position
 check(ledger.inventoryDeviation===inventory-ledger.target,'EXPOSURE_MISMATCH')
 const order=g.active!==ZeroHash||g.pending!==0n
 return {profile:'open-v4',market:p.market,epoch:g.epoch,sequence:g.sequence,revision:g.revision,
  block:g.block,inventory,usdc:usd.reserves,position,exposure,margin,inventoryDeviation:ledger.inventoryDeviation,
  order,marginDeficit:margin<g.minMargin,needsReconciliation:!g.positionFresh||!g.marginFresh||g.position!==position||g.margin!==margin,
  next:order?'RESOLVE_ORDER':g.first.observedAt?'RECOVER_WITNESS':'ASSESS_WITNESS',maySign:false,writes:0}
}
function direction(current,position,pending,size,buy){
 const before=current+position,after=before+(buy?-size:size)
 const reduces=(a,b)=>a>0n?b>=0n&&b<a:a<0n?b<=0n&&b>a:false
 return {before,after,projected:after+pending,reduces:reduces(before,after)&&(!pending||reduces(before+pending,after+pending))}
}
// Independently metered dry run. Neither service signing nor a paused grant is reachable.
async function assess(io,p,clock=Date.now){
 const C=require('./chain.cjs'),W=require('./policy.cjs'),start=clock()
 const out={profile:'open-v4',chain:p.chain,market:p.market,historical:true,writes:0,maySign:false,stage:'snapshot'}
 try{
  const g=await C.monitorSnapshot(io.call,p)
  check(g.paused===false,'STATE_CHANGED')
  const ledger=await require('./fleet.cjs').inventory(io.call,g,p)
  Object.assign(out,{stage:'sources',paused:false,sequence:g.sequence,revision:g.revision,block:g.block,ledger})
  const {info,native}=await W.sources(io,p)
  const risk=evaluate(g,ledger,info,native,p)
  Object.assign(out,{risk,role:C.plan(g).action,position:risk.position,free:risk.margin,stage:'observed'})
  if(out.role!=='observe'){
   out.stage='simulation'
   const r=await W.simulate(io,out.role,g,info,native,p)
   out[out.role]={position:info.position,infoTime:info.time,externalHyperEVM:{time:native.time,hash:native.hash,height:native.height},
    method:r.method,gas:r.gas,nonce:r.nonce,simulationBlock:r.simulationBlock,calldataHash:r.calldataHash,balance:r.balance}
   Object.assign(out,{stage:'simulated',blocked:r.blocked,oldestAgeMs:clock()-Math.min(info.time,native.time)})
  }
 }catch(e){out.error=require('./config.cjs').reason(e)}
 out.elapsedMs=clock()-start
 return out
}
module.exports={evaluate,direction,assess}
