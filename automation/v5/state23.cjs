'use strict'
const {check,reason}=require('../config.cjs')
const {Interface,keccak256,ZeroHash,ZeroAddress}=require('../readonly-ethers.mjs')
const {profiles}=require('../networks.cjs'),C=require('../chain.cjs'),L=require('../live.cjs')
const {grouped}=require('../group.cjs'),{inspectTape}=require('../activation21/guards.cjs')
const {propose}=require('../../market/oracle.cjs')
const {fresh}=require('./finality.cjs')
const spec23=typeof PUBLIC23==='undefined'?require('./manifest23.json'):PUBLIC23
const {actions,rpc,...release}=spec23
const abi=(items)=>new Interface(items.map(x=>'function '+x.split(':')[0]+'() view returns ('+x.split(':')[1]+')'))
const a=abi(['paused:bool','revision:uint256','roleEpoch:uint256','proofs:address','hedgeMandate:address','pilotDigest:bytes32',
 'treasury:address','guardian:address','recoveryAdmin:address','reporter:address','verifier:address','base:address','usd:address',
 'maxSize:uint128','economicExposure:uint256','proposedTreasury:address','referenceTime:uint64','consumed:uint128'])
const h=abi(['vault:address','witness:address','reconciler:address','account:address','operator:address','epoch:uint256','expiry:uint64',
 'maxOrder:uint128','marketId:bytes32','sequence:uint256','lastObservation:uint256','pending:int256','active:bytes32','position:int256',
 'first:address,bytes32,uint256,int128,uint128,uint64,bytes32','riskConfigured:bool','minMargin:uint128'])
const fields=new Interface(['function market() view returns(uint128 oracle,uint128 mark,uint128 depth,uint64 time,uint16 spread,uint16 volatility,uint16 slippage,int16 funding)',
 'function volumeDay() view returns(uint256)','function target() view returns(uint128)','function available(address) view returns(uint128)','function ledger(address) view returns(uint128,uint128,uint128,uint128)',
 'function maxGrossExposure() view returns(uint128)','function maxSkew() view returns(uint128)','function minInventory() view returns(uint128)',
 'function maxInventory() view returns(uint128)','function dailyVolumeLimit() view returns(uint256)','function dailyVolume() view returns(uint256)',
 'function maxResidual() view returns(uint128)','function maxPosition() view returns(uint128)','function dailyLimit() view returns(uint128)'])
