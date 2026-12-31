'use strict'
// Independent integer review of the contract's reserve accounting. No
// provider, display-price conversion, transaction or virtual collateral.
const W=10n**18n,limit=1n<<128n
const ok=(x,m)=>{if(!x)throw Error(m)}
const min=(a,b)=>a<b?a:b
const up=(x,y)=>(x+y-1n)/y
const uint=x=>typeof x==='bigint'&&x>=0n
function project(t,plan){
 const s=t.s,{x,y,supply,shares}=s
 ok([x,y,supply,shares,s.a,s.b,s.rev,s.capital,s.nonce,s.fee].every(uint)&&shares<=supply&&
    (supply?x>0n&&y>0n:x===0n&&y===0n)&&plan.kind===t.kind,'RESERVE_STATE')
 let dx=0n,dy=0n,lp=0n,executorW=0n,executorU=0n,poolFee=0n
 if(t.kind==='exit'){
  // The holder can exit a paused or one-sided market. The signed observation
  // and executor fee machinery have no role in a proportional withdrawal.
  ok(uint(t.n)&&t.n>0n&&t.n<=shares&&t.n===BigInt(plan.shares)&&!t.approvals.length,'LP_BALANCE')
  lp=-t.n
  dx=-(x*t.n/supply);dy=-(y*t.n/supply)
  ok(t.a===-dx&&t.b===-dy&&(t.a||t.b),'REDEMPTION')
 }else if(t.kind==='join'){
  ok(s.paused===false,'PAUSED')
  const a=BigInt(plan.a),b=BigInt(plan.b),price=BigInt(plan.f.oracle)
  ok(a>0n&&a<limit&&b>0n&&b<limit&&price>0n,'DEPOSIT_LIMITS')
  if(supply){
   lp=min(a*supply/x,b*supply/y)
   dx=up(lp*x,supply);dy=up(lp*y,supply)
  }else{
   lp=dx=min(a,b*W/price);dy=up(dx*price,W)
   ok(dy*W*10000n<=dx*price*10050n&&plan.f.infoPosition===0n,'SEED')
  }
  ok(lp>0n&&lp===t.n&&dx===t.a&&dy===t.b&&dx<=a&&dy<=b,'MINT')
 }else{
  ok(t.kind==='swap'&&s.paused===false&&supply>0n,'SWAP_SCOPE')
  const q=t.q,o=t.message,size=BigInt(o.size),payment=BigInt(o.executorFee),buy=o.buy
  const p=BigInt(buy?plan.f.ask:plan.f.bid)
  ok(typeof buy==='boolean'&&size>0n&&size<=q.capacity&&size===plan.f.pricedSize&&p>0n&&
   plan.order.buy===buy&&BigInt(plan.order.size)===size&&BigInt(o.nonce)===s.nonce&&
   [q.input,q.output,q.riskBps,q.impactBps].every(uint)&&q.riskBps+q.impactBps+10n<=50n,'TRADE_BAND')
  const notional=buy?up(size*p,W):size*p/W
  poolFee=up(notional,1000n)
  const cost=poolFee+up(notional*(q.riskBps+q.impactBps),10000n)
  const bound=buy?size*p*10050n/(10000n*W):up(size*p*9950n,10000n*W)
  ok(q.bookBound===bound&&q.poolFee===poolFee&&poolFee>0n&&payment>0n&&
    q.input===(buy?notional+cost:size)&&q.output===(buy?size:notional-cost)&&q.output>0n&&
    (buy?q.input<=bound:q.output>=bound)&&q.input+payment===t.total&&
    t.total<=BigInt(o.maxIn)&&q.output>=BigInt(o.minOut)&&poolFee<=BigInt(o.maxPoolFee),'FEE_SPLIT')
  if(buy){dx=-q.output;dy=q.input;executorU=payment}
  else {dx=q.input;dy=-q.output;executorW=payment}
 }
 const after={x:x+dx,y:y+dy,supply:supply+lp,shares:shares+lp,a:s.a-dx-executorW,b:s.b-dy-executorU,
  fee:s.fee+poolFee,nonce:s.nonce+BigInt(t.kind==='swap'),capital:s.capital+1n,rev:s.rev+1n}
 ok(Object.values(after).every(uint)&&after.x<limit&&after.y<limit&&
  (after.supply?after.x>0n&&after.y>0n:after.x===0n&&after.y===0n),'RESERVES')
 after.key=s.key
 return {after,dx,dy,executorW,executorU,poolFee,lp}
}
// An isolated transition can be attributed only when every observed delta
// agrees. Other same-block activity requires separate event reconciliation.
function conservation(t,plan,after,beforeBalances,afterBalances){
 const v=project(t,plan)
 ok(after.key===t.s.key&&Object.keys(v.after).every(k=>v.after[k]===after[k]),'STATE_DELTA')
 for(const [i,[reserve,key,change,fee]] of [['x','a',v.dx,v.executorW],['y','b',v.dy,v.executorU]].entries()){
  const [vault,executor]=beforeBalances[i],[next,earned]=afterBalances[i]
  ok([vault,executor,next,earned].every(uint)&&vault>=t.s[reserve]&&next>=after[reserve]&&
   next-vault===change&&earned-executor===fee&&t.s[key]+vault+executor===after[key]+next+earned,'TOKEN_DELTA')
 }
 return Object.freeze({kind:t.kind==='swap'?(t.message.buy?'buy':'sell'):t.kind,...v,
   liveCredit:0,submissionEnabled:false})
}
module.exports={project,conservation}
