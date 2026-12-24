'use strict'
// The Treasury grants one EIP-712 proof round, never a transaction, allowance,
// Operator role or background activity. All four signers recompute this scope.
const E=require('./typed-ethers23.mjs')
const {check,hash}=require('./finality.cjs')
const {permit,validate}=require('./permit234a.cjs')
const swap='SWAP_ATOMIC',pair='RECONCILE_ATOMIC'
const roles=purpose=>['coordinator','witness','reconciler',...(purpose===swap?['reporter','verifier']:[])]
const keys=(o,s)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join()===s.split(' ').sort().join()
const uint=(s,n)=>typeof s==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(s)&&BigInt(s)<1n<<BigInt(n)
function scopeId(p,g,epoch){
 check(Number.isSafeInteger(epoch)&&epoch>0,'BAD_CONTROL')
 return E.id(['Balanca.ManualProofs.v1',p.chain,p.planHash,epoch,g.generation,g.begin_ms,g.end_ms].join('/'))
}
function checkGrant(p,g,checkpoint,epoch){
 check(g.chain===p.chain&&g.plan===p.planHash&&hash(g.finalized_hash)&&g.finalized_hash===checkpoint.hash&&
  g.finalized_number==='0x'+BigInt(checkpoint.height).toString(16)&&Number.isSafeInteger(g.generation)&&
  g.generation>0&&g.grant_id===scopeId(p,g,epoch),'SCOPE_CHANGED')
}
function fields(p,r){
 check([swap,pair].includes(r.purpose)&&E.getAddress(r.trader)===r.trader&&r.trader!==E.ZeroAddress&&
  [0,1].includes(r.buy)&&['size','min_out','max_in'].every(k=>uint(r[k],128))&&
  ['nonce','sequence','revision'].every(k=>uint(r[k],256)),'INVALID_REQUEST')
 if(r.purpose===pair)check(!r.buy&&[r.size,r.max_in,r.min_out].every(x=>x==='0'),'RECONCILE_ONLY')
 else check(BigInt(r.size)>0n&&BigInt(r.size)<=BigInt(p.limits.maxSize)&&
  BigInt(r.min_out)>0n&&BigInt(r.max_in)>0n&&(r.buy?r.min_out===r.size:r.max_in===r.size),'SIZE_LIMIT')
}
function draft(p,checkpoint,status,r,at,seconds){
 fields(p,r)
 check(Number.isSafeInteger(at)&&Number.isInteger(seconds)&&seconds>0&&seconds<=300,'EXPIRY')
 const g={plan:p.planHash,chain:p.chain,generation:status.generation+1,begin_ms:at,end_ms:at+1000*seconds,
  finalized_number:'0x'+BigInt(checkpoint.height).toString(16),finalized_hash:checkpoint.hash,stopped:0,emergency_stop:0}
 g.grant_id=scopeId(p,g,status.epoch)
 const m=permit(p,g,r)
 return {g,request:r,payload:E.TypedDataEncoder.getPayload(m.domain,m.types,m.value)}
}
function authorize(p,checkpoint,status,input,now){
 check(keys(input,'g request')&&keys(input.g,'plan chain generation grant_id begin_ms end_ms finalized_hash finalized_number stopped emergency_stop')&&
  keys(input.request,'purpose trader buy size max_in min_out nonce sequence revision signature'),'INVALID_REQUEST')
 const {g,request:r}=input
 checkGrant(p,g,checkpoint,status.epoch)
 fields(p,r)
 check(/^0x[a-f0-9]{130}$/i.test(r.signature)&&g.generation===status.generation+1&&!status.active,'AUTHORIZATION_CONFLICT')
 const v=validate(p,g,r,now)
 check(now+2000<v.end,'EXPIRED')
 return v
}
function ready(p,s,r,now){
 check(s.verified&&s.planHash===p.planHash&&s.treasury===p.roles.treasury&&s.epoch===s.roleEpoch,'WRONG_RELEASE')
 require('./finality.cjs').fresh(s.block,now)
 check(!s.paused,'MARKET_PAUSED')
 check(s.active===E.ZeroHash&&BigInt(s.pending)===0n&&s.firstEvidence===E.ZeroHash,'ORDER_PENDING')
 check(String(s.nonce)===r.nonce&&String(s.sequence+1n)===r.sequence&&String(s.revision)===r.revision,'STATE_CHANGED')
 if(r.purpose===swap)check(r.buy?s.baseLedger.available>=BigInt(r.size):s.quote.available>=BigInt(r.min_out),'LIQUIDITY')
}
function cancel(p,status){
 check(status.active&&hash(status.grant)&&Number.isSafeInteger(status.generation),'NO_ACTIVE_PERMIT')
 return {domain:{name:'Balanca.Operations',version:'5',chainId:p.chain,verifyingContract:p.amm},
  types:{Revoke:[{name:'plan',type:'bytes32'},{name:'grant',type:'bytes32'},{name:'generation',type:'uint64'}]},
  value:{plan:p.planHash,grant:status.grant,generation:status.generation}}
}
module.exports={draft,fields,checkGrant,authorize,ready,cancel,roles,keys}
