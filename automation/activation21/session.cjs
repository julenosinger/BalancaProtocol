'use strict'
// Unsigned open-market companion. The historical paused authorization cannot enter this flow.
// Inputs are collected again for the second leg. No signing key or broadcast transport is used.
const C=require('../chain.cjs'),W=require('../policy.cjs'),P=require('../../vault/positions.cjs')
const R=require('../receipts.cjs'),{check}=require('../config.cjs')
const {profile}=require('../networks.cjs')
const {ZeroHash,ZeroAddress}=require('../readonly-ethers.mjs')
const {inventory}=require('../fleet.cjs')
const {evaluate}=require('../open20.cjs')
const {windowAt,budget}=require('./guards.cjs')
const lanes=['witness','reconciler']
const purpose='Balança.V4.Open.RecordOnly.v2'
function snapshot(p,g,ledger){
 // C.monitorSnapshot runs the complete identity and runtime check. Pin the reviewed actors again.
 profile(p)
 for(const k of ['treasury','guardian','recoveryAdmin','reporter','verifier','witness','reconciler','operator','account','base','usd'])
  check(g[k]===p[k],'WRONG_ROLE_OR_ASSET')
 check(g.vault===p.amm&&g.hedgeMandate===p.mandate&&g.marketId===p.market&&g.minMargin===p.minMargin&&g.riskConfigured,'WRONG_MARKET')
 check(g.paused===false&&!ledger.paused&&g.operator===ZeroAddress&&g.active===ZeroHash&&g.pending===0n,'OPEN_PROFILE_REQUIRED')
 check(g.MAX_AGE===300n&&g.roleEpoch===g.epoch&&ledger.market===p.market,'STATE_CHANGED')
 const [base,quote]=ledger.rows
 check(base.token===p.base&&quote.token===p.usd&&base.reserves+quote.reserves>0n,'RESERVE_MISMATCH')
 for(const row of ledger.rows)check(row.reserves===row.available+row.committed+row.hedge&&row.available>=0n,'RESERVE_MISMATCH')
 return {purpose,chain:p.chain,hyper:p.hyper,market:p.market,amm:p.amm,mandate:p.mandate,
  witness:p.witness,reconciler:p.reconciler,account:p.account,operator:p.operator,epoch:String(g.epoch),
  next:String(g.sequence+1n),rows:P.digest(ledger.rows),minMargin:String(g.minMargin),profile:P.digest(p)}
}
function review(p,g,ledger,from,until,price,limits){
 const base=snapshot(p,g,ledger)
 check(g.first.evidence===ZeroHash&&C.plan(g).action==='witness','RECOVER_FIRST')
 check(Number.isSafeInteger(from)&&Number.isSafeInteger(until)&&from<=Number(g.block.timestamp)&&
  until>Number(g.block.timestamp)&&until-from<=300&&from>0,'SESSION_WINDOW')
 check(typeof price==='bigint'&&price>0n,'INVALID_GAS')
 const gas={}
 for(const role of lanes){
  const units=limits[role]
  check(typeof units==='bigint'&&units>0n&&units<=p.gasCeiling&&g.gas[role]>=units*price,'SESSION_BUDGET')
  gas[role]=String(units)
 }
 const plan={...base,revision:String(g.revision),from,until,gas,price:String(price),perRole:1,
  calibratedAt:g.block,position:'0',free:'0',value:'0',maxTotalWei:String((limits.witness+limits.reconciler)*price)}
 return {...plan,id:P.digest(plan),maySign:false,writes:0}
}
function stage(a,p,g,ledger,role,now){
 const {id,maySign,writes,...body}=a
 const i=lanes.indexOf(role)
 check(i>=0&&a.purpose===purpose&&P.digest(body)===id&&maySign===false&&writes===0&&a.perRole===1,'INVALID_INTENT')
 check(Object.entries(snapshot(p,g,ledger)).every(([k,v])=>a[k]===v)&&
  g.revision===BigInt(a.revision)+BigInt(i)&&C.plan(g).action===role,'STATE_CHANGED')
 check(Number.isSafeInteger(now)&&now>=a.from&&a.until-a.from<=300&&a.until-now>(i?15:30),'SESSION_EXPIRED')
 check(a.position==='0'&&a.free==='0'&&a.value==='0'&&BigInt(a.price)>0n&&
  lanes.every(k=>BigInt(a.gas[k])>0n&&BigInt(a.gas[k])<=p.gasCeiling)&&
  (BigInt(a.gas.witness)+BigInt(a.gas.reconciler))*BigInt(a.price)===BigInt(a.maxTotalWei),'SESSION_BUDGET')
}
async function confirm(call,p,a,row,role){
 check(lanes.includes(role)&&row?.role===role&&row.id===a.id&&C.hash(row.tx)&&
  C.hash(row.calldataHash)&&C.hash(row.evidence)&&/^[0-9]+$/.test(row.nonce),'RECOVERY_REQUIRED')
 const r=await R.inspect(call,{tx:row.tx,role,nonce:BigInt(row.nonce),calldataHash:row.calldataHash},p)
 if(r.finality!=='FINALIZED')return r
 const f=r.fields
 check(f.size===0n&&f.freeMargin===0n&&f.next===BigInt(a.next)&&
  (role==='witness'?f.evidence===row.evidence:f.sourceB===row.evidence&&f.sourceA===row.first),'EVENT_MISMATCH')
 return r
}
async function liveSources(io,p){
 const spec=profile(p)
 check(spec.deployment?.account===p.account&&spec.deployment?.amm===p.amm,'UNVERIFIED_ACCOUNT')
 const [{info,native},tape]=await Promise.all([W.sources(io,p),require('../live.cjs').observe(spec.network.env)])
 return {info,native,tape}
}
async function prepare({p,io,a,records,control,sources=liveSources}){
 const {call}=io
 const role=records.witness?'reconciler':'witness'
 // Uncertain slots are never interpreted as permission to sign again.
 check(!Object.hasOwn(records,'reconciler')&&(!Object.hasOwn(records,'witness')||records.witness?.tx),'RECOVERY_REQUIRED')
 const gate=async()=>{
  const x=await control()
  check(x.stopped===0&&x.emergency_stop===0&&x.breaker==='CLOSED'&&x.review===a.id,'EMERGENCY_STOP')
 }
 await gate()
 const first=records.witness?await confirm(call,p,a,records.witness,'witness'):null
 if(first)check(first.finality==='FINALIZED','RECOVERY_REQUIRED')
 const g=await C.monitorSnapshot(call,p),ledger=await inventory(call,g,p)
 stage(a,p,g,ledger,role,Math.floor(Date.now()/1000))
 await C.canonical(call,a.calibratedAt)
 const final=await call('eth_getBlockByNumber',['finalized',false])
 const window=windowAt(g.block,final)
 await C.canonical(call,final)
 if(!first)check(window.gapSeconds+30<a.until-Math.floor(Date.now()/1000),'FINALITY_WINDOW')
 else check(first.block<Number(g.block.number)&&first.fields.evidence===g.first.evidence&&
  first.fields.observedAt===g.first.observedAt&&g.first.size===0n&&g.first.freeMargin===0n,'WITNESS_CHANGED')
 const {info,native,tape}=await sources(io,p,g)
 const risk=evaluate(g,ledger,info,native,p)
 const spec=profile(p),prices=require('./guards.cjs').inspectTape(tape,spec)
 check(prices.agree&&prices.validSpread&&C.quantity(tape.external.height)>0n&&
  !tape.context.issues?.length&&
  tape.external.account===p.account&&BigInt(tape.external.position)===native.position&&
  BigInt(tape.external.free)===native.free,'DIVERGENT_PRICE')
 await C.canonical(io.l1,{number:tape.external.height,hash:tape.external.hash,timestamp:'0x'+Math.floor(tape.external.time/1000).toString(16)})
 check(tape.orders?.user===p.account&&tape.orders.all===0&&P.fresh(tape.orders.at)&&
  tape.fills?.user===p.account&&tape.fills.complete===true&&P.fresh(tape.fills.end)&&tape.fills.end-tape.fills.start===86400000&&tape.fills.rows.length===0,'OPEN_ORDERS_OR_FILLS')
 check(!risk.order&&risk.position===0n&&risk.margin===0n&&(!first||
  (BigInt(native.height)>BigInt(records.witness.hyperHeight)&&native.time>Number(g.first.observedAt)*1000)),'RECORD_ONLY')
 const sim=await W.simulate(io,role,g,info,native,p)
 check(sim.simulated&&!sim.blocked&&sim.selector===W.selectors[role],'SIMULATION_REJECTED')
 const fees=budget(sim.gas,sim.gasPrice,sim.balance)
 check(BigInt(fees.deficitWei)===0n&&BigInt(fees.ceiling)<=BigInt(a.gas[role])&&sim.gasPrice<=BigInt(a.price),'SESSION_BUDGET')
 const {tx}=W.build(role,g,info,native,p)
 const latest=await C.monitorSnapshot(call,p)
 check(C.fingerprint(g)===C.fingerprint(latest),'STATE_CHANGED')
 const [n,m]=await Promise.all(['latest','pending'].map(tag=>call('eth_getTransactionCount',[p[role],tag])))
 check(C.quantity(n)===sim.nonce&&C.quantity(m)===sim.nonce,'NONCE_BUSY')
 await gate()
 stage(a,p,g,ledger,role,Math.floor(Date.now()/1000))
 check(P.fresh(tape.started)&&P.fresh(tape.external.time)&&P.fresh(tape.orders.at)&&P.fresh(tape.context.received)&&P.fresh(info.time)&&P.fresh(native.time),'STALE_OBSERVATION')
 return {role,review:{role,id:a.id,calldataHash:sim.calldataHash,evidence:sim.evidence,nonce:String(sim.nonce),
  first:first?.fields.evidence||null,hyperHeight:native.height},tx,fees,risk,window,maySign:false,writes:0}
}
module.exports={review,stage,confirm,prepare}
