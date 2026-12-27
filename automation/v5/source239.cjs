'use strict'
// Classify evidence failures before inspectTape. No result here grants permission.
// Never accept cached fallback observations in a proof round.
const fatal=new Set(['SOURCE_IDENTITY','WRONG_MARKET','WRONG_CHAIN','L1_INVALID'])
const transport=new Set(['TIMEOUT','RPC_THROTTLED'])
function sourceIssue(t,spec,account){
 if(!t)return 'SOURCE_UNAVAILABLE'
 const ctx=t.context,x=t.external,err=t.errors||{}
 if(t.key!==spec.network.env||t.chain!==spec.network.chain||t.index!==spec.index||t.coin!=='HYPE'||
    (ctx!=null&&(ctx.index!==spec.index||ctx.szDecimals!==2))||
    (x!=null&&(x.chain!==spec.hyper.chain||x.index!==spec.index||!/^0x[0-9a-f]{64}$/.test(x.hash)||/^0x0+$/.test(x.hash)))||
    [err.context,err.external].some(k=>fatal.has(k)))return 'SOURCE_IDENTITY'
 if(account&&((x&&x.account!==account)||(t.account&&t.account.user!==account)||(t.orders&&t.orders.user!==account)))return 'UNVERIFIED_ACCOUNT'
 if(account&&[err.account,err.orders].some(k=>fatal.has(k)||k==='UNVERIFIED_ACCOUNT'))return 'UNVERIFIED_ACCOUNT'
 if(['REORG','BYTECODE_MISMATCH','STALE_SOURCE','INVALID_PRICE'].includes(err.external))return err.external
 if(['SOURCE_OR_VALIDATION_FAILED','RESPONSE_TOO_LARGE','INVALID_CONTEXT'].includes(err.context))return 'INVALID_CONTEXT'
 if(transport.has(err.context))return err.context
 if(!ctx||err.context)return 'CONTEXT_UNAVAILABLE'
 if(!x||err.external)return transport.has(err.external)?err.external:'HYPER_RPC_UNAVAILABLE'
 // A failed read can carry an older cached row. Its user alone proves nothing.
 if(account){
  for(const key of ['account','orders']){
   const why=err[key]
   if(transport.has(why))return why
   if(why==='BACKWARDS_BLOCK')return 'STALE_ACCOUNT'
   if(!t[key]||why)return key==='account'?'ACCOUNT_UNAVAILABLE':'ORDERS_UNAVAILABLE'
  }
 }
 return null
}
// All observation requests must finish before the caller can release the session.
// Never conceal an identity failure behind a faster transient refusal.
function unwrap(results){
 const failed=results.filter(r=>r.status==='rejected')
 if(failed.length){
  const hard=failed.find(r=>['SOURCE_IDENTITY','UNVERIFIED_ACCOUNT','WRONG_CHAIN','BYTECODE_MISMATCH','REORG','INVALID_CONTEXT','SCOPE_DENIED'].includes(r.reason?.error||r.reason?.message))
  throw (hard||failed[0]).reason
 }
 return results.map(r=>r.value)
}
module.exports={sourceIssue,unwrap}
