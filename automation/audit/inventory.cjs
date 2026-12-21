'use strict'
// Economic state and contract credit are distinct. Observations never confer hedge credit.
const C=require('../chain.cjs'),W=require('../policy.cjs'),fleet=require('../fleet.cjs')
const {profile}=require('../networks.cjs'),{explain}=require('../exposure.cjs')
const {postRotation:p,check,reason}=require('../config.cjs')
const {stringify}=require('../cycle.cjs'),P=require('../../vault/positions.cjs')
function assess(target,ledger,evidence){
 check(ledger.market===target.market&&ledger.paused===true&&ledger.tradeAuthorized===false&&
  ledger.rows.length===2&&ledger.rows[0].token===target.base&&ledger.rows[1].token===target.usd,'WRONG_MARKET')
 const held=ledger.rows[0].reserves
 check(held-ledger.target===ledger.inventoryDeviation,'EXPOSURE_MISMATCH')
 const observed=evidence?.position??null,free=evidence?.free??null
 const x=explain(held,ledger.target,observed,free,target.minMargin,true)
 return {chain:target.chain,market:target.market,scope:'PAUSED_READ_ONLY',reserves:ledger.rows,
  contractCredit:{position:ledger.attestedPosition,margin:ledger.attestedMargin},
  externalObservation:x,minimumFree:target.minMargin,
  quantities:{observed,desired:null,proposed:0n,executable:0n,sent:0n,filled:0n,residual:x.residual},
  marginShortfall:free===null?null:free>=target.minMargin?0n:target.minMargin-free,
  hold:x.reasons,tradeAuthorized:false,maySign:false,writes:0}
}
async function inspect(io,target){
 const g=await C.snapshot(io.call,target)
 const [ledger,observations]=await Promise.all([fleet.inventory(io.call,g,target),W.sources(io,target)])
 W.compare(observations.info,observations.native,target)
 await C.canonical(io.call,g.block)
 check(P.fresh(Number(C.quantity(g.block.timestamp))*1000)&&P.fresh(observations.info.time)&&P.fresh(observations.native.time),'STALE_OBSERVATION')
 return {...assess(target,ledger,observations.info),historical:true,paused:g.paused,block:g.block,sequence:g.sequence,
  observedAt:observations.info.time,infoHash:observations.info.responseHash,
  hyperBlock:observations.native.height,hyperHash:observations.native.hash,openOrders:0}
}
if(require.main===module)inspect(C.clients(AbortSignal.timeout(35000),undefined,profile(p).network.env),p)
 .then(x=>console.log(stringify(x))).catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={assess,inspect}
