'use strict'
// Exact V4 genesis events. System logs are outside the two protocol addresses.
const E=require('../../vault/node_modules/ethers')
const {a,h,hash}=require('../chain.cjs')
const {check}=require('../config.cjs')
function expected(plan){
 const {roles:r,limits:q,mandate}=plan
 const revoked=['Mandate',[E.ZeroAddress,0n,0n]]
 return [
  [['Paused',[r.treasury]]],
  [],
  [['Permission',[E.encodeBytes32String('guardians'),r.guardian,1n]],
   ['Permission',[E.encodeBytes32String('recovery'),r.recoveryAdmin,1n]]],
  [['Risk',[q.minInventory,q.maxInventory,q.maxGrossExposure,q.maxSkew,q.dailyVolumeLimit]]],
  [['Limits',[q.maxPosition,q.maxResidual,q.minMargin,q.dailyLimit]]],
  [['MandateBound',[mandate]]],
  [['PositionInvalidated',[r.treasury,0n]],revoked],
  [revoked]
 ]
}
function verifyEvents(plan,index,receipt){
 const eventList=expected(plan)[index]
 const target=plan.actions[index].to||(index?plan.mandate:plan.amm)
 const abi=target===plan.amm?a:h
 check(receipt.status==='0x1'&&Array.isArray(receipt.logs)&&hash(receipt.blockHash)&&hash(receipt.transactionHash),'INVALID_RECEIPT')
 const logs=receipt.logs.filter(l=>[plan.amm,plan.mandate].includes(E.getAddress(l.address)))
 check(eventList.length===logs.length,'EVENT_COUNT')
 return logs.map((log,i)=>{
  const [name,args]=eventList[i]
  const ev=abi.encodeEventLog(abi.getEvent(name),args)
  check(E.getAddress(log.address)===target&&log.removed!==true&&log.blockHash===receipt.blockHash&&
   log.transactionHash===receipt.transactionHash&&log.blockNumber===receipt.blockNumber&&
   ev.data===log.data&&ev.topics.length===log.topics.length&&ev.topics.every((x,j)=>log.topics[j]===x),'EVENT_MISMATCH')
  const decoded=abi.parseLog(log)
  return {address:target,name:decoded.name,args:Array.from(decoded.args),index:log.logIndex}
 })
}
module.exports={expected,verifyEvents}
