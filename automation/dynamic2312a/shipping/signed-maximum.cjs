'use strict'
// WHYPE units on the independent exact-size route. This function is called
// only after verified signatures, inventory, segregation and fee review.
// A necessary bound is not a quote. Never bisect an admission predicate:
// discrete fee/band checks may reject a smaller executable neighbor.
const {requirement}=require('../segregation.cjs')
const min=(...a)=>a.reduce((x,y)=>x<y?x:y)
const W=10n**18n,D=10000n,limit=(1n<<128n)-1n,up=(n,d)=>(n+d-1n)/d
function ceiling(t,f,fee,indemnity){
 const r=requirement(f,t),{x,y,a,b}=t.s,{buy}=t.message,n=f.pricedSize
 const risk=t.q.riskBps,res=x+f.infoPosition
 const low=up(f.oracle*9950n,D),high=up(f.oracle*10050n,D)
 const rate=BigInt(f.marginBps)+BigInt(f.costBps)+BigInt(f.volatilityBps)
 if(typeof indemnity!=='bigint'||indemnity<=0n||up(res*high,W)>indemnity||res<0n||f.infoPosition>=0n||risk>=39n||low<=0n||f.bestAsk<=0n)throw Error('MAX_STATE')
 // A larger sale can have a lower average bid. The current sell capacity
 // alone is therefore not an upper bound. Use the protected price floor.
 const scale=buy?min(f.askDepth,x):min(f.bidDepth,y*W/low)
 const end=min(r.capacity+(buy?res:-res),f.hedgeDepth,scale*(39n-risk)/100n,
  buy?x-1n:(y-1n)*W/low,buy?res:r.depth-x,buy?limit:limit-x)
 // Startup fee is invariant only under the same nonce and anchored gas
 // header. For Price2312A use the positive atomic floor, never extrapolate
 // the charge for a different order. Reprice the actual candidate separately.
 const charge=fee.mode==='STARTUP_MAXIMUM'?BigInt(t.message.executorFee):1n
 function within(z){
  if(!buy)return z+charge<=a&&up((res+z)*high,W)<=indemnity&&
   up((x+z)*high*rate,W*D)+up((res+z)*high,W)<=r.margin
  const basis=up(z*f.bestAsk,W)
  const cash=basis+up(basis,1000n)+up(basis*(risk+up(z*100n,scale)),D)
  return cash+charge<=b&&y+cash<=limit
 }
 if(n>end||charge<=0n||!within(n))throw Error('MAX_STATE')
 let lo=n,hi=end
 while(lo<hi){
  const mid=(lo+hi+1n)/2n
  if(within(mid))lo=mid
  else hi=mid-1n
 }
 return Object.freeze({candidate:lo,attained:n===lo&&t.approvals.length===0})
}
module.exports={ceiling}
