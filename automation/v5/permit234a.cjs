'use strict'
// Shared EIP-712 codec used by the wallet, coordinator and every proof role.
const E=require('./typed-ethers23.mjs'),{check,hash}=require('./finality.cjs')
const issueTypes={Permit:['bytes32 plan','bytes32 grant','uint64 generation','uint64 begin','uint64 end',
 'bytes32 checkpoint','uint64 height','string purpose','address trader','bool buy','uint128 size','uint128 maxIn',
 'uint128 minOut','uint256 nonce','uint256 sequence','uint256 revision'].map(k=>{
  const [type,name]=k.split(' ');return {type,name}
 })}
function permit(p,g,row){
 const domain={name:'Balanca.Operations',version:'5',chainId:p.chain,verifyingContract:p.amm}
 const value={plan:p.planHash,grant:g.grant_id,generation:g.generation,begin:g.begin_ms,end:g.end_ms,
  checkpoint:g.finalized_hash,height:g.finalized_number,purpose:row.purpose,trader:row.trader,buy:!!row.buy,
  size:row.size,maxIn:row.max_in,minOut:row.min_out,nonce:row.nonce,sequence:row.sequence,revision:row.revision}
 return {domain,types:issueTypes,value}
}
function validate(p,g,r,now){
 check(g&&r&&g.chain===p.chain&&g.plan===p.planHash&&g.stopped===0&&g.emergency_stop===0&&hash(g.grant_id)&&
  g.generation>0&&hash(g.finalized_hash)&&Number.isSafeInteger(g.begin_ms)&&Number.isSafeInteger(g.end_ms)&&
  now>=g.begin_ms&&now<g.end_ms&&g.end_ms-g.begin_ms<=300000,'STOP_OR_EXPIRED')
 const {domain,types,value:v}=permit(p,g,r)
 check(E.verifyTypedData(domain,types,v,r.signature)===p.roles.treasury,'TREASURY_REQUIRED')
 check(E.getAddress(v.trader)===v.trader&&v.trader!==E.ZeroAddress&&typeof r.buy==='number'&&[0,1].includes(r.buy),'TRADER')
 const n=BigInt(v.size)
 if(v.purpose==='SWAP_ATOMIC')check(n>0n&&n<=BigInt(p.limits.maxSize)&&BigInt(v.maxIn)>0n&&BigInt(v.minOut)>0n,'SIZE_LIMIT')
 else if(v.purpose==='RECONCILE_ATOMIC')check(!v.buy&&n===0n&&BigInt(v.maxIn)===0n&&BigInt(v.minOut)===0n,'RECONCILE_ONLY')
 else check(v.purpose==='HEDGE_IOC'&&v.trader===p.roles.operator&&n>0n&&BigInt(v.maxIn)>0n&&BigInt(v.minOut)>0n,'HEDGE_ONLY')
 return v
}
module.exports={permit,validate}
