'use strict'
// No key material leaves the private service. Reconciler preflight does not stand in for its future transaction.
const C=require('../chain.cjs'),W=require('../policy.cjs'),B=require('./bridge.cjs')
const {check,reason,postRotation:p}=require('../config.cjs')
const identity=require('../key-preflight.cjs')
const P=require('../../vault/positions.cjs')
async function inspect(role,env,target){
 const t=Date.now(),times={}
 try{
  const io=B.ports(target,p,AbortSignal.timeout(25000))
  const g=await C.snapshot(io.call,p)
  identity.checkIdentity(role,identity.secretFor(env,role),g,p)
  check(g.operator===p.operator&&g.witness!==g.guardian&&g.gas[role]>0n,'SIGNER_UNAVAILABLE')
  times.snapshot=Date.now()-t
  const action=C.plan(g).action
  const out={matched:true,role,sequence:String(g.sequence),revision:String(g.revision),epoch:String(g.epoch),
   balance:String(g.gas[role]),fingerprint:C.fingerprint(g),block:g.block,action,stage:'authorized',times,maySign:false}
  if(action!==role)return out
  const {info,native}=await W.sources(io,p)
  times.sources=Date.now()-t-times.snapshot
  // A divergent price blocks the active release. Keep the read-only call and its evidence for diagnosis.
  const quotes=await B.pricesAt(io,native,p)
  times.quotes=Date.now()-t-times.snapshot-times.sources
  const sim=await W.simulate(io,role,g,info,native,p)
  times.simulation=Date.now()-t-times.snapshot-times.sources-times.quotes
  check(!sim.blocked,sim.blocked)
  check(info.position===0n&&info.free===0n&&P.fresh(info.time)&&P.fresh(native.time),'RECORD_ONLY')
  return {...out,stage:'simulated',blocked:quotes.divergent?'DIVERGENT_PRICE':null,method:sim.method,selector:sim.selector,hash:sim.calldataHash,
   infoHash:info.responseHash,infoTime:info.time,position:String(info.position),free:String(info.free),
   externalHyperEVM:{height:native.height,hash:native.hash,time:native.time,markRaw:String(quotes.mark),oracleRaw:String(quotes.oracle)},
   gas:String(sim.gas),gasPrice:String(sim.gasPrice),nonce:String(sim.nonce),simulationBlock:sim.simulationBlock,openOrders:0}
 }catch(e){return {role,stage:'blocked',error:reason(e),maySign:false,times}}
}
module.exports={inspect}
