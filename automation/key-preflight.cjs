'use strict'
// Private role check only. Never import in the coordinator or frontend.
const {computeAddress,getAddress}=require('./identity-ethers.mjs')
const {check,pins}=require('./config.cjs')
function derive(role,value,expected){
 check(['witness','reconciler'].includes(role),'UNSUPPORTED_ROLE')
 check(typeof value==='string'&&/^0x[0-9a-f]{64}$/i.test(value),'MISSING_OR_INVALID_KEY')
 let who
 try{who=computeAddress(value)}catch{check(false,'INVALID_KEY')}
 check(who===getAddress(expected[role]),'KEY_MISMATCH')
 return who
}
// An exact match reveals only a Boolean. Never echo a mismatched address or an ethers error.
function matches(env,role){
 try{return derive(role,secretFor(env,role),require('./config.cjs').postRotation)!==undefined}
 catch{return false}
}
function checkIdentity(role,value,live,expected=pins){
 check(['witness','reconciler'].includes(role),'UNSUPPORTED_ROLE')
 check(live[role]!==live.guardian,'GUARDIAN_KEY_FORBIDDEN')
 const who=derive(role,value,expected)
 check(who===getAddress(live[role]),'KEY_MISMATCH')
 for(const k of ['treasury','guardian','recoveryAdmin','account','operator','reporter','verifier','witness','reconciler']){
  if(k!==role)check(who!==getAddress(live[k]),'ROLE_COLLISION')
 }
 return who
}
const names=typeof ROLE23==='string'?{[ROLE23]:SECRET23}:{witness:'WITNESS_PRIVATE_KEY',reconciler:'RECONCILER_PRIVATE_KEY'}
function publicPolicy(env,role){
 check(Object.hasOwn(names,role),'UNSUPPORTED_ROLE')
 const {vars,validate}=require('./config.cjs')
 const fields=Object.keys(vars)
 check(Object.keys(env).every(k=>fields.includes(k)||k===names[role]),'UNEXPECTED_SECRET')
 // Inspecting a dry run must never load the secret, even if provisioned early.
 const plain=Object.fromEntries(fields.map(k=>[k,env[k]]))
 validate(plain)
 return plain
}
function secretFor(env,role){
 publicPolicy(env,role)
 const key=env[names[role]]
 check(typeof key==='string'&&/^0x[0-9a-f]{64}$/i.test(key),'MISSING_OR_INVALID_KEY')
 return key
}
module.exports={matches,checkIdentity,secretFor,publicPolicy}
