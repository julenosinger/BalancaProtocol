'use strict'
// One fresh read of the approved post-rotation profile. No signature or transaction transport.
const C=require('../chain.cjs'),A=require('../rotation.cjs'),W=require('../policy.cjs')
const {check,postRotation:p,reason}=require('../config.cjs')
const {ready}=require('../controlled/profile.cjs')
const {stringify}=require('../cycle.cjs')
const {price,ceiling}=require('../controlled/activation.cjs')
async function inspect(io=C.clients(AbortSignal.timeout(48000)),target=p){
 const started=Date.now()
 const out={started,chain:target.chain,maySign:false,writes:0}
 try{
  const g=await A.details(io.call,await C.snapshot(io.call,target),target)
  ready(g,target)
  Object.assign(out,{block:g.block,sequence:g.sequence,revision:g.revision,epoch:g.epoch,paused:g.paused,
   guardian:g.guardian,witness:g.witness,reconciler:g.reconciler,operator:g.operator,gas:g.gas,
   margin:g.margin,minimum:g.minMargin,position:g.position,pending:g.pending,first:g.first.evidence,
   riskBreach:g.riskBreach,marginDeficit:g.marginDeficit})
  const roles=['witness','reconciler']
  const [v,gasPrice,nonces]=await Promise.all([W.sources(io,target),io.call('eth_gasPrice'),
   Promise.all(roles.map(role=>Promise.all(['latest','pending'].map(
    tag=>io.call('eth_getTransactionCount',[target[role],tag]).then(C.quantity))))),
   C.canonical(io.call,g.block)])
  W.compare(v.info,v.native,target)
  Object.assign(out,{gasPrice:C.quantity(gasPrice),nonces:Object.fromEntries(roles.map((k,i)=>[k,nonces[i]])),
   info:{time:v.info.time,hash:v.info.responseHash,position:v.info.position,free:v.info.free,openOrders:0},
   external:{time:v.native.time,block:v.native.height,hash:v.native.hash,position:v.native.position,free:v.native.free}})
  check(v.info.position===0n&&v.info.free===0n&&g.riskBreach&&g.marginDeficit,'RECORD_ONLY')
  check(nonces.every(([a,b])=>a===b),'NONCE_BUSY')
  check(out.gasPrice>0n&&out.gasPrice<=price&&roles.every(role=>g.gas[role]>=ceiling),'SESSION_BUDGET')
  out.checked=true
 }catch(e){out.error=reason(e)}
 out.elapsedMs=Date.now()-started
 return out
}
if(require.main===module)inspect().then(x=>console.log(stringify(x)))
module.exports={inspect}
