'use strict'
// V5 signs exact base size in both directions. In a buy the user's amount
// is a hard USDC ceiling, not a base quantity or an approval amount.
const {amount,ensure}=require('./operations.cjs')
const {valid}=require('./live-model.cjs')
const ceil=(n,d)=>(n+d-1n)/d
const unit=10n**18n
function ceilingFor(view,now=Date.now()){
 ensure(view?.atomic&&view.freshInfo&&valid(view.stamp,now)&&valid(view.started,now)&&
  view.mark>0n&&view.oracle>0n&&view.market?.fee===10n,'Fresh V5 price and fee required. Refreshing automatically.')
 const mid=(view.mark/10n**12n+view.oracle/10n**12n)/2n
 // Exact integer inverse of the fee and the maximum 500 bps edge
 // admitted by AtomicCore.quote. The signed bound must still fit.
 const ceiling=ceil(mid*10500n,10000n)
 ensure(ceiling>0n,'Invalid market price.')
 return ceiling
}
function input(raw,buy,view,now=Date.now()){
 const budget=amount(raw,buy?6:18)
 if(!buy)return {buy,budget,size:budget}
 const ceiling=ceilingFor(view,now)
 const net=budget*10000n/(10000n+view.market.fee)
 const size=net*unit/ceiling
 ensure(net>1n&&size>0n&&size<1n<<128n,'Amount below quote precision or outside contract bounds.')
 return {size,buy,budget}
}
function bound(order,q){
 ensure(q.atomic?.buy===order.buy&&BigInt(q.atomic.size)===order.size&&
  BigInt(q.atomic.input)===q.required&&q.required>0n&&q.required<=order.budget&&
  BigInt(q.proof.order.maxIn)===q.required&&BigInt(q.proof.order.minOut)===BigInt(q.atomic.output)&&
  (order.buy?BigInt(q.atomic.output)===order.size:q.required===order.budget),
  'Signed quote changed or exceeds your input. Request a new quote.')
 return order.budget-q.required
}
module.exports={input,bound,ceilingFor}
