'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const R=require('../../vault/review2312a.cjs')
function frame(at,renewal=1){
 return {frame:{at,until:at+12000},until:at+12000,feeExpiry:at+300000,policy:'2312A',renewal,executorFees:['100','200']}
}
const i={buy:false,executorFee:'100',validAfter:'11',expires:'311',maxIn:'502'}
test('recheck requires a later capable grant and exact original issuance',()=>{
 const p=frame(10000),live=frame(65000)
 a(R.allows(p,live,i,66000,2500))
 a(!R.allows(p,live,i,74500,2500))
 for(const bad of [{renewal:0},{policy:'legacy'},{executorFees:['99','200']},{feeExpiry:321999}]){
  a(!R.allows(p,{...live,...bad},i,66000,2500))
 }
 a(!R.allows(p,live,{...i,validAfter:'9'},66000,2500))
 a(!R.allows({...p,renewal:0},live,i,66000,2500))
 a(R.allows(frame(10000,0),frame(10000,0),i,13500,2500))
 a(!R.allows(p,p,i,65000,500))
})
test('any change to economic terms requires fresh confirmation',()=>{
 const q={size:402n,budget:502n,minOut:30n,slippageBps:50n,maxPoolFee:3n,reference:32n,poolFee:2n,buy:false}
 a(R.same(q,{...q},i))
 for(const k of Object.keys(q))a(!R.same(q,{...q,[k]:k==='buy'?true:q[k]+1n},i))
})
function source(){
 let now=20500,ok=true,slot=frame(10000)
 const reads=[]
 return {reads,valid:()=>ok,invalidate:()=>{ok=false},stage(){},cooldown:()=>0,
  read:async force=>{reads.push(force);return slot=frame(now)},policy:'2312A',
  cached:()=>slot.until>now?slot:null,sleep:async n=>{now+=n},clock:()=>now}
}
test('a 1500ms cached frame waits once for a genuinely new issue',async()=>{
 const s=source(),p=await R.obtain(s,false,3000)
 a.deepEqual(s.reads,[true]);a.equal(p.frame.at,22040)
})
test('expired review changed accounts during read-only wait',async()=>{
 const s=source()
 await a.rejects(R.obtain({...s,sleep:s.invalidate},false,3000),/OBSOLETE/)
 a.equal(s.reads.length,0)
})
test('stop if the source returns the same short window twice',async()=>{
 const s=source()
 await a.rejects(R.obtain({...s,sleep:async()=>{}},false,3000),/QUOTE_STALE/)
 a.equal(s.reads.length,0)
})
test('late common block must advance with unchanged nonces',async()=>{
 const s={timestamp:9,nonce:7n,marketNonce:4n},p=frame(10000)
 const align=row=>R.align(p,s,async()=>row,()=>true,async()=>{})
 await a.rejects(align(s),/STALE_BLOCK/)
 await a.rejects(align({...s,timestamp:11,nonce:8n}),/NONCE_CHANGED/)
 a.equal((await align({...s,timestamp:11})).timestamp,11)
})
