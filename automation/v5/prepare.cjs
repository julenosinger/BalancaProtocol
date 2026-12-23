'use strict'
// All inputs are read-only, locally verified observations from the existing feeds.
// Produces typed messages only. No credential, authorization grant or transaction transport.
const E=require('./typed-ethers23.mjs')
const {check,hash,fresh}=require('./finality.cjs')
const {propose}=require('../../market/oracle.cjs')
const {profiles}=require('../networks.cjs')
const {messages}=require('./typed.cjs')
const digest=(types,values)=>E.keccak256(E.AbiCoder.defaultAbiCoder().encode(types,values))
function candidate(plan,order,state,first,tape,candles,now=Date.now()){
 const spec=profiles[plan.network],account=plan.roles.account
 check(plan.schema==='balanca.atomic/5'&&plan.chain===spec?.network.chain&&state.chain===plan.chain&&
  state.amm===plan.amm&&state.mandate===plan.mandate&&state.proofs===plan.proofs,'WRONG_TARGET')
 const pilot=order.buy===true&&BigInt(order.size)===0n
 if(pilot)check(state.status==='PAUSED_GENESIS'&&order.trader===plan.roles.treasury&&BigInt(order.maxIn)===0n&&
  BigInt(order.minOut)===0n&&state.pilotDigest===E.ZeroHash&&BigInt(state.economicExposure)===0n&&
  BigInt(state.position)===0n&&BigInt(state.epoch)===BigInt(state.roleEpoch),'PILOT_ONLY')
 check(state.paused===pilot&&state.stop===false&&state.breaker===false&&state.active===E.ZeroHash&&
  BigInt(state.pending)===0n&&state.firstEvidence===E.ZeroHash,'STOP_OR_PENDING')
 fresh(state.block,now)
 check(state.block.parentHash===order.anchor&&+state.block.number===Number(order.height)+1&&
  order.trader===state.trader&&BigInt(order.nonce)===BigInt(state.nonce)&&BigInt(order.sequence)===BigInt(state.sequence)+1n&&
  BigInt(order.version)===BigInt(state.revision),'STATE_CHANGED')
 check(order.deadline*1000>now&&order.deadline*1000<=now+30000,'DEADLINE')
 for(const k of Object.keys(plan.roles))check(state[k]===(k==='operator'&&(pilot||state.operator===E.ZeroAddress)?E.ZeroAddress:plan.roles[k]),'WRONG_ROLE')
 const recent=t=>Number.isSafeInteger(t)&&t<=now&&now-t<15000
 for(const input of [first,tape]){
  const x=input.external
  check(input.key===plan.network&&input.chain===plan.chain&&input.index===spec.index&&input.coin==='HYPE'&&
   x?.chain===spec.hyper.chain&&x.index===spec.index&&hash(x.hash)&&x.account===account&&
   input.account?.user===account&&input.orders?.user===account,'SOURCE_IDENTITY')
  check(input.orders.all===0&&[input.orders.at,input.account.time,x.time,input.started].every(recent)&&!input.stale,'STALE_OR_OPEN')
 }
 const a=first.account,b=tape.external,prev=first.external
 check(BigInt(prev.height)>0n&&BigInt(b.height)>BigInt(prev.height)&&b.hash!==prev.hash&&
  Math.floor(b.time/1000)>Math.floor(a.time/1000)&&Math.floor(a.time/1000)>Number(state.lastObservation),'UNORDERED')
 check(BigInt(a.position)===BigInt(b.position)&&BigInt(tape.account.position)===BigInt(b.position),'POSITION_DISAGREEMENT')
 const sample=(source,s,anchor)=>({
  user:account,market:state.marketId,next:order.sequence,size:s.position,freeMargin:s.free,observedAt:Math.floor(s.time/1000),
  evidence:digest(['string','uint256','uint16','address','uint256','int128','uint128','bytes32'],
   [source,spec.hyper.chain,spec.index,account,s.time,s.position,s.free,anchor])})
 const pair={info:sample('Hyperliquid.Info',a,prev.hash),read:sample('HyperEVM.L1Read',b,b.hash),firstHeight:prev.height,
  nextHeight:b.height,firstBlock:prev.hash,nextBlock:b.hash,sourceChain:spec.hyper.chain,asset:spec.index}
 let prices=null
 if(pilot||BigInt(order.size)>0n){
  if(pilot)check(BigInt(a.position)===0n&&BigInt(a.free)===BigInt(b.free),'PILOT_POSITION')
  check(pilot||BigInt(order.minOut)>0n&&BigInt(order.maxIn)>0n,'SLIPPAGE')
  const oracle=propose(tape,candles,spec,BigInt(pilot?plan.limits.maxSize:order.size),state,now)
  check(oracle.ready,oracle.issues[0])
  const rows=side=>tape.book[side].map(({price,size})=>[price,size])
  prices={feed:oracle.market,price:oracle.reference.price,time:oracle.reference.time,sourceBlock:b.hash,
   book:digest(['uint256','uint256','uint256[2][]','uint256[2][]'],[plan.chain,tape.book.time,rows('bids'),rows('asks')])}
 }else check(!order.buy&&BigInt(order.minOut)===0n&&BigInt(order.maxIn)===0n,'RECONCILE_ONLY')
 return {pair,prices,typed:messages(plan,order,pair,prices,state),maySign:false,writes:0}
}
module.exports={candidate}
