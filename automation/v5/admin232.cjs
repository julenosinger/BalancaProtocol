'use strict'
// Called by the authenticated administration process against its own D1 binding.
// No HTTP handler, credential input or automatic release of an emergency stop.
const {permit,validate}=require('./operations232.cjs'),{check,hash,assertPair}=require('./finality.cjs')
const {getAddress,verifyTypedData,TypedDataEncoder}=require('./typed-ethers23.mjs')
const names={SWAP_ATOMIC:['witness','reconciler','reporter','verifier','coordinator'],
 RECONCILE_ATOMIC:['witness','reconciler','coordinator'],HEDGE_IOC:['operator']}
function prepare(p,grants,scope,request){
 check(!grants.some(x=>x.emergency_stop||!x.stopped||x.chain!==p.chain||x.plan!==p.planHash),'STOP_NOT_CLEARED')
 check(hash(scope.id)&&scope.ms>0&&scope.ms<=300000&&Number.isSafeInteger(scope.at)&&hash(scope.finalizedHash)&&
  /^0x[0-9a-f]+$/.test(scope.height),'GRANT')
 const g={plan:p.planHash,chain:p.chain,grant_id:scope.id,begin_ms:scope.at,end_ms:scope.at+scope.ms,
  generation:1+Math.max(0,...grants.map(x=>x.generation)),finalized_hash:scope.finalizedHash,
  finalized_number:scope.height,stopped:0,emergency_stop:0}
 const roles=names[request.purpose]
 check(Array.isArray(roles)&&getAddress(request.trader)===request.trader,'INVALID_REQUEST')
 const m=permit(p,g,request)
 return {g,roles,request,payload:TypedDataEncoder.getPayload(m.domain,m.types,m.value)}
}
async function review(provider,p,admin){
 // Only prompted by an explicit administration action. Never use the swap trader.
 const read=(method,params=[])=>provider.request({method,params})
 async function account(){
  const [chain,users]=await Promise.all([read('eth_chainId'),read('eth_accounts')])
  check(+chain===p.chain&&getAddress(users[0])===p.roles.treasury,'TREASURY_REQUIRED')
 }
 await account()
 const {domain,types,value}=permit(p,admin.g,admin.request)
 const data=TypedDataEncoder.getPayload(domain,types,value)
 check(JSON.stringify(data)===JSON.stringify(admin.payload),'REVIEW_AGAIN')
 const signature=await read('eth_signTypedData_v4',[p.roles.treasury,JSON.stringify(data)])
 await account()
 check(verifyTypedData(domain,types,value,signature)===p.roles.treasury,'INVALID_SIGNATURE')
 return {...admin,request:{...admin.request,signature}}
}
async function install(db,p,role,{g,request:r},views,now=Date.now()){
 const v=validate(p,g,r,now)
 check(names[v.purpose].includes(role)&&views.length===2,'ROLE_ISOLATION')
 assertPair(...views)
 check(views.every(x=>x.chain===p.chain&&x.inclusion.number===g.finalized_number&&x.inclusion.hash===g.finalized_hash),
  'BAD_FINALIZED_CHECKPOINT')
 // A changed generation or an emergency is never overwritten. A quorum
 // cannot finish until each role has the matching Treasury permit.
 const key=[p.planHash,p.chain,role]
 const result=await db.batch([
  db.prepare('INSERT INTO v5_grant VALUES(?,?,?,?,?,?,?,?,?,0,0) ON CONFLICT(plan,chain,role) DO UPDATE SET '+
   'grant_id=excluded.grant_id,begin_ms=excluded.begin_ms,end_ms=excluded.end_ms,generation=excluded.generation,'+
   'finalized_hash=excluded.finalized_hash,finalized_number=excluded.finalized_number,stopped=0 '+
   'WHERE stopped=1 AND emergency_stop=0 AND generation<excluded.generation')
   .bind(...key,g.grant_id,g.begin_ms,g.end_ms,g.generation,g.finalized_hash,g.finalized_number),
  db.prepare('INSERT INTO v5_policy SELECT plan,chain,role,grant_id,?,?,?,?,?,?,?,?,?,? FROM v5_grant '+
   'WHERE plan=? AND chain=? AND role=? AND grant_id=? AND generation=? AND stopped=0 AND emergency_stop=0')
   .bind(r.purpose,r.trader,r.buy,r.size,r.max_in,r.min_out,r.nonce,r.sequence,r.revision,r.signature,...key,g.grant_id,g.generation)
 ])
 check(result.every(x=>x.meta.changes===1),'ACTIVATION_CONFLICT')
}
async function stop(db,p,emergency=true){
 return db.prepare('UPDATE v5_grant SET stopped=1, emergency_stop=max(emergency_stop,?), generation=generation+1 WHERE plan=? AND chain=?')
  .bind(emergency?1:0,p.planHash,p.chain).run()
}
module.exports={prepare,review,install,stop}
