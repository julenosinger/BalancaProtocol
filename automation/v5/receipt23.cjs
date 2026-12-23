'use strict'
// Separate read-only handoff after authorization of a paused proof. No send API.
// The receipt must be independently finalized and matched to these exact bytes.
const {Interface,AbiCoder,keccak256,getAddress}=require('../../vault/node_modules/ethers')
const {check,hash,fresh,assertPair}=require('./finality.cjs')
const {messages}=require('./typed.cjs')
const {artifact}=require('./plan.cjs')
const iface=()=>new Interface(artifact('AtomicAMM').abi)
async function simulate(p,state,q,call,clock=Date.now){
 check(q.method==='recordPilot'&&q.signatures?.length===4&&q.expiresAt>clock()+1500&&
  state.status==='PAUSED_GENESIS'&&state.paused&&state.stop===false&&state.breaker===false&&
  q.order.trader===p.roles.treasury&&state.amm===p.amm&&state.proofs===p.proofs&&state.mandate===p.mandate&&
  state.chain===p.chain&&state.marketId===p.genesis.marketId,'WRONG_SCOPE')
 const b=state.block
 fresh(b,clock())
 const typed=messages(p,q.order,q.pair,q.prices,state)
 const digest=keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32','bytes32'],[typed.scope,typed.reporter.value.payload]))
 const tx={from:p.roles.treasury,to:p.amm,value:'0x0',
  data:iface().encodeFunctionData(q.isolateSurplus===true?'recordIsolatedPilot':'recordPilot',[q.order,q.pair,q.prices,q.signatures])}
 const [id,raw,gas]=await Promise.all([call('eth_chainId',[]),call('eth_call',[tx,b.number]),call('eth_estimateGas',[tx])])
 check(+id===p.chain&&raw===digest&&+gas>0&&Number.isSafeInteger(+gas),'SIMULATION_FAILED')
 const again=await call('eth_getBlockByNumber',[b.number,false])
 fresh(b,clock())
 check(again.hash===b.hash&&again.number===b.number&&q.expiresAt>clock()+1500,'EXPIRED_OR_REORG')
 return {tx,chain:p.chain,gas:+gas,scope:typed.scope,digest,prices:typed.reporter.value.payload,
  expiresAt:q.expiresAt,revision:state.revision,writes:0,maySign:false}
}
function confirmed(prepared,first,second,tx,r,s){
 assertPair(first,second)
 const expected=prepared.tx
 check(prepared.chain===first.chain&&first.tx===r.transactionHash&&r.transactionHash===tx.hash&&hash(tx.hash)&&
  tx.blockHash===r.blockHash&&r.blockHash===first.inclusion.hash&&tx.blockNumber===r.blockNumber&&r.blockNumber===first.inclusion.number&&
  r.status==='0x1'&&+tx.chainId===first.chain&&getAddress(tx.from)===expected.from&&getAddress(tx.to)===expected.to&&
  BigInt(tx.value)===0n&&tx.input===expected.data,'TRANSACTION_MISMATCH')
 const logs=r.logs.filter(x=>getAddress(x.address)===expected.to)
 check(logs.length===1&&!logs[0].removed&&logs[0].transactionHash===tx.hash&&logs[0].blockHash===r.blockHash,'PILOT_EVENT')
 const ev=iface().parseLog(logs[0])
 check(ev?.name==='PilotVerified'&&ev.args.digest===prepared.digest&&ev.args.scope===prepared.scope&&
  ev.args.prices===prepared.prices&&ev.args.revision===BigInt(prepared.revision),'PILOT_EVENT')
 check(s.block.hash===r.blockHash&&s.pilotDigest===prepared.digest&&s.paused&&BigInt(s.sequence)===1n&&
  BigInt(s.revision)===BigInt(prepared.revision)&&BigInt(s.referenceTime)===0n&&BigInt(s.nonce)===0n&&
  BigInt(s.economicExposure)===0n&&BigInt(s.usdc)===0n&&!s.marginFresh&&BigInt(s.operator)===0n,'PARTIAL_EFFECT')
 return {state:'FINALIZED_PAUSED_PROOF',tx:tx.hash,block:r.blockHash,gasUsed:+r.gasUsed,feeWei:String(BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice))}
}
module.exports={simulate,confirmed}
