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
test('overlap at 11s: wait for the next independent issuance after a 17s wallet',async()=>{
 const p=frame(10000),b=frame(21000),next=frame(33100)
 const actions=[],io={clock:()=>27000,valid:()=>true,stage:()=>{},sleep:async n=>actions.push(n),next:()=>{actions.push('read');return next}}
 a(!R.allows(p,b,i,27000,2500))
 const out=await R.independent(p,b,i,io)
 a(R.allows(p,out,i,34000,2500))
 a.deepEqual(actions,[6050,'read'])
 await a.rejects(R.independent(p,b,i,{...io,valid:()=>false}),/NEW_REVIEW/)
 a.equal(await R.independent(p,{...b,renewal:0},i,io).then(x=>x.renewal),0)
 a.deepEqual(actions,[6050,'read'])
})
test('after wallet, never wait out a changed fee or pass an expiring signature',async()=>{
 const p=frame(10000),b=frame(21000),other={...b,executorFees:['101','200']}
 const io={clock:()=>27000,valid:()=>true,stage:()=>a.fail(),next:()=>a.fail()}
 a.equal(await R.independent(p,other,i,io),other)
 await a.rejects(R.independent(p,b,{...i,expires:'50'},io),/NEW_REVIEW/)
})
