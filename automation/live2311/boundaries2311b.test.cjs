'use strict'
const a=require('node:assert/strict'),test=require('node:test')
const {assess}=require('../operational19.cjs')
const {enabled,C}=require('../../vault/lp2311-model.cjs')
test('2311B incomplete maintenance state on tab change is unverified, never a grant',()=>{
 for(const field of ['firstAt','pending','operator']){
  for(const value of [undefined,null,'',-1,'bogus']){
   const view={key:'mainnet',chain:99901,hyper:999,index:159,market:{state:{firstAt:'0',pending:'0',operator:'0',[field]:value}}}
   const p=assess(view)
   a.equal(p.writes,0)
   a.equal(p.maySign,false)
   a.equal(p.unlocked,null)
   a.equal(p.next,'OBSERVE')
   for(const k of ['renewal','hedge','rebalance'])a(p[k].includes('UNVERIFIED_MAINTENANCE_STATE'))
  }
 }
})
test('2311B origin cannot activate an incomplete, sibling or protected liquidity manifest',()=>{
 const origin='https://prommx-2311b-preview.julenosinger.workers.dev'
 a.equal(enabled(C,origin),false)
 for(const candidate of [origin,origin.replace('2311b','2311a'),C.origin]){
  a.equal(enabled({...C,origin:candidate,active:true},origin),false)
 }
})
