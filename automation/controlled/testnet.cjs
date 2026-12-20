'use strict'
// Offline release candidate. Never imported by the deployed coordinator, the
// post-rotation monitor or the browser. No fetch handler or externally supplied tx.
const {check,pins,postRotation,vars}=require('../config.cjs')
const {makePlan,checkGrant,privateRole}=require('./one-cycle.cjs')
const A=require('../rotation.cjs'),C=require('../chain.cjs'),W=require('../policy.cjs')
const {Transaction}=require('../../vault/node_modules/ethers')

// A fixed, separately audited release is required. HTTP, D1, environment changes
// and even a valid Treasury rotation cannot arm this candidate.
const approval=null
function locked(env){
 check(approval!==null&&env.AUTOMATION_ENABLED==='true'&&env.DRY_RUN==='false'&&
  env.MAX_DAILY_WRITES==='1'&&env.AUTO_HEDGE_ENABLED==='false','PUBLIC_RELEASE_LOCKED')
 for(const k of Object.keys(vars))if(!['AUTOMATION_ENABLED','DRY_RUN','MAX_DAILY_WRITES'].includes(k))
  check(env[k]===vars[k],'WRONG_ENVIRONMENT')
}
async function createService(role,env,storage,control,witnessProof){
 locked(env)
 check(role==='witness'||role==='reconciler','WRONG_ROLE')
 const secret=role.toUpperCase()+'_PRIVATE_KEY'
 check(Object.keys(env).every(k=>Object.hasOwn(vars,k)||k===secret),'UNEXPECTED_SECRET')
 const read=()=>C.clients(AbortSignal.timeout(42000))
 // Both role stores must be primed against the finalized pre-cycle state.
 // A restart after Witness inclusion must not expect an empty first again.
 const key=postRotation.market+'/approval/'+role
 const prior=storage.kv.get(key)
 let a
 if(prior){
  a=Object.freeze({...prior,limits:Object.freeze({...prior.limits})})
  checkGrant(a,postRotation)
  const io=read()
  const [r,block,final]=await Promise.all([io.call('eth_getTransactionReceipt',[a.rotation]),
   io.call('eth_getBlockByNumber',[a.block,false]),io.call('eth_getBlockByNumber',['finalized',false])])
  check(r?.transactionHash===a.rotation&&r.status==='0x1'&&r.blockNumber===a.block&&
   block?.hash===r.blockHash&&block?.number===a.block&&block.transactions.includes(a.rotation)&&
   C.quantity(final.number)>=C.quantity(a.block),'ROTATION_REORG')
  await C.canonical(io.call,block)
 }else{
  const verified=await A.verify(read(),approval.review,approval.rotation,pins)
  a=makePlan(verified,postRotation,approval.expires,approval.generation,approval.budgets)
  checkGrant(a,postRotation)
  check(!storage.kv.get(key),'CONCURRENT_APPROVAL')
  storage.kv.put(key,a)
 }
 // One attempt only. An interrupted response leaves the precommitted tx hash
 // in the per-service ledger. Recovery uses read-only receipt inspection.
 const submit=async raw=>{
  locked(env)
  const tx=Transaction.from(raw)
  check(tx.to===pins.mandate&&tx.chainId===99801n&&tx.from===postRotation[role]&&tx.value===0n&&
   tx.data.startsWith(W.selectors[role])&&tx.gasLimit<=pins.gasCeiling&&
   tx.gasLimit*tx.gasPrice<=BigInt(a.limits[role]),'INVALID_INTENT')
  try{
   const r=await fetch(C.network.rpcURL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(7500),
    headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_sendRawTransaction',params:[raw]})})
   const body=r.ok?await r.json():null
   check(body?.id===1&&body.jsonrpc==='2.0'&&!body.error&&body.result===tx.hash,'UNCERTAIN')
   return tx.hash
  }catch{check(false,'UNCERTAIN')}
 }
 return privateRole(role,a,postRotation,{kv:storage.kv,reads:read,control,witnessProof,
  rpcSeconds:approval.rpcSeconds,sources:io=>W.sources(io,postRotation),privateValue:()=>env[secret],submit})
}
module.exports={createService}
