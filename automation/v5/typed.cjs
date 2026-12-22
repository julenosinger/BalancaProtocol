'use strict'
// Stateless codec. No keys, arbitrary digest API, wallet or broadcast capability.
const E=require('../../vault/node_modules/ethers'),{check}=require('./finality.cjs')
const types={Evidence:['role','scope','payload','predecessor'].map(name=>({name,type:'bytes32'}))}
const hash=(t,x)=>E.keccak256(E.AbiCoder.defaultAbiCoder().encode(t,x))
const obs='tuple(address user,bytes32 market,uint256 next,int128 size,uint128 freeMargin,uint64 observedAt,bytes32 evidence)'
const prices='tuple(tuple(uint128 oracle,uint128 mark,uint128 depth,uint64 time,uint16 spread,uint16 volatility,uint16 slippage,int16 funding) feed,uint128 price,uint64 time,bytes32 book,bytes32 sourceBlock)'
const order='tuple(address trader,bool buy,uint128 size,uint128 maxIn,uint128 minOut,uint64 deadline,uint256 nonce,uint256 version,uint256 sequence,uint64 height,bytes32 anchor)'
function messages(p,o,pair,market,state){
 const {chain,roles:r}=p
 check(p.schema==='balanca.atomic/5'&&p.proofs===E.getCreateAddress({from:p.amm,nonce:1}),'WRONG_TARGET')
 const domain={name:'Balanca.Atomic',version:'5',chainId:chain,verifyingContract:p.proofs}
 let context=hash([order,'address','bytes32','uint256','uint256','address[9]','uint64','uint128','uint256'],
  [o,p.mandate,state.marketId,state.roleEpoch,state.epoch,[r.treasury,r.guardian,r.recoveryAdmin,r.reporter,r.verifier,
   r.witness,r.reconciler,r.account,state.operator],state.expiry,state.maxOrder,state.lastObservation])
 if(o.buy&&BigInt(o.size)===0n)context=hash(['bytes32','bytes32'],[E.id('Balanca.PausedPilot.v1'),context])
 function typed(name,scope,payload,predecessor=E.ZeroHash){
  const value={role:E.id(name),scope,payload,predecessor}
  return {domain,types,value,digest:E.TypedDataEncoder.hash(domain,types,value)}
 }
 const sample=(a,n,b)=>hash([obs,'uint64','bytes32','uint32','uint16'],[a,n,b,pair.sourceChain,pair.asset])
 const witness=typed('Witness.Info',context,sample(pair.info,pair.firstHeight,pair.firstBlock))
 const reconciler=typed('Reconciler.L1Read',context,sample(pair.read,pair.nextHeight,pair.nextBlock),witness.digest)
 const scope=hash(['bytes32','bytes32','bytes32'],[context,witness.digest,reconciler.digest])
 if(!market){check(BigInt(o.size)===0n,'MISSING_PRICES');return {scope,witness,reconciler}}
 const digest=hash([prices],[market])
 return {scope,witness,reconciler,reporter:typed('Reporter.Info',scope,digest),verifier:typed('Verifier.L1Read',scope,digest)}
}
module.exports={messages}
