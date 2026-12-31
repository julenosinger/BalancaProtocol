'use strict'
const {quarantine}=require('./readers-live.cjs')
const test=require('node:test'),a=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
test('a real transport failure survives subsequent denials, other origins remain isolated',()=>{
 let now=1000
 const q=quarantine(()=>now),source='HYPER_EVM_TEST'
 const first={wait:0},next={wait:0},testnet={id:8,network:'testnet'}
 q.fail(first,source,'HTTP_503',true)
 a.equal(q.before(first,source).wait,2000)
 a.equal(first.issue,'HTTP_503')
 a.equal(q.before(next,'HYPER_INFO_TEST'),null)
 a.equal(q.delay(testnet),2000)
 a.equal(q.delay({id:6,network:'testnet'}),0)
 now+=1200
 a.deepEqual(q.before(next,source),{why:'OPEN',wait:800})
 a.equal(next.issue,'COOLDOWN')
 now+=800
 a.equal(q.before({wait:0},source),null)
 a.equal(first.issue,'HTTP_503')
})
test('longest Retry-After wins over other failures and invalid hints never reopen the origin',()=>{
 let now=Date.UTC(2026,11,31)
 const q=quarantine(()=>now),source='HYPER_INFO_TEST'
 const first={wait:0}
 q.fail(first,source,'HTTP_429',true,'61')
 q.fail(first,source,'HTTP_503',true,new Date(now+72000).toUTCString())
 q.fail(first,source,'TRANSPORT',true)
 a.equal(first.issue,'HTTP_429')
 a.equal(first.wait,72000)
 now+=71999
 a.deepEqual(q.before({wait:0},'HYPER_INFO'),{why:'OPEN',wait:1})
 now++
 a.equal(q.before({wait:0},source),null)
 q.fail(first,source,'HTTP_429',true,'invalid')
 now+=86400000
 a.equal(q.before({wait:0},source).why,'SCOPE')
})
test('a local timer expiring cannot substitute for the shared grant or half-open probe',async()=>{
 const {decide}=await import('../../infra2312a/capacity.mjs')
 let now=1000
 const source='PUBLICNODE',q=quarantine(()=>now),job={wait:0}
 const s={q:[],busy:[],starts:[],until:0,errors:0},limits={starts:8,slots:2}
 const start=()=>({op:'start',source,id:randomUUID(),rank:1,weight:1})
 const request=start()
 a.ok(decide(s,request,now,limits).admit)
 q.fail(job,source,'TRANSPORT',true)
 a.ok(decide(s,{op:'release',source,id:request.id,limited:true,wait:13000},now,limits).closed)
 now+=2000
 a.equal(q.before({wait:0},source),null)
 a.equal(decide(s,start(),now,limits).why,'OPEN')
 now+=11001
 const grant=decide(s,start(),now,limits)
 a.ok(grant.admit&&grant.probe)
 a.equal(decide(s,start(),now,limits).why,'PROBING')
})