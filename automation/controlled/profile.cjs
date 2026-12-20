'use strict'
// Offline review of a specific rotation. This module never unlocks a signer.
const {pins,postRotation,check,vars,reason}=require('../config.cjs')
const {ZeroAddress,ZeroHash}=require('../readonly-ethers.mjs')
const A=require('../rotation.cjs'), C=require('../chain.cjs')
const {stringify}=require('../cycle.cjs')
const fixed=Object.freeze({epoch:1n,roleEpoch:1n,sequence:2n,revision:7n,maxOrder:A.cap,expiry:A.expiry,
 maxPosition:2000000000000000000n,maxResidual:200000000000000000n,dailyLimit:10000000000000000000n,
 dailyUsed:0n,position:0n,margin:0n,minMargin:10000000n,MAX_AGE:300n})
function ready(g,p=postRotation){
 C.verify(g,p)
 check(p.operator===ZeroAddress&&g.operator===ZeroAddress&&g.witness!==g.guardian,'ROLE_COLLISION')
 check(g.active===ZeroHash&&g.pending===0n&&g.attestation===ZeroHash&&g.first.evidence===ZeroHash,'UNSETTLED')
 check(g.positionAt===0n&&g.marginAt===0n&&g.positionFresh===false&&g.marginFresh===false,'RESIDUAL_CREDIT')
 if(p===postRotation)for(const [k,v]of Object.entries(fixed))check(g[k]===v,'POST_ROTATION_DRIFT')
 check(g.witness!==pins.operator&&g.reconciler!==pins.operator&&g.witness!==g.reconciler,'WRONG_SIGNER')
 return true
}
async function confirm(io,review,tx){
 const v=await A.verify(io,review,tx)
 check(v.status==='FINALIZED','UNFINALIZED')
 ready(v.after)
 return {rotation:tx,block:v.block,status:v.status,witness:v.after.witness,reconciler:v.after.reconciler,
  guardian:v.after.guardian,operator:v.after.operator,sequence:v.after.sequence,revision:v.after.revision,
  epoch:v.after.epoch,market:v.after.marketId,paused:v.after.paused,gas:v.after.gas,
  writes:0,maySign:false,environment:vars}
}
if(require.main===module)(async()=>{
 const [path,tx]=process.argv.slice(2)
 check(path&&C.hash(tx),'REVIEW_AND_RECEIPT_REQUIRED')
 const reviewed=JSON.parse(require('node:fs').readFileSync(path,'utf8'))
 const result=await confirm(C.clients(AbortSignal.timeout(90000)),reviewed,tx)
 console.log(stringify(result))
})().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={fixed,ready,confirm}
