'use strict'
// Identical pinned contract, role, ledger and canonicality checks for
// the public read service and the independent pre-wallet RPC recheck.
const {check,hash}=require('../automation/v5/finality.cjs')
const {Interface,keccak256,id}=require('ethers')
const {grouped}=require('../automation/group.cjs')
const {pins}=require('../automation/config.cjs')
const ensure=check
const fields='paused proposedTreasury revision minInventory maxInventory maxGrossExposure maxSkew dailyVolumeLimit FEE'.split(' ')
const riskFields='position positionAt marginFresh nativeAligned marginDeficit minMargin maxPosition maxResidual dailyLimit dailyUsed marginAt margin first pending epoch sequence operator positionFresh riskBreach witness'.split(' ')
function fresh(s,now=Date.now()){
 ensure(s.b.time<=now+2000&&now<s.b.time+15000,'Evidence expired · refresh the review.')
}
function deploymentEvents(p,hashes,records){
 if(!records)return []
 check(records.length===8&&records.every((r,i)=>r.tx===hashes[i]&&r.name===p.actions[i].name&&
  hash(r.hash)&&Number.isSafeInteger(r.height)&&r.height>0&&r.bill?.hash===r.tx),'Deployment archive mismatch.')
 return records.map((r,i)=>({height:r.height,hash:r.hash,tx:r.tx,idx:r.idx??i,kind:'V5 · '+r.name,
  body:JSON.stringify({utc:r.utc,fields:{chain:p.chain,nonce:p.actions[i].nonce,feeWei:r.bill.feeWei,
   gasPolicy:r.bill.compliance,exceptions:r.bill.deviations,events:r.events}})})).reverse()
}
// The compiler artifact is pinned. Only parsed ABIs are shared across reads.
const interfaces=new WeakMap()
function abiFor(art){
 if(!interfaces.has(art))interfaces.set(art,{A:new Interface(art.AtomicAMM.abi),H:new Interface(art.AtomicMandate.abi)})
 return interfaces.get(art)
}
async function open(registry,c,signal,m){
 const {plan:p,art,hashes}=m
 check(p.chain===c.chain&&c.key===p.network&&c.wrapped===p.tokens[0]&&c.usdc===p.tokens[1],'Wrong V5 network.')
 const raw=registry.rpc(c,signal,undefined,registry.trader?'swap':'verify'),b=await registry.block(c,raw)
 const {A,H}=abiFor(art)
 const trader=registry.trader
 const call=grouped(raw,A,H,{...p,base:c.wrapped,usd:c.usdc},trader?{trader,fields:new Interface([])}:null)
 const read=(addr,i)=>(name,args=[])=>call('eth_call',[{to:addr,data:i.encodeFunctionData(name,args)},b.tag]).then(x=>i.decodeFunctionResult(name,x))
 const contract=(address,iface)=>({address,iface,read:read(address,iface),values:{}})
 const a=contract(p.amm,A),h=contract(p.mandate,H),T=require('../automation/v5/tokens23.cjs').resolve(c.chain)
 const s={c,plan:p,deploymentEvents:m.events,contracts:{BalancaAMM:a,HedgeMandate:h},a,h,b,raw,call}
 const checks=[]
 // The two trader getters are pinned to this block, never added to the
 // 64-getter aggregate. The latest pre-send simulation remains mandatory.
 if(trader&&registry.inputSide){
  const side=registry.inputSide
  const token=side==='base'?c.wrapped:c.usdc
  const erc=registry.tokenInterface
  const read=(name,args)=>raw('eth_call',[{to:token,data:erc.encodeFunctionData(name,args)},b.tag])
   .then(v=>erc.decodeFunctionResult(name,v)[0])
  checks.push(Promise.all([read('balanceOf',[trader]),read('allowance',[trader,p.amm])]).then(([balance,allowance])=>{
   s.pinnedFunds={from:trader,side,hash:b.hash,tag:b.tag,token,balance,allowance}
  }))
 }
 // The connected market already fills all 64 grouped slots. Keep the
 // trader nonce concurrent, but read it directly at the same block tag.
 if(trader){
  const data=A.encodeFunctionData('nonces',[trader])
  checks.push(raw('eth_call',[{to:p.amm,data},b.tag]).then(out=>{
   const [nonce]=A.decodeFunctionResult('nonces',out)
   s.pinnedNonce={trader,nonce,hash:b.hash}
  }))
 }
 checks.push(raw('eth_call',[{to:p.proofs,data:id('vault()').slice(0,10)},b.tag]).then(v=>check(
  v.toLowerCase()==='0x'+p.amm.slice(2).toLowerCase().padStart(64,'0'),'V5 proof verifier detached.')))
 if(m.readBalances)checks.push(m.readBalances(s,p.roles).then(v=>{s.balances=v}))
 // A native read failure blocks proof preparation, never independent reserve inspection.
 checks.push(raw('eth_getBlockByNumber',[b.tag,false]).then(header=>{
  check(header.hash===b.hash,'V5 checkpoint changed.')
  return require('../automation/v5/anchor233.cjs').anchor(raw,c.chain,header)
 }).then(v=>{s.arb=v},()=>{s.arb=null}))
 for(const [addr,expected] of Object.entries({[p.amm]:p.expectedRuntime.amm,[p.proofs]:p.expectedRuntime.proofs,
  [p.mandate]:p.expectedRuntime.mandate,[c.wrapped]:pins.code.base,[c.usdc]:pins.code.usd,...T.code})){
  checks.push(raw('eth_getCode',[addr,b.tag]).then(x=>check(keccak256(x)===expected,'V5 runtime changed.')))
 }
 checks.push(raw('eth_getStorageAt',[c.wrapped,T.wrapSlot,b.tag]).then(v=>check(BigInt(v)===BigInt(T.wrapper),'WHYPE changed.')),
  raw('eth_getStorageAt',[c.usdc,T.beaconSlot,b.tag]).then(v=>check(BigInt(v)===BigInt(T.beacon),'USDC changed.')),
  raw('eth_call',[{to:T.beacon,data:'0x5c60da1b'},b.tag]).then(v=>check(BigInt(v)===BigInt(T.usdc),'USDC implementation changed.')))
 for(const [dest,names] of [[a,'base usd unit target maxSize treasury guardian recoveryAdmin reporter verifier proofs hedgeMandate roleEpoch paused proposedTreasury revision minInventory maxInventory maxGrossExposure maxSkew dailyVolumeLimit dailyVolume volumeDay FEE economicExposure referenceTime referencePrice lastHyperHeight'],
  [h,'vault account marketId MAX_AGE reconciler witness operator position positionAt dailyLimit dailyUsed marginAt margin positionFresh riskBreach marginFresh riskConfigured nativeAligned marginDeficit minMargin maxPosition maxResidual epoch lastObservation first sequence pending active expiry maxOrder']]){
  for(const k of names.split(' '))checks.push(dest.read(k).then(v=>{
   if(k==='first')dest.values.firstAt=v.observedAt
   else dest.values[k]=v[0]
  }))
 }
 for(const [side,token,dp] of [['base',c.wrapped,18],['quote',c.usdc,6]]){
  checks.push(Promise.all(['ledger','available','reconcile'].map(k=>a.read(k,[token]))).then(([[reserves,committed,hedge,fees],[available],[actual,tracked]])=>{
   check(available===reserves-committed-hedge&&tracked===reserves+fees&&actual>=tracked,'V5 ledger mismatch.')
   s[side]={token,dp,symbol:side==='base'?'WHYPE':'USDC',reserves,committed,hedge,fees,available,tracked,actual}
  }))
 }
 // The last finalized configuration receipt anchors this market even after subsequent trades.
 checks.push(Promise.all([raw('eth_getTransactionReceipt',[hashes[7]]),raw('eth_getTransactionByHash',[hashes[7]]),
  raw('eth_getBlockByNumber',['finalized',false])]).then(async ([r,t,f])=>{
  require('../automation/v5/treasury23.cjs').assessReceipt(p,7,hashes[7],r,t)
  const [inclusion,anchorBlock]=await Promise.all([r.blockNumber,f.number].map(n=>raw('eth_getBlockByNumber',[n,false])))
  check(inclusion.transactions?.[+r.transactionIndex]===hashes[7],'Deployment transaction not found in block.')
  check(!m.records||m.records[7].hash===r.blockHash&&m.records[7].height===+r.blockNumber,'Changed deployment checkpoint.')
  check(+r.blockNumber<=+f.number&&+f.number<=b.height&&
   inclusion.hash===r.blockHash&&
   anchorBlock.hash===f.hash,'Unfinalized deployment.')
  s.finalized={height:+f.number,hash:f.hash,time:+f.timestamp*1000}
 }))
 await Promise.all(checks)
 const x=a.values,y=h.values
 check(x.proofs===p.proofs&&x.hedgeMandate===p.mandate&&x.base===c.wrapped&&x.usd===c.usdc&&x.unit===10n**18n&&
  Object.keys(p.roles).every(k=>(x[k]??y[k])===p.roles[k]||k==='operator'&&BigInt(y.operator)===0n)&&y.vault===p.amm&&y.account===p.roles.account&&y.marketId===p.genesis.marketId&&y.MAX_AGE===300n,'Unbound V5 identity.')
 check(y.riskConfigured&&x.roleEpoch===y.epoch&&x.target===BigInt(p.limits.target)&&x.maxSize===BigInt(p.limits.maxSize),'V5 risk configuration changed.')
 check((await raw('eth_getBlockByNumber',[b.tag,false]))?.hash===b.hash&&!signal.aborted,'Changed checkpoint.')
 y.maxAge=y.MAX_AGE
 const {base,usd,...common}=x
 Object.assign(s,common,y,{baseLedger:s.base})
 fresh(s)
 return s
}
async function readProjection(s){
 const state={...s.a.values,...(s.plan?s.h.values:{}),amm:s.a.address,market:s.h.values.marketId,mandate:s.h.address,account:s.h.values.account,
  maxAge:s.h.values.maxAge,reconciler:s.h.values.reconciler}
 for(const k of fields)state[k]=s[k]
 await Promise.all(riskFields.map(async k=>{
  if(k==='first')state.firstAt=s.firstAt??(await s.h.read(k)).observedAt
  else state[k]=s[k]??(await s.h.read(k))[0]
 }))
 state.dailyVolume=s.dailyVolume??(await s.a.read('dailyVolume'))[0]
 if(!s.plan||!s.balances)ensure((await s.raw('eth_getBlockByNumber',[s.b.tag,false]))?.hash===s.b.hash,'Changed reserve checkpoint.')
 return {deploymentEvents:s.deploymentEvents,finalized:s.finalized,arb:s.arb,address:s.a.address,account:state.account,base:s.base,quote:s.quote,target:s.target,fee:s.FEE,minimum:s.minMargin,cap:s.maxSize,
  height:s.b.height,stamp:s.b.time,paused:s.paused,state,provider:s.plan?'V5 · Elysium RPC':'Elysium RPC',chain:s.c.chain,hash:s.b.hash}
}
module.exports={deploymentEvents,open,readProjection,fresh,fields}
