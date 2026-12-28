'use strict'
const a=require('node:assert/strict'),{test}=require('node:test')
const {describe}=require('../../vault/refusal2312.cjs')
const {pending}=require('../../vault/intent239-ui.cjs')
const row={stage:'AUTHORIZED',id:'0x'+'1'.repeat(64),reason:'REFUSED',refusalCode:'RPC_THROTTLED'}
test('a refusal does not resolve a signed order or free a nonce',()=>{
 for(const stage of ['AUTHORIZED','DELIVERY_UNCERTAIN']){
  const r={...row,stage}
  a(pending(r))
  a.match(describe(r,false),/RPC_THROTTLED.*Do not resend/)
  a.match(describe(r,true),/Acompanhe a Atividade.*Não reenvie/)
  a.doesNotMatch(describe(r,false),/Expiry verified|AUTHORIZED/)
 }
})
test('unknown provider detail is not reflected and no receipt is invented',()=>{
 const r={...row,refusalCode:'unknown private upstream text'}
 a.doesNotMatch(describe(r,false),/unknown private|Expired|verified\./)
 a.match(describe({...r,stage:'EXPIRED'},true),/Expiração confirmada/)
 for(const change of [{hash:row.id},{cancelHash:row.id},{stage:'FINALIZED'},{reason:'OTHER'},{id:null}]){
  a.equal(describe({...r,...change},false),'')
 }
})
test('budget, simulation, gas and proof failures have distinct labels in both languages',()=>{
 for(const pt of [true,false]){
  const words=['OUTSIDE_LIMITS','CALL_EXCEPTION','GAS_CAP','PROOF_REFUSED'].map(refusalCode=>describe({...row,refusalCode},pt).split(' (')[0])
  a.equal(new Set(words).size,4)
 }
})
