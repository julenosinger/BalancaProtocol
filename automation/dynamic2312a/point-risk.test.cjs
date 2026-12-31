'use strict'
const test=require('node:test'),a=require('node:assert/strict')
const {point,cohort,risk}=require('./point-risk.cjs')
const end=1770000000000
const roles=['witness','reporter','verifier','reconciler']
function frame(e,i=0){
 const stamp=e-10000+i*1500
 const h=BigInt(e/1000)+BigInt(i)
 return {role:roles[i],scope:'UNSIGNED',chain:99801,maySign:false,writes:0,certified:0,value:{executable:false,kind:'INDEX_POINT',t:{
  key:'testnet',chain:99801,index:135,coin:'HYPE',started:stamp,errors:{},
  external:{height:String(h),index:135,chain:998,time:stamp,hash:'0x'+h.toString(16).padStart(64,'0'),account:'test',mark:'10000',oracle:'10000',free:'50',position:'0'},
  context:{received:stamp,index:135,szDecimals:2,mark:'10000',oracle:'10000',funding:'0'},
  account:{time:stamp,user:'test',position:'0',free:'50'},orders:{at:stamp,user:'test',all:0},
  book:{time:stamp,bids:[{price:'10000',size:'1'}],asks:[{price:'10001',size:'1'}]}
 }}}
}
const set=e=>roles.map((_,i)=>point(frame(e,i),e,e-3000))
const six=()=>Array.from({length:6},(_,j)=>{const e=end+(j-5)*60000;return cohort(set(e),e)})
test('six closed observed bands are distinct from candle credit',()=>{
 const r=risk(six(),end+1)
 a.equal(r.upperObservedBps,'1')
 a.equal(r.executable,false);a.equal(r.certified,0)
 a.ok(!('rmsBps' in r)&&!('count' in r))
})
test('no time shift, missing role, replay, modified envelope or pre-close reference',()=>{
 const v=six()
 a.throws(()=>risk(v.slice(1),end),/COUNT/)
 a.throws(()=>risk(v,end-1),/WINDOW/)
 a.throws(()=>risk(v,end+60000),/WINDOW/)
 const changed=six();changed[3].hi=10000n
 a.throws(()=>risk(changed,end),/WINDOW/)
 const group=set(end)
 group[0]=group[1]
 a.throws(()=>cohort(group,end),/ROLES/)
 v[1].p.witness.hash=v[0].p.witness.hash
 a.throws(()=>risk(v,end),/REPLAY/)
})
test('refuse stale, divergent, wrong-chain and authorized rows',()=>{
 for(const change of [
  x=>x.value.t.external.time-=10000,x=>x.value.t.external.chain=999,
  x=>x.value.t.external.mark='10200',x=>x.value.t.book.asks[0].price='9999',x=>x.value.t.orders.all=1,
  x=>x.value.executable=true,x=>x.maySign=true,x=>x.value.t.external.position='1'
 ]){
  const v=frame(end);change(v)
  a.throws(()=>point(v,end,end-3000),/IDENTITY|ACCOUNT|STALE|BAND/)
 }
})
