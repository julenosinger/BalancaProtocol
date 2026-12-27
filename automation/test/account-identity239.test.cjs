'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {sourceIssue}=require('../v5/source239.cjs')
const {failure}=require('../v5/failure235.cjs')
const spec={network:{env:'mainnet',chain:99901},hyper:{chain:999},index:159}
const fixture=()=>({key:'mainnet',chain:99901,coin:'HYPE',index:159,context:{index:159,szDecimals:2},account:{user:'A'},orders:{user:'A'},external:{account:'A',index:159,chain:999,hash:'0x'+'1'.repeat(64)},errors:{}})
for(const key of ['account','orders']){
 test('239 missing '+key+' never counts as an identity match',()=>{
  const t=fixture()
  a.equal(sourceIssue(t,spec,'A'),null)
  delete t[key]
  const reason=key==='account'?'ACCOUNT_UNAVAILABLE':'ORDERS_UNAVAILABLE'
  a.equal(sourceIssue(t,spec,'A'),reason)
  a.deepEqual(failure(Error(reason),'witness','evidence'),{error:reason,role:'witness',stage:'evidence'})
  t.errors[key]='RPC_THROTTLED'
  a.equal(sourceIssue(t,spec,'A'),'RPC_THROTTLED')
 })
 test('239 cached '+key+' cannot conceal a failed read or conflicting address',()=>{
  const t=fixture()
  t.errors[key]='TIMEOUT'
  a.equal(sourceIssue(t,spec,'A'),'TIMEOUT')
  t.errors[key]='BACKWARDS_BLOCK'
  a.equal(sourceIssue(t,spec,'A'),'STALE_ACCOUNT')
  t[key].user='B'
  t.errors.context='TIMEOUT'
  a.equal(sourceIssue(t,spec,'A'),'UNVERIFIED_ACCOUNT')
 })
}
test('239 an orders identity fault takes precedence over an unavailable account',()=>{
 const t=fixture()
 delete t.account
 t.errors.orders='SOURCE_IDENTITY'
 a.equal(sourceIssue(t,spec,'A'),'UNVERIFIED_ACCOUNT')
})
