'use strict'
const {ZeroHash,keccak256}=require('./readonly-ethers.mjs')
const P=require('../vault/positions.cjs')
const telemetry=require('./telemetry.cjs')
const {pins,check,validate,reason}=require('./config.cjs')
const {a,h,head,read,quantity,hash,canonical,network,snapshot,plan,fingerprint,clients}=require('./chain.cjs')
const {profile}=require('./networks.cjs')
const functions={witness:'attestPosition',reconciler:'reconcilePosition'}
const selectors={witness:'0xa68bc61c',reconciler:'0x6739b8c6'}
function compare(info,native,p=pins){
 for(const o of [info,native]){
  check(o?.user===p.account&&o.coin==='HYPE'&&o.id===profile(p).hyper.chain&&o.index===profile(p).index&&P.fresh(o.time),'BAD_OBSERVATION')
  check(typeof o.position==='bigint'&&typeof o.free==='bigint'&&o.free>=0n&&o.position%10000000000000000n===0n,'BAD_AMOUNT')
 }
 check(info.source==='Hyperliquid Info'&&native.source==='HyperEVM L1Read'&&hash(info.responseHash)&&hash(native.hash)&&quantity(native.height)>0n,'SOURCE_IDENTITY')
 check(info.position===native.position,'DIVERGENT_POSITION')
 // No price or margin tolerance invented for the signer. Report both readings, withhold the simulation on disagreement.
 check(info.free===native.free,'DIVERGENT_MARGIN')
 return info.free
}
function build(role,g,info,native,p=pins){
 check(Object.hasOwn(functions,role)&&role===plan(g).action,'WRONG_ACTION')
 compare(info,native,p)
 if(role==='reconciler')check(g.first.size===native.position&&g.first.observedAt<BigInt(Math.floor(native.time/1000)),'WITNESS_MISMATCH')
 const record={address:p.mandate,values:{maxAge:g.MAX_AGE,marketId:g.marketId,account:g.account}}
 const {proof,args}=P.observation({c:profile(p).network,h:record,guard:g,info,l1:role==='reconciler'?native:undefined,first:g.first})
 const data=h.encodeFunctionData(functions[role],args)
 check(data.slice(0,10)===selectors[role]&&g[role]===p[role],'BAD_FUNCTION_OR_SIGNER')
 const tx={from:g[role],to:p.mandate,value:'0x0',data}
 return {tx,proof,method:functions[role],evidence:P.digest(proof),selector:selectors[role]}
}
function budget(gas,price,balance,latest,pending,ceiling=pins.gasCeiling){
 check(latest===pending,'NONCE_BUSY')
 check(gas>0n&&price>0n&&gas<=ceiling,'GAS_LIMIT')
 check(balance>=gas*price,'INSUFFICIENT_GAS')
}
// Static operation names are the only fallback diagnostics crossing a service binding.
async function checked(code,fn){
 try{return await fn()}catch(err){
  if(reason(err)==='SOURCE_OR_VALIDATION_FAILED')check(false,code)
  throw err
 }
}
async function simulate(io,role,g,info,native,p=pins){
 const {call,l1}=io,{tx,proof,method,evidence,selector}=await checked('PROOF_BUILD_FAILED',()=>build(role,g,info,native,p))
 let b=await checked('HEAD_READ_FAILED',()=>head(call,p))
 const observed=Math.floor(proof.source.time/1000)
 if(Number(b.timestamp)<observed){
  await new Promise(r=>setTimeout(r,1100))
  b=await checked('HEAD_READ_FAILED',()=>head(call,p))
 }
 check(quantity(b.number)>=quantity(g.block.number)&&Number(b.timestamp)>=observed,'SOURCE_AHEAD_OF_CHAIN')
 const fields=['sequence','epoch','first','lastObservation','minMargin','witness','reconciler','operator','active','pending']
 const jobs=[...fields.map(k=>[k,p.mandate,h]),...['roleEpoch','revision','paused','hedgeMandate'].map(k=>[k,p.amm,a])]
 check(plan(g).action===role&&P.fresh(info.time)&&P.fresh(native.time),'STALE_OBSERVATION')
 const checks=[...jobs.map(async ([name,to,iface])=>{
  const v=await read(call,to,iface,name,b.number)
  check(name==='first'?P.digest(g.first)===P.digest(v):g[name]===v,'STATE_CHANGED')
 }),canonical(call,g.block),canonical(l1,{number:native.height,hash:native.hash,timestamp:'0x'+Math.floor(native.time/1000).toString(16)}),
  l1('eth_chainId').then(x=>check(quantity(x)===BigInt(p.hyper),'WRONG_NETWORK'))]
 // Keep the two sender-specific operations out of mixed transport batches.
 const [price,balance,confirmed,pending]=await checked('STATE_READ_FAILED',()=>Promise.all([
  call('eth_gasPrice'),call('eth_getBalance',[tx.from,b.number]),
  call('eth_getTransactionCount',[tx.from,'latest']),call('eth_getTransactionCount',[tx.from,'pending']),...checks
 ]))
 // Both calls keep the original sender. They share a JSON-RPC envelope,
 // never a Multicall. A failed member invalidates the entire decision.
 const [raw,gas]=await Promise.all([
  checked('CALL_FAILED',()=>call('eth_call',[tx,b.number])),
  checked('ESTIMATE_FAILED',()=>call('eth_estimateGas',[tx]))
 ])
 check(raw==='0x','SIMULATION_REJECTED')
 await checked('CANONICAL_READ_FAILED',()=>Promise.all([canonical(call,b),
  call('eth_chainId').then(x=>check(quantity(x)===BigInt(p.chain),'WRONG_CHAIN'))]))
 check(P.fresh(info.time)&&P.fresh(native.time)&&P.fresh(Number(b.timestamp)*1000)&&plan(g).action===role,'STALE_OBSERVATION')
 const values=[gas,price,balance,confirmed,pending].map(quantity)
 let blocked=null
 try{budget(...values)}catch(e){blocked=reason(e)}
 return {method,selector,evidence,simulationBlock:b,calldataHash:keccak256(tx.data),
  gas:values[0],gasPrice:values[1],balance:values[2],nonce:values[3],pendingNonce:values[4],blocked,
  proof,simulated:true,maySign:false}
}
async function sources(io,p=pins){
 const {network}=profile(p)
 const [info,native]=await Promise.all([
  checked('INFO_FAILED',()=>P.capture(network,io.post,p.account,io.signal)),
  checked('L1_FAILED',()=>P.native(network,io.l1,p.account))
 ])
 compare(info,native,p)
 return {info,native}
}
function parseTask(task,role){
 check(Object.hasOwn(functions,role)&&task&&Object.keys(task).sort().join(',')==='fingerprint,role'&&
  hash(task.fingerprint)&&task.role===role,'DENIED_TASK')
}
async function review(env,role,task){
 let stage,stats
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),42000)
 try{
  validate(env);parseTask(task,role)
  stats=telemetry.create()
  const io=clients(ctrl.signal,stats),g=await snapshot(io.call)
  check(fingerprint(g)===task.fingerprint&&plan(g).action===role,'STATE_CHANGED')
  stage='sources'
  const {info,native}=await sources(io)
  stage='simulation'
  const result=await simulate(io,role,g,info,native)
  return {ok:true,info,native,result,stage,stats}
 }catch(e){return {ok:false,error:reason(e),...(stats?{stats}:{}),...(stage?{stage}:{})}}finally{clearTimeout(timer);ctrl.abort()}
}
module.exports={checked,functions,selectors,compare,build,budget,simulate,review,sources,parseTask}
