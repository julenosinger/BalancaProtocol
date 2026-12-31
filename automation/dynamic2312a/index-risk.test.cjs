'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const {summarize,observe}=require('./index-risk.cjs')
const now=1770000000000
const samples=()=>Array.from({length:6},(_,j)=>['witness','reporter','verifier','reconciler'].map((role,i)=>{
 const end=now-60000*(5-j)
 return {role,end,account:'test',lots:0n,height:BigInt(4*j+i+1),hash:String(4*j+i+1),
  time:end-11000+1000*i,source:end-11000+1000*i,lo:10000n,hi:10646n,basis:true,empty:true}
}))
test('index dispersion remains visible without offering a nonexistent side',()=>{
 const v=summarize(samples(),now)
 a.equal(v.upperBps,'646');a.equal(v.empty,6);a.equal(v.basis,6)
 a.equal(v.candleCredit,0);a.equal(v.certified,0);a.equal(v.executable,false)
 a.ok(!('rmsBps' in v)&&!('count' in v))
})
test('upward rounding dominates each admissible corner path',()=>{
 const s=samples()
 for(const [i,group] of s.entries())for(const v of group){v.lo+=BigInt(i);v.hi+=BigInt(i*3)}
 const bound=BigInt(summarize(s,now).upperBps)
 for(let mask=0;mask<64;mask++){
  let last,total=0n
  for(const [i,row] of s.entries()){
   const p=(mask>>i)&1?row[0].hi:row[0].lo
   if(i)total+=((p-last)*10n**12n/last)**2n
   last=p
  }
  a.ok(5n*(bound*10n**8n)**2n>=total)
 }
})
test('reject role loss, unclosed or old minute, replay, unordered anchor and missing packets',()=>{
 for(const modify of [s=>s.pop(),s=>s[3].pop(),s=>s[2][2].end++,s=>s[4][2].hash=s[3][2].hash,
  s=>s[5][3].source=s[5][0].time,s=>s[4][2].lo=0n,s=>s[1][2].account='other']){
  const s=samples();modify(s);a.throws(()=>summarize(s,now),/INDEX_/)
 }
 a.throws(()=>summarize(samples(),now-1),/INDEX_WINDOW/)
 a.throws(()=>summarize(samples(),now+60000),/INDEX_WINDOW/)
 a.throws(()=>observe([],'witness','x',now,now-1))
})
