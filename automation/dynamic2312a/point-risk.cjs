'use strict'
// Unsigned Testnet reference only. No trade candle, risk override or synthetic close.
const minute=60000
const roles=['witness','reporter','verifier','reconciler']
const ok=(x,c)=>{if(!x)throw Error(c)}
const min=(x,y)=>x<y?x:y,max=(x,y)=>x>y?x:y
const ceil=(n,d)=>(n+d-1n)/d
function point(x,end,at){
 const t=x.value?.t,h=t?.external,z=t?.context
 ok(roles.includes(x.role)&&x.chain===99801&&x.maySign===false&&x.writes===0&&x.scope==='UNSIGNED'&&x.certified===0&&
    x.value.kind==='INDEX_POINT'&&x.value.executable===false&&t.key==='testnet'&&t.chain===99801&&t.coin==='HYPE'&&
    t.index===135&&z.index===135&&z.szDecimals===2&&!z.issues?.length&&z.funding!=null&&h.index===135&&h.chain===998,'IDENTITY')
 ok(!t.stale&&!Object.keys(t.errors).length&&Number.isSafeInteger(end)&&end%minute===0&&Number.isSafeInteger(at)&&
    [t.started,z.received,t.book.time,t.orders.at,t.account.time,h.time,at].every(n=>Number.isSafeInteger(n)&&n<=at&&n>=end-15000&&n<end),'STALE')
 ok(/^0x[0-9a-f]{64}$/i.test(h.hash)&&!/^0x0+$/.test(h.hash)&&BigInt(h.height)>0n&&
    h.account===t.account.user&&h.account===t.orders.user&&t.orders.all===0&&BigInt(h.position)===BigInt(t.account.position)&&
    BigInt(h.free)===BigInt(t.account.free),'ACCOUNT')
 const bid=BigInt(t.book.bids[0].price),ask=BigInt(t.book.asks[0].price)
 const prices=[z.mark,z.oracle,h.mark,h.oracle,bid,ask].map(BigInt)
 const lo=prices.reduce(min),hi=prices.reduce(max)
 ok(lo>0n&&bid<ask&&BigInt(t.book.bids[0].size)>0n&&BigInt(t.book.asks[0].size)>0n&&(hi-lo)*100n<=lo,'BAND')
 return {end,role:x.role,lo,hi,height:BigInt(h.height),hash:h.hash,source:h.time,accountAt:t.account.time,user:h.account,position:BigInt(h.position)}
}
function cohort(points,end){
 ok(points.length===4&&roles.every(k=>points.filter(p=>p.role===k).length===1),'ROLES')
 const p=Object.fromEntries(points.map(v=>[v.role,v])),w=p.witness,r=p.reconciler
 ok(points.every(v=>v.user===w.user&&v.position===w.position&&v.end===end&&v.lo>0n&&v.lo<=v.hi)&&
    r.height>w.height&&Math.floor(r.source/1000)>Math.floor(w.accountAt/1000),'ORDER')
 const lo=points.map(v=>v.lo).reduce(min),hi=points.map(v=>v.hi).reduce(max)
 ok((hi-lo)*100n<=lo,'DISAGREEMENT')
 return {lo,hi,end,p}
}
function risk(samples,now=Date.now()){
 ok(samples.length===6&&Number.isSafeInteger(now),'COUNT')
 const end=Math.floor(now/minute)*minute
 let squares=0n
 for(const [i,s] of samples.entries()){
  const row=cohort(Object.values(s.p),s.end)
  ok(s.end===end-(5-i)*minute&&row.lo===s.lo&&row.hi===s.hi,'WINDOW')
  if(!i)continue
  const t=samples[i-1]
  ok(roles.every(k=>s.p[k].user===t.p[k].user&&s.p[k].height>t.p[k].height&&s.p[k].hash!==t.p[k].hash),'REPLAY')
  const up=ceil(max(0n,s.hi-t.lo)*10000n,t.lo),down=ceil(max(0n,t.hi-s.lo)*10000n,t.hi)
  squares+=max(up,down)**2n
 }
 let lo=0n,hi=1n
 while(5n*hi*hi<squares)hi*=2n
 while(lo<hi){const m=(lo+hi)>>1n;if(5n*m*m>=squares)hi=m;else lo=m+1n}
 return {method:'TESTNET_OBSERVED_BANDS',upperObservedBps:String(lo),end,executable:false,certified:0}
}
module.exports={point,cohort,risk}
