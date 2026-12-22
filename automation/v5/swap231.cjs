'use strict'
// Adapter for the private, version-pinned workflow. No key, signing endpoint, public
// route, or transaction transport. A client of the paused pilot is never a swap service.
const {messages}=require('./typed.cjs')
const {check,hash}=require('./finality.cjs')
const E=require('./typed-ethers23.mjs')
const {profiles}=require('../networks.cjs')
const roles=['witness','reconciler','reporter','verifier']
function bounds(plan,order,pair,prices,state,now){
 const spec=profiles[plan.network]
 check(spec&&plan.schema==='balanca.atomic/5'&&plan.chain===spec.network.chain&&state.chain===plan.chain&&
  plan.planHash===state.planHash&&hash(plan.planHash)&&state.amm===plan.amm&&state.mandate===plan.mandate&&
  state.proofs===plan.proofs&&state.verified===true,'WRONG_TARGET')
 check(state.paused===false&&state.stop===false&&state.breaker===false&&state.pending===false&&
  state.authorizedFor==='SWAP_ATOMIC'&&state.trader===order.trader,'SWAP_UNAVAILABLE')
 check(roles.every(k=>plan.roles[k]===state[k])&&new Set(roles.map(k=>E.getAddress(state[k]))).size===4,'WRONG_ROLE')
 check(typeof order.buy==='boolean'&&BigInt(order.size)>0n&&BigInt(order.maxIn)>0n&&BigInt(order.minOut)>0n&&
  BigInt(order.size)<=BigInt(state.maxSize)&&BigInt(order.version)===BigInt(state.revision)&&
  BigInt(order.nonce)===BigInt(state.nonce)&&BigInt(order.sequence)===BigInt(state.sequence)+1n&&
  BigInt(state.epoch)===BigInt(state.roleEpoch)&&order.anchor===state.anchor&&hash(order.anchor),'ORDER_CHANGED')
 const {info,read}=pair
 check(pair.sourceChain===spec.hyper.chain&&pair.asset===spec.index&&BigInt(pair.firstHeight)>0n&&
  BigInt(pair.nextHeight)>BigInt(pair.firstHeight)&&hash(pair.firstBlock)&&hash(pair.nextBlock)&&pair.firstBlock!==pair.nextBlock&&
  [info,read].every(s=>s.user===plan.roles.account&&s.market===state.marketId&&BigInt(s.next)===BigInt(order.sequence))&&
  BigInt(info.size)===BigInt(read.size)&&Number(info.observedAt)<Number(read.observedAt)&&
  prices.sourceBlock===pair.nextBlock&&Number(prices.time)===Number(read.observedAt),'SOURCE_CHANGED')
 const timestamps=[info.observedAt,read.observedAt,prices.feed.time,prices.time].map(t=>1000*Number(t))
 const deadline=1000*Number(order.deadline)
 check(timestamps.every(t=>Number.isSafeInteger(t)&&t<=now&&now-t<15000)&&Number.isSafeInteger(deadline)&&
  now<deadline&&deadline<=now+30000,'EXPIRED')
 return {reviewUntil:Math.min(deadline,...timestamps.map(t=>t+15000)),
  inclusionUntil:Math.min(deadline,1000*Number(prices.time)+30000,1000*Number(prices.feed.time)+30000)}
}
// bundle() is an existing policy client's one-shot exchange. Each service must derive
// its own typed data from evidence. Never provide an arbitrary digest to be signed.
async function prepareSwap({plan,order,pair,prices,state,iface,bundle,simulate,clock=Date.now}){
 const limits=bounds(plan,order,pair,prices,state,clock())
 const expected=messages(plan,order,pair,prices,state)
 const reply=await bundle()
 check(reply&&roles.every(k=>typeof reply[k]==='string'),'MISSING_PROOF')
 const sig=roles.map(k=>{
  const {domain,types,value}=expected[k]
  check(E.verifyTypedData(domain,types,value,reply[k])===plan.roles[k],'WRONG_SIGNATURE')
  return reply[k]
 })
 const current=messages(plan,order,pair,prices,state)
 check(roles.every(k=>current[k].digest===expected[k].digest),'ORDER_CHANGED')
 bounds(plan,order,pair,prices,state,clock())
 const data=iface.encodeFunctionData('swapAtomic',[order,pair,prices,sig])
 const tx=Object.freeze({from:order.trader,to:plan.amm,value:'0x0',data})
 const id=await simulate(tx)
 check(hash(id)&&clock()<limits.reviewUntil,'SIMULATION_OR_EXPIRY')
 return Object.freeze({tx,id,...limits,maySign:false,writes:0})
}
module.exports={bounds,prepareSwap}
