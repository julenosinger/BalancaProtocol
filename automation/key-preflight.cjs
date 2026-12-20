'use strict'
// Offline, address-only preflight for a future separately approved signer.
// Never import this file into the coordinator or Phase 1 deployments.
const {computeAddress,getAddress}=require('../vault/node_modules/ethers')
const {check,pins}=require('./config.cjs')
function checkIdentity(role,value,live,expected=pins){
 check(['witness','reconciler'].includes(role),'UNSUPPORTED_ROLE')
 check(typeof value==='string'&&/^0x[0-9a-f]{64}$/i.test(value),'MISSING_OR_INVALID_KEY')
 check(live[role]!==live.guardian,'GUARDIAN_KEY_FORBIDDEN')
 let who
 try{who=computeAddress(value)}catch{check(false,'INVALID_KEY')}
 check(who===getAddress(expected[role])&&who===getAddress(live[role]),'KEY_MISMATCH')
 for(const k of ['treasury','guardian','recoveryAdmin','account','operator','reporter','verifier','witness','reconciler']){
  if(k!==role)check(who!==getAddress(live[k]),'ROLE_COLLISION')
 }
 return who
}
module.exports={checkIdentity}
