'use strict'
// A scheduled read is independent of the wallet, order grants and signing paths.
// Use the reviewed V5 mandate. The old V4 profile remains separate.
const C=require('../chain.cjs')
const {gateway}=require('./rpc234.cjs')
const {check}=require('../config.cjs')
const {state}=require('../v5/state23.cjs')
const {anchor}=require('../v5/anchor233.cjs')
const {windowAt}=require('./guards.cjs')
const {direction}=require('../open20.cjs')
const {stringify}=require('../cycle.cjs')
const {fresh}=require('../../vault/positions.cjs')
const plain=x=>JSON.parse(stringify(x))
function profile(p){
 return {...p.roles,chain:p.chain,hyper:p.source.chain,base:p.tokens[0],usd:p.tokens[1],amm:p.amm,
  mandate:p.mandate,market:p.genesis.marketId,code:p.expectedRuntime}
}
function reader(key,send,signal=AbortSignal.timeout(14500)){
 const c=require('../networks.cjs').profiles[key].network
 // The single Testnet endpoint bills headers and eth_getCode as well as calls.
 // Keep the scheduler off its burst limit, including on partial batch retries.
 const transport=key==='testnet'?C.paced(send,signal,Date.now,undefined,null,c.rpcURL):send
 const batch=require('../../multi/reads.js').create(transport,
  {capacity:1,spacing:550,timeout:8000})
 return C.bounded(batch(c,signal,'verify'),signal)
}
async function diagnostics(p){
 const started=Date.now()
 const source=require('../v5/state23.cjs'),{reason}=require('../config.cjs')
 const [s,x]=await Promise.all([gateway(p.network)(send=>state(p,{direct:reader(p.network,send)},p.roles.treasury)).catch(e=>({status:reason(e)})),
  source.collect(p).catch(e=>({summary:{issues:[reason(e)]}}))])
 return {started,observedAt:Date.now(),contract:s.status,block:s.block&&{number:s.block.number,hash:s.block.hash,time:s.block.timestamp},...x.summary}
}
async function ledger(key,p){
 check(p.network===key,'WRONG_CHAIN')
 return gateway(key)((send,provider)=>snapshot(key,p,send,provider))
}
async function snapshot(key,p,send,provider){
 const raw=reader(key,send,AbortSignal.timeout(20000)),io={direct:raw}
 const g=await state(p,io,p.roles.treasury)
 check(g.verified&&g.planHash===p.planHash,'UNVERIFIED_DEPLOYMENT')
 const head=g.block
 const [finalized,price,arb,positionFresh,marginFresh]=await Promise.all([
  raw('eth_getBlockByNumber',['finalized',false]),raw('eth_gasPrice',[]),anchor(raw,p.chain,head),
  C.read(raw,p.mandate,C.h,'positionFresh',head.number),C.read(raw,p.mandate,C.h,'marginFresh',head.number)])
 await Promise.all([head,finalized].map(b=>C.canonical(raw,b)))
 const select=({number,hash,timestamp})=>({number,hash,timestamp})
 return plain({provider,chain:p.chain,planHash:p.planHash,version:5,verifiedDeployment:true,head:select(head),finalized:select(finalized),
  arbSys:{...arb,chainId:arb.id,arbOS:arb.version},gasPrice:C.quantity(price),window:windowAt(head,finalized),
  vault:{revision:g.revision,epoch:g.epoch,sequence:g.sequence,paused:g.paused,operator:g.operator,account:g.account,
   positionFresh,marginFresh,minMargin:g.minMargin,active:g.active,pending:g.pending,position:g.position,
   rows:[g.baseLedger,g.quote],target:g.target,inventoryDeviation:g.economicExposure-g.target,inventory:g.economicExposure,
   maxResidual:g.maxResidual,maxPosition:g.maxPosition,maxSize:g.maxSize}})
}
// Positive inventory is long even below target. A pending order influences the
// projection, never the actual delta. No order is emitted by this calculation.
function evaluate(ledger,market,now=Date.now()){
 const v=ledger?.vault,d=market?.dedicated
 if(!v||!d||!fresh(d.at,now)||!fresh(+ledger.head.timestamp*1000,now)||!fresh(market.prices?.time,now))
  return {status:'UNVERIFIED_OBSERVATION',exposure:null,executable:false}
 const pos=BigInt(d.position),stock=BigInt(v.inventory),net=stock+pos,abs=x=>x<0n?-x:x
 const pending=BigInt(v.pending),flags=[]
 if(v.paused)flags.push('MARKET_PAUSED')
 if(BigInt(v.operator)===0n)flags.push('OPERATOR_REVOKED')
 if(!market.sample?.ready||!market.prices.agree||!market.prices.validSpread)flags.push('PRICE_CHECK')
 if(!v.positionFresh||!v.marginFresh||BigInt(v.position)!==pos)flags.push('RECONCILE_POSITION')
 if(d.orders||pending||BigInt(v.active))flags.push('RECOVER_ORDERS')
 if(!d.complete)flags.push('FILL_HISTORY_INCOMPLETE')
 if(BigInt(d.free)<BigInt(v.minMargin))flags.push('INSUFFICIENT_MARGIN')
 if(abs(net)>BigInt(v.maxResidual)||abs(pos)>BigInt(v.maxPosition))flags.push('RISK_LIMIT')
 const size=BigInt(v.maxSize)
 const target=-stock < -BigInt(v.maxPosition)?-BigInt(v.maxPosition):-stock
 return plain({status:net===0n?'FLAT':flags.length?'BLOCKED':'REVIEW_REQUIRED',exposure:net,inventory:stock,
  hedge:pos,ratioBps:stock&&pos<0n?-pos*10000n/stock:stock?0n:null,desired:target,proposal:target-pos,
  projectedAfterPending:net+pending,free:d.free,flags,executable:false,
  directions:[false,true].map(buy=>({buy,size,...direction(stock,pos,pending,size,buy)}))})
}
module.exports={ledger,evaluate,profile,reader,diagnostics,gateway}
