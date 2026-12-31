'use strict'
// Supplemental market-risk measurement. Six actual, closed index observations
// per role are required, even when the trade feed is sparse. Missing trades
// never become closes and do not imply a flat price. Nothing here produces
// a signed frame, volume, fill price or permission to trade.
const {summarize}=require('./index-risk.cjs')
const {decimal}=require('../lab/role-oracle.cjs')
const ok=(x,k='SPARSE_DATA')=>{if(!x)throw Error(k)}
const min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b
const bps=(a,b)=>((a>b?a-b:b-a)*10000n+a-1n)/a
const roles=['witness','reconciler','reporter','verifier']
const minute=60000
function page(raw,end){
 ok(Array.isArray(raw)&&raw.length<=64)
 const result=new Map()
 for(const r of raw){
  ok(Number.isSafeInteger(r.t))
  if(r.t<end-6*minute||r.t>=end)continue
  ok(r.t%minute===0&&r.T===r.t+minute-1&&r.s==='HYPE'&&r.i==='1m'&&
    Number.isSafeInteger(r.n)&&r.n>0&&!result.has(r.t),'SPARSE_INTERVAL')
  const [o,h,l,c,v]=['o','h','l','c','v'].map(k=>decimal(r[k]))
  ok(l>0n&&v>0n&&l<=o&&l<=c&&o<=h&&c<=h,'SPARSE_RANGE')
  result.set(r.t,[o,h,l,c,v,r.n])
 }
 return result
}
function measure(series,responses,now){
 const index=summarize(series,now)
 const end=Math.floor(now/minute)*minute
 ok(responses.length===4&&roles.every(role=>responses.filter(x=>x.role===role).length===1),'SPARSE_ROLES')
 const pages=responses.map(x=>{
  ok(x.end===end&&x.received>=end&&x.received<=now&&Number.isSafeInteger(x.received)&&now-end<15000,'SPARSE_TIME')
  return page(x.raw,end)
 })
 let peak=0n,within=0n,squares=0n,actual=0,observed=0n,last,trade,mask=0
 const windows=[]
 for(const [i,set] of series.entries()){
  const t=end-(6-i)*minute
  const rows=pages.map(p=>p.get(t))
  ok(rows.every(r=>String(r)===String(rows[0])),'SPARSE_CONFLICT')
  const bar=rows[0]
  let low=set.map(v=>v.lo).reduce(min),high=set.map(v=>v.hi).reduce(max)
  if(bar){
   actual++;mask|=1<<i
   const [,h,l,c]=bar
   low=min(low,l);high=max(high,h)
   // A price change across a gap is a single observed change. It is
   // never divided by the gap duration or credited to absent minutes.
   if(trade)observed=max(observed,bps(trade,c))
   trade=c
  }
  within=max(within,bps(low,high))
  if(last){
   const largest=max(bps(last.low,high),bps(last.high,low))
   peak=max(peak,largest);squares+=largest*largest
  }
  last={low,high}
  windows.push(last)
 }
 // Independent enumeration over all 64 corner paths. The worst endpoint
 // per interval need not be attainable on one continuous path.
 let exhaustive=0n,ss=0n
 for(let path=0;path<64;path++){
  let prev,sum=0n
  for(const [j,w] of windows.entries()){
   const p=path&(1<<j)?w.high:w.low
   if(prev){
    const numerator=10000n*max(prev-p,p-prev),z=numerator/prev+BigInt(numerator%prev!==0n)
    exhaustive=max(exhaustive,z);sum+=z*z
   }
   prev=p
  }
  ss=max(ss,sum)
 }
 ok(exhaustive===peak&&ss<=squares,'SPARSE_MATH')
 let l=0n,h=peak
 while(l<h){const mid=(l+h)/2n;if(mid*mid*5n<squares)l=mid+1n;else h=mid}
 ok(l>=BigInt(index.upperBps),'SPARSE_FLOOR')
 const floor=max(max(peak,within),observed)
 return Object.freeze({kind:'OBSERVED_STRESS',end,actual,mask,peak:String(peak),within:String(within),
   rmsUpper:String(l),tradeJump:actual>=2?String(observed):null,floor:String(floor),
   basisVeto:index.basis,incompleteBook:index.empty,missing:6-actual,executable:false,certified:0,candleCredit:0})
}
module.exports={measure}