async function state(p=release,io=C.clients(AbortSignal.timeout(12000),undefined,p.network),trader=null){
 const read=io.direct
 const [b,id]=await Promise.all([read('eth_getBlockByNumber',['latest',false]),read('eth_chainId',[])])
 check(+id===p.chain&&C.hash(b.parentHash),'WRONG_CHAIN')
 fresh(b,Date.now())
 const tag=b.number,scope={...p,base:p.tokens[0],usd:p.tokens[1]}
 const code=await Promise.all(['amm','mandate','proofs'].map(k=>read('eth_getCode',[p[k],tag])))
 await C.canonical(read,b)
 if(code.every(x=>x==='0x'))return {block:b,status:'NOT_DEPLOYED'}
 for(const [i,k] of ['amm','mandate','proofs'].entries()){
  check(code[i]!=='0x','PARTIAL_DEPLOYMENT')
  check(keccak256(code[i])===p.expectedRuntime[k],'BYTECODE_MISMATCH')
 }
 const call=grouped(read,a,h,scope,trader?{trader,fields}:null),out={block:b,chain:p.chain,amm:p.amm,mandate:p.mandate,trader:trader||p.roles.treasury}
 const jobs=[]
 for(const [address,iface] of [[p.amm,a],[p.mandate,h]]){
  iface.forEachFunction(fn=>jobs.push(call('eth_call',[{to:address,data:fn.selector},tag]).then(raw=>{
   const values=iface.decodeFunctionResult(fn,raw)
   if(fn.name==='first')out.firstEvidence=values[6]
   else out[fn.name]=values[0]
  })))
 }
 const nonce=new Interface(['function nonces(address) returns (uint256)','function reconcile(address) returns(uint256,uint256)'])
 jobs.push(call('eth_call',[{to:p.amm,data:nonce.encodeFunctionData('nonces',[out.trader])},tag])
  .then(x=>out.nonce=nonce.decodeFunctionResult('nonces',x)[0]))
 for(const t of p.tokens)jobs.push(call('eth_call',[{to:p.amm,data:nonce.encodeFunctionData('reconcile',[t])},tag])
  .then(x=>{
   const [actual,tracked]=nonce.decodeFunctionResult('reconcile',x)
   check(actual>=tracked,'DEFICIT')
   if(!trader)check(tracked===0n,'CAPITAL_PRESENT')
  }))
 if(trader){
  const get=async(k,args=[])=>{
   const to=['maxResidual','maxPosition','dailyLimit'].includes(k)?p.mandate:p.amm
   const raw=await call('eth_call',[{to,data:fields.encodeFunctionData(k,args)},tag])
   return fields.decodeFunctionResult(k,raw)
  }
  for(const k of ['volumeDay','target','maxGrossExposure','maxSkew','minInventory','maxInventory','dailyVolumeLimit','dailyVolume','maxPosition','maxResidual','dailyLimit'])
   jobs.push(get(k).then(([v])=>out[k]=v))
  jobs.push(get('market').then(row=>out.market={time:row.time,depth:row.depth}))
  for(const [i,t] of p.tokens.entries())jobs.push(Promise.all([get('available',[t]),get('ledger',[t])]).then(([[available],[reserves,committed,hedge,fees]])=>{
   check(available===reserves-committed-hedge,'LEDGER_MISMATCH')
   out[i?'quote':'baseLedger']={reserves,available,fees}
  }))
 }
 await Promise.all(jobs)
 await C.canonical(read,b)
 fresh(b,Date.now())
 check(out.proofs===p.proofs&&out.hedgeMandate===p.mandate&&out.vault===p.amm&&out.base===p.tokens[0]&&out.usd===p.tokens[1],'WRONG_TARGET')
 for(const [k,v] of Object.entries(p.roles))check(out[k]===(k==='operator'&&(!trader||out[k]===ZeroAddress)?ZeroAddress:v),'ROLE_MISMATCH')
 if(trader){
  check(out.marketId===p.genesis.marketId&&out.proposedTreasury===ZeroAddress&&out.riskConfigured&&out.epoch===out.roleEpoch,'ACTIVE_STATE_CHANGED')
  for(const [k,v] of Object.entries(p.limits))if(k!=='nonce')check(BigInt(v)===out[k],'LIMIT_CHANGED')
  return {...out,status:'VERIFIED_V5',verified:true,planHash:p.planHash}
 }
 check(out.paused&&out.proposedTreasury===ZeroAddress&&out.active===ZeroHash&&out.pending===0n&&out.firstEvidence===ZeroHash&&
  out.position===0n&&out.economicExposure===0n&&out.pilotDigest===ZeroHash&&out.nonce===0n&&out.riskConfigured&&
  out.expiry===0n&&out.maxOrder===0n&&out.lastObservation===0n&&out.referenceTime===0n&&out.consumed===0n&&
  out.minMargin===BigInt(p.limits.minMargin)&&out.maxSize===BigInt(p.limits.maxSize)&&out.roleEpoch===out.epoch,'NOT_EMPTY_GENESIS')
 for(const [k,val] of Object.entries(p.genesis))check(String(out[k])===val,'GENESIS_CHANGED')
 return {...out,market:{time:0,depth:0},status:'PAUSED_GENESIS'}
}
async function collect(p=release,atomic=false,role='observer'){
 const spec=profiles[p.network]
 check(spec.network.chain===p.chain&&spec.hyper.chain===p.source.chain&&spec.index===p.source.asset&&
  p.roles.account&&p.network===spec.network.env,'SOURCE_IDENTITY')
 const external=atomic?(_,signal)=>require('./hyper235.cjs').snapshot(C.clients(signal,undefined,p.network).l1,p):L.external
 const [t,c]=await Promise.all([L.observe(p.network,fetch,external,p,{atomic}),L.candles(p.network,fetch,undefined,
  e=>{if(e.status!=='OK')console.warn(JSON.stringify({event:'candle238',role,...e}))}).catch(()=>null)])
 if(atomic){
  const issue=require('./source239.cjs').sourceIssue(t,spec,p.roles.account)
  if(issue)throw Error(issue)
  check(t.external,'HYPER_RPC_UNAVAILABLE')
 }
 const x=inspectTape(t,spec)
 check(t.account?.user===p.roles.account&&t.orders?.user===p.roles.account&&t.external.account===p.roles.account,'UNVERIFIED_ACCOUNT')
 const result=propose(t,c,spec,BigInt(p.limits.maxSize))
 const issues=[...result.issues]
 if(t.orders.all||BigInt(t.account.position)!==0n||BigInt(t.external.position)!==0n||
  BigInt(t.account.free)!==BigInt(t.external.free))issues.push('POSITION_OR_MARGIN')
 if(!Number.isSafeInteger(t.account.time)||t.account.time>Date.now()||Date.now()-t.account.time>=15000)issues.push('STALE_ACCOUNT')
 return {t,c,issues,summary:{prices:x,orders:t.orders.all,info:{time:t.account.time,position:t.account.position,margin:t.account.free},
  l1Read:{time:t.external.time,position:t.external.position,margin:t.external.free},issues}}
}
async function status(p=release){
 const started=Date.now()
 const [s,x]=await Promise.all([state(p).catch(e=>({status:reason(e)})),collect(p).catch(e=>({summary:{issues:[reason(e)]}}))])
 return {started,observedAt:Date.now(),contract:s.status,block:s.block&&{number:s.block.number,hash:s.block.hash,time:s.block.timestamp},...x.summary}
}
module.exports={state,collect,status,release}
