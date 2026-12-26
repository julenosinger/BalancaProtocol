'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const T=require('../../vault/ticket237a.cjs'),R=require('../../vault/review235.cjs')
const V=require('../../vault/activity237b.cjs'),O=require('../../vault/operations.cjs')
const now=Date.parse('2026-12-26T12:07:28Z')
const sale=(at=now)=>({kind:'swap',block:{time:at},until:at+13000,proof:{
 expires:at+13000,method:'swapAtomic',publicGrant:'public',order:{deadline:at/1000+18,maxIn:'1000',minOut:'70',size:'1000',nonce:'3',sequence:'2',buy:false},
 pair:{info:{observedAt:at/1000-2,freeMargin:11800000},read:{observedAt:at/1000-1,freeMargin:11800000}},
 prices:{time:at/1000-1,feed:{time:at/1000-1}}},
 atomic:{input:'1000',output:'70',fee:'1'},tx:{from:'trader',to:'pool',value:0},nonce:20,gas:920139,price:100,revision:8})
for(const seconds of [0,5,15,30,60,120,179]){
 test('237b · review at '+seconds+' seconds does not backdate the proof',async()=>{
  const p=sale(),at=now+1000*seconds
  a(at-now<T.reviewMs)
  const x=T.windowFor(p,at)
  a.equal(x.ready,seconds<=5)
  a.equal(x.inclusion,18000-1000*seconds)
  a.equal(x.evidence,13000-1000*seconds)
  if(!x.ready){
   let n=0
   const next=await T.renew({prior:p,clock:()=>at,valid:()=>true,prepare:async()=>{n++;return {p:sale(at)}},measure:(_,f)=>f(),progress(){}})
   a.equal(n,1);a.equal(R.compare(p,next.p,true),'');a(T.ready(next.p,at));a(!T.ready(p,at))
  }
 })
}
test('237b · exact 8s does not pass. Repeated too-short proofs stop at two attempts',async()=>{
 const p=sale()
 a.equal(T.ready(p,now+10000),false)
 a.equal(T.ready(p,now+9999),true)
 let runs=0
 await a.rejects(T.renew({prior:p,valid:()=>true,prepare:async()=>{runs++;return {p}},progress(){},clock:()=>now+10000,measure:(_,f)=>f()}),/No wallet request/)
 a.equal(runs,2)
})
test('237b · identity change aborts an in-flight renewal',async()=>{
 let valid=true
 await a.rejects(T.renew({prior:sale(),valid:()=>valid,prepare:async()=>{valid=false;return {p:sale()}},measure:(_,f)=>f(),progress(){}}),/changed/)
})
test('237b · explicit bounds allow better proceeds while retaining all other identity and fee gates',()=>{
 const p=sale(),q=sale()
 q.atomic.output=q.proof.order.minOut='71'
 a(R.compare(p,q));a.equal(R.compare(p,q,true),'')
 for(const [obj,key,value] of [[q.atomic,'fee','2'],[q,'price',101],[q,'nonce',21],[q,'revision',9],[q.proof.order,'sequence','3'],[q.proof,'publicGrant','other'],[q.proof.order,'maxIn','1001'],[q.proof.order,'minOut','69'],[q.proof.order,'buy',true],[q.tx,'from','other']]){
  const old=obj[key];obj[key]=value;a(R.compare(p,q,true));obj[key]=old
 }
})
const account='0x0000000000000000000000000000000000000001'
const c={chain:99901,usdc:'0xbb',wrapped:'0xaa'}
test('237b · wallet activity reads only the active address, assets and chain',()=>{
 const row={kind:'swap',chain:99901,tx:{from:account},atomic:{buy:false,input:'1000000000000000',output:'69000'}}
 a.equal(V.wallet(c,account,row),'0.001 WHYPE → 0.069 USDC')
 a.equal(V.wallet({...c,chain:99801},account,row),null);a.equal(V.wallet(c,'other',row),null)
 const x={...row,kind:'approve',tx:{from:account,to:c.wrapped,data:O.erc.encodeFunctionData('approve',[account,3000000000000000n])}}
 a.equal(V.wallet(c,account,x),'0.003 WHYPE')
 a.equal(V.event(c,'Swap',{fields:{chain:99801}},200,5),null)
 a.equal(V.event(c,'Capital',{fields:{flow:'deposit',token:c.usdc,amount:'1500000'}},200,5).value,'deposit · 1.5 USDC')
 a.match(V.event(c,'Capital',{},null,500).status,/unverified/)
})
test('237b · pinned wallet reads cannot escape to latest or another account',async()=>{
 const s={b:{tag:'0x20',hash:'a'},base:{token:'0x12'},a:{address:account},call:async()=>{throw Error('new read')},
  pinnedFunds:{from:account,side:'base',hash:'a',tag:'0x20',token:'0x12',balance:3n,allowance:2n}}
 a.equal((await O.wallet(s,'base',account)).allowance,2n)
 await a.rejects(O.wallet({...s,b:{tag:'latest'}},'base',account),/new read|invalid address/i)
 await a.rejects(O.wallet({...s,b:{tag:'0x20',hash:'b'}},'base',account),/new read|invalid address/i)
})
