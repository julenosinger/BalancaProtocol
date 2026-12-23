'use strict'
// Public lookup hints only. Nothing here counts as a receipt, finality,
// financial authorization or approval of any subsequent transaction.
const {check}=require('./finality.cjs')
const plan='0x472abae314b800027442739ce62481a0da3e3148474ee82f7b399da3cfc91d68'
const hashes=Object.freeze([
 "0x46c8a9749f7f297ceb31e31726ddd6e6ab3edb1f8430fb6e5834d87e6df75cc7",
 "0xddfd85edf821f4a6fc33ee6afb93ed3d38ca0abc635cdc6db472ee61aa83d17c",
 "0xb0ac29af0868d0cc3467b58f384d0cecb2870d88d8693ea719936ecf9c7b3b55"
])
function scope(p){
 if(p.chain!==99901||p.planHash!==plan)return false
 check(p.roles.treasury==='0x228DD6CfE98D736B2EF5e21e3E9e520528549822'&&p.limits.nonce==='0','WRONG_SCOPE')
 check(p.priceCapWei==='600000000','PRICE_SCOPE_CHANGED')
 return true
}
function recover(p,j,locked,archive){
 const prefix=scope(p)?hashes:archive?.hashes
 if(!prefix||j.uncertain||locked||j.hashes.length>=prefix.length||
   !j.hashes.every((h,i)=>prefix[i]===h))return j
 return {...j,hashes:prefix.slice()}
}
// Acknowledgment is tied to the three historical transactions and exact
// quantities. It is a display annotation, never consulted by a signing check.
const known=[
 ['12394979','8197095','715000000','0','500100000'],
 ['5759577','3808324','715300000','0','500000000'],
 ['161790','106853','715100000','10000','500010000']
]
function acknowledged(p,row){
 const i=row.step-1
 return scope(p)&&hashes[i]===row.hash&&row.type===2&&known[i]?.every((value,j)=>
  value===[row.gasLimit,row.used,row.maxWei,row.priorityWei,row.effectiveWei][j])
}
module.exports={scope,recover,acknowledged}
