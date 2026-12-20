'use strict'
const {pins,postRotation,check,release}=require('./config.cjs')
// A diagnostic, never a grant. Kept in the DO and D1 only, not in HTTP summaries.
// Changing a Secret requires re-running this audit with a new reviewed release identifier.
async function evaluate(env,guard){
 const result={release,maySign:false}
 for(const role of ['witness','reconciler']){
  await guard()
  const reply=await env[role.toUpperCase()].identityMatch()
  check(reply?.role===role&&reply.maySign===false&&typeof reply.matched==='boolean'&&
   Object.keys(reply).sort().join(',')==='matched,maySign,role','INVALID_IDENTITY_RESPONSE')
  result[role]=reply.matched
 }
 await guard()
 return result
}
function authority(g){
 return {amm:g.vault,mandate:g.hedgeMandate,witness:g.witness,reconciler:g.reconciler,
  guardian:g.guardian,operator:g.operator,revision:g.revision,
  witnessAuthorized:g.witness===postRotation.witness&&g.guardian!==g.witness,
  reconcilerAuthorized:g.reconciler===pins.reconciler&&g.reconciler!==g.witness,
  operatorRevoked:g.operator===postRotation.operator,maySign:false}
}
module.exports={evaluate,authority}
