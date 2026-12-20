'use strict'
// Manual Treasury review only. Never connects a wallet or broadcasts.
const {getAddress,ZeroAddress,ZeroHash,keccak256}=require('./readonly-ethers.mjs')
const {pins,check,reason}=require('./config.cjs')
const C=require('./chain.cjs'),{stringify}=require('./cycle.cjs')
const P=require('../vault/positions.cjs')
const cap=500000000000000000n,expiry=1801872000n
const {nominated}=require('./config.cjs')
// Exact scope of this one manual rotation. Nonces, fees and balances remain live.
const unit=10n**18n
const inventory=Object.freeze({target:unit,maxSize:unit/10n,minInventory:0n,maxInventory:2n*unit,
 maxGrossExposure:2n*unit,maxSkew:unit,dailyVolumeLimit:10n*unit,dailyVolume:0n})
const afterRotation=Object.freeze({...inventory,epoch:1n,roleEpoch:1n,sequence:2n,revision:7n,maxOrder:cap,expiry,
 maxPosition:2000000000000000000n,maxResidual:200000000000000000n,dailyLimit:10000000000000000000n,
 dailyUsed:0n,position:0n,margin:0n,minMargin:10000000n,MAX_AGE:300n})
const beforeRotation=Object.freeze({...afterRotation,sequence:1n,revision:6n})
function checkProfile(g,expected){
 for(const [name,value] of Object.entries(expected))check(g[name]===value,'ROTATION_PROFILE_DRIFT')
}
function candidate(input,p=pins){
 check(typeof input==='string'&&/^0x[0-9a-fA-F]{40}$/.test(input),'WITNESS_ADDRESS')
 const address=getAddress(input)
 check(BigInt(address)>65535n&&!Object.values(p).includes(address),'ROLE_COLLISION')
 if(p===pins)check(address===nominated,'NOT_NOMINATED')
 return address
}
function clean(g){
 check(g.paused===true&&g.active===ZeroHash&&g.pending===0n&&g.first.evidence===ZeroHash&&g.attestation===ZeroHash,'PENDING_STATE')
 check(g.maxOrder===cap&&g.expiry===expiry&&g.epoch===g.roleEpoch,'OPERATOR_CHANGED')
}
async function details(call,g,p=pins){
 const names='expiry maxOrder maxPosition maxResidual dailyLimit dailyUsed attestation'.split(' ')
 await Promise.all([
  ...names.map(async k=>{g[k]=await C.read(call,p.mandate,C.h,k,g.block.number)}),
  ...Object.keys(inventory).map(async k=>{g[k]=await C.read(call,p.amm,C.a,k,g.block.number)})
 ])
 await C.canonical(call,g.block)
 return g
}
function request(g,witness,p=pins,operator=false){
 clean(g)
 const second=candidate(witness,p)
 const fn=operator?'configure':'rotateObserver'
 if(operator)check(g.operator===ZeroAddress&&g.witness===second&&g.expiry>BigInt(g.block.timestamp),'OPERATOR_NOT_ELIGIBLE')
 else check(g.operator===p.operator&&g.witness===p.witness,'ROLE_CHANGED')
 const args=operator?[p.operator,expiry,cap]:[p.reconciler,second]
 const data=C.h.encodeFunctionData(fn,args)
 const decoded=Array.from(C.h.decodeFunctionData(fn,data))
 check(decoded.every((v,i)=>v===args[i])&&data.slice(0,10)===(operator?'0x51d1ee34':'0x7ac45a13'),'BAD_INTENT')
 return {method:fn,decoded,calldataHash:keccak256(data),transaction:{to:p.mandate,from:p.treasury,value:'0x0',data}}
}
async function simulate(io,address,p=pins,operator=false){
 const witness=candidate(address,p)
 const current=operator?{...p,witness,operator:ZeroAddress}:p
 const g=await details(io.call,await C.snapshot(io.call,current),current)
 if(p===pins)checkProfile(g,operator?afterRotation:beforeRotation)
 const review=request(g,witness,p,operator),tx=review.transaction,tag=g.block.number
 const [info,code,confirmed,pending,sim,estimate,price,balance,witnessBalance,witnessNonce]=await Promise.all([
  P.capture(require("./networks.cjs").profile(p).network,io.post,p.account,io.signal),io.call('eth_getCode',[witness,tag]),
  io.call('eth_getTransactionCount',[p.treasury,'latest']),io.call('eth_getTransactionCount',[p.treasury,'pending']),
  io.call('eth_call',[tx,tag]),io.call('eth_estimateGas',[tx]),io.call('eth_gasPrice'),io.call('eth_getBalance',[p.treasury,tag]),
  io.call('eth_getBalance',[witness,tag]),io.call('eth_getTransactionCount',[witness,tag])
 ])
 check(code==='0x'&&sim==='0x'&&C.quantity(confirmed)===C.quantity(pending),'ADMIN_PREFLIGHT')
 const gas=C.quantity(estimate),gasPrice=C.quantity(price)
 check(gas>0n&&gas<=p.gasCeiling&&gasPrice>0n&&C.quantity(balance)>=gas*gasPrice,'ADMIN_GAS')
 await C.canonical(io.call,g.block)
 check(P.fresh(info.time)&&P.fresh(Number(g.block.timestamp)*1000),'STALE_OBSERVATION')
 return {...review,witness,chain:p.chain,before:g,bytecodeHashes:p.code,info,openOrders:0,gas,gasPrice,cost:gas*gasPrice,
  witnessBalance:C.quantity(witnessBalance),witnessNonce:C.quantity(witnessNonce),witnessCode:code,
  nonce:C.quantity(confirmed),pendingNonce:C.quantity(pending),balance:C.quantity(balance),returnData:sim,signed:false}
}
const unchanged='treasury guardian recoveryAdmin reconciler roleEpoch account marketId vault hedgeMandate base usd paused minMargin MAX_AGE maxPosition maxResidual dailyLimit dailyUsed maxOrder expiry epoch position margin lastObservation reporter verifier'.split(' ').concat(Object.keys(inventory))
function verifyState(old,g,witness,p=pins){
 if(p===pins)checkProfile(g,afterRotation)
 const address=candidate(witness,p)
 for(const name of unchanged)check(old[name]!=null&&String(old[name])===String(g[name]),'CHANGED_LIMIT_OR_ROLE')
 check(g.witness===address&&g.operator===ZeroAddress&&g.guardian===p.guardian&&g.reconciler===p.reconciler,'ROTATION_ROLES')
 check(g.sequence===BigInt(old.sequence)+1n&&g.revision===BigInt(old.revision)+1n,'ROTATION_SEQUENCE')
 check(!g.positionFresh&&!g.marginFresh&&g.positionAt===0n&&g.marginAt===0n&&g.first.evidence===ZeroHash,'STALE_CREDIT')
 clean(g)
}
function checkReview(review,old,witness,p=pins){
 const expected=request(old,witness,p)
 const tx=review.transaction
 check(review.signed===false&&review.calldataHash===expected.calldataHash&&
  Array.isArray(review.decoded)&&review.decoded.length===2&&review.decoded.every((x,i)=>x===expected.decoded[i])&&
  tx&&Object.keys(tx).length===4&&Object.entries(expected.transaction).every(([k,v])=>tx[k]===v)&&
  String(review.pendingNonce)===String(review.nonce),'BAD_REVIEW')
}
async function verify(io,review,txHash,p=pins){
 const call=io.call,witness=candidate(review.witness,p)
 check(C.hash(txHash)&&review.method==='rotateObserver'&&review.chain===p.chain,'BAD_REVIEW')
 const old=await details(call,await C.readAt(call,review.before.block,p),p)
 clean(old)
 if(p===pins)checkProfile(old,beforeRotation)
 checkReview(review,old,witness,p)
 check(unchanged.concat(['operator','sequence','revision','witness']).every(k=>String(old[k])===String(review.before[k])),'BAD_REVIEW')
 const [t,r,f]=await Promise.all([call('eth_getTransactionByHash',[txHash]),call('eth_getTransactionReceipt',[txHash]),call('eth_getBlockByNumber',['finalized',false])])
 check(t&&r&&r.status==='0x1'&&t.hash===txHash&&r.transactionHash===txHash&&getAddress(t.from)===p.treasury&&getAddress(r.from)===p.treasury&&
  getAddress(t.to)===p.mandate&&getAddress(r.to)===p.mandate&&C.quantity(t.value)===0n&&C.quantity(t.nonce)===BigInt(review.nonce)&&
  t.input===request(old,witness,p).transaction.data&&keccak256(t.input)===review.calldataHash,'ROTATION_RECEIPT')
 const b=await call('eth_getBlockByNumber',[r.blockNumber,false])
 check(b?.hash===r.blockHash&&b.hash===t.blockHash&&r.blockNumber===t.blockNumber&&b.number===r.blockNumber&&b.transactions.includes(txHash)&&
  C.quantity(b.number)>C.quantity(old.block.number)&&C.quantity(f.number)>=C.quantity(b.number),'UNFINALIZED_OR_REORG')
 const event=name=>{
  const logs=r.logs.filter(l=>l.transactionHash===txHash&&l.blockHash===b.hash&&l.blockNumber===b.number&&!l.removed&&
   getAddress(l.address)===p.mandate&&l.topics[0]===C.h.getEvent(name).topicHash)
  check(logs.length===1,'MISSING_EVENT')
  return C.h.parseLog(logs[0]).args
 }
 const invalid=event('PositionInvalidated'),revoked=event('Mandate')
 check(invalid[0]===p.treasury&&invalid[1]===old.sequence&&revoked[0]===ZeroAddress&&revoked[1]===0n&&revoked[2]===0n,'BAD_EVENT')
 const post={...p,witness,operator:ZeroAddress}
 verifyState(old,await details(call,await C.readAt(call,b,post),post),witness,p)
 const g=await details(call,await C.snapshot(call,post),post)
 verifyState(old,g,witness,p)
 await Promise.all([C.canonical(call,b),C.canonical(call,f)])
 return {status:'FINALIZED',txHash,block:b.number,witness,events:['PositionInvalidated','Mandate'],after:g}
}
async function main(){
 const [action,arg,hash]=process.argv.slice(2),io=C.clients(AbortSignal.timeout(90000))
 let result
 if(action==='--simulate-testnet')result=await simulate(io,arg||nominated)
 else{
  check(['--verify-testnet','--operator-review'].includes(action),'REVIEW_REQUIRED')
  const review=JSON.parse(require('node:fs').readFileSync(arg,'utf8'))
  result=await verify(io,review,hash)
  if(action==='--operator-review')result=await simulate(io,result.witness,pins,true)
 }
 console.log(stringify(result))
}
if(require.main===module)main().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={beforeRotation,afterRotation,checkProfile,checkReview,candidate,details,request,simulate,verifyState,verify,cap,expiry,nominated}
