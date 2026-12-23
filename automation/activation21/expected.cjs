'use strict'
const {ZeroAddress,encodeBytes32String}=require('./public-ethers.mjs')
function expected(plan){
 const {roles:r,limits:q,mandate}=plan
 const revoked=['Mandate',[ZeroAddress,0n,0n]]
 return [
  [['Paused',[r.treasury]]],
  [],
  [['Permission',[encodeBytes32String('guardians'),r.guardian,1n]],
   ['Permission',[encodeBytes32String('recovery'),r.recoveryAdmin,1n]]],
  [['Risk',[q.minInventory,q.maxInventory,q.maxGrossExposure,q.maxSkew,q.dailyVolumeLimit]]],
  [['Limits',[q.maxPosition,q.maxResidual,q.minMargin,q.dailyLimit]]],
  [['MandateBound',[mandate]]],
  [['PositionInvalidated',[r.treasury,0n]],revoked],
  [revoked]
 ]
}

module.exports={expected}
