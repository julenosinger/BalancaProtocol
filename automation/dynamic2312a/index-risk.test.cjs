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

const {measure}=require('./sparse-risk.cjs')
function sparse(mask){
 const E=10n**18n
 const s=samples()
 for(const row of s)for(const x of row){x.lo=100n*E;x.hi=100n*E;x.basis=false;x.empty=false}
 const raw=s.flatMap(([p],i)=>{
  if(!(mask&(1<<i)))return []
  const t=p.end-60000,c=String(100+i*2)
  return [{t,T:t+59999,i:'1m',s:'HYPE',o:c,h:c,l:c,c,v:'1',n:1}]
 })
 return {s,pages:s[0].map(x=>({role:x.role,raw:structuredClone(raw),end:now,received:now}))}
}
test('all 64 patterns of genuine time coverage preserve observed jumps without contributing any missing candle',()=>{
 for(let mask=0;mask<64;mask++){
  const {s,pages}=sparse(mask),v=measure(s,pages,now)
  a.equal(v.mask,mask);a.equal(v.actual,pages[0].raw.length)
  a.equal(v.missing,6-v.actual);a.equal(v.candleCredit,0);a.equal(v.executable,false)
  a.ok(BigInt(v.rmsUpper)<=BigInt(v.peak)&&BigInt(v.floor)>=BigInt(v.peak))
  if(mask===0||mask===1)a.equal(v.tradeJump,null)
  if(mask===33){a.equal(v.tradeJump,'1000');a.equal(v.floor,'1000')}
 }
})
test('conflicting, duplicate, stale or zero-volume trade inputs cannot become stress evidence',()=>{
 for(const change of [p=>p[0].raw.pop(),p=>p[0].raw.push(p[0].raw[0]),p=>p[2].raw[0].v='0',
   p=>p[1].raw[0].l='1001',p=>p[3].end++,p=>p[0].received++,p=>p[2].role=p[1].role]){
  const {s,pages}=sparse(37);change(pages)
  a.throws(()=>measure(s,pages,now),/SPARSE_/)
 }
 const {s,pages}=sparse(37)
 a.throws(()=>measure(s,pages,now+15000),/SPARSE_TIME/)
})
