'use strict'
// Public lookup hints only. Nothing here counts as a receipt, finality,
// financial authorization or approval of any subsequent transaction.
const {check}=require('./finality.cjs')
const plan='0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68'
const archive=require('../evidence/deployment-acknowledgments.json')
// Preserve the original audited prefix. Later owner acknowledgments are
// append-only and cannot grant fee exceptions or settle a receipt.
const history=archive.receipts.concat(archive.additionalReceipts??[])
function publicPrefix(p){
 check(archive.chain===p.chain&&archive.planHash===p.planHash,'WRONG_SCOPE')
 const out=[]
 for(const [i,r] of history.entries()){
  if(r.dataHash&&p.actions?.[i]?.dataHash!==r.dataHash)break
  out.push(r.hash)
 }
 return out
}
function scope(p){
 if(p.chain!==99901||p.planHash!==plan)return false
 check(p.roles.treasury==='0x228DD6CfE98D736B2EF5e21e3E9e520528549822'&&p.limits.nonce==='0','WRONG_SCOPE')
 check(p.priceCapWei==='600000000','PRICE_SCOPE_CHANGED')
 return true
}
function recover(p,j,locked,release){
 // Never overwrite a longer, divergent, locked or uncertain local journal.
 const prefix=scope(p)?publicPrefix(p):release?.hashes
 if(!prefix||j.uncertain||locked||j.hashes.length>=prefix.length||
   !j.hashes.every((h,i)=>prefix[i]===h))return j
 return {...j,hashes:prefix.slice()}
}
// An annotation can never authorize a transaction or change its cost.
function acknowledged(p,row){
 const prior=history[row.step-1]
 return scope(p)&&p.chain===archive.chain&&p.planHash===archive.planHash&&row.type===2&&!!prior&&
  (!prior.dataHash||p.actions?.[row.step-1]?.dataHash===prior.dataHash)&&
  ['hash','gasLimit','used','maxWei','priorityWei','effectiveWei'].every(k=>row[k]===prior[k])
}
module.exports={scope,recover,acknowledged}
