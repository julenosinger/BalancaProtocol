'use strict'
// Same CREATE and genesis events as plan.cjs, without Node fs, keys or arbitrary calldata.
const E=require('./hash23.mjs'),M=require('../activation21/identities.cjs')
const {expected}=require('../activation21/expected.cjs')
const {config}=require('../../balances/common.js'),{check}=require('./finality.cjs')
const digest='0xc1441209017db21da2387d92f8418ff383fcc05f7d77937d89d24a8a0596e110'
function compiler(raw){
 check(E.id(raw)===digest,'COMPILER_CHANGED')
 return JSON.parse(raw)
}
const hash=(t,v)=>E.keccak256(E.AbiCoder.defaultAbiCoder().encode(t,v))
function runtime(a,values){
 const bytes=E.getBytes(a.runtime)
 for(const [k,offsets] of Object.entries(a.refs)){
  check(Object.hasOwn(values,k),'UNKNOWN_IMMUTABLE')
  for(const i of offsets)bytes.set(E.getBytes(E.toBeHex(BigInt(values[k]),32)),i)
 }
 return E.keccak256(bytes)
}
function generate(key,input,art,priceCapWei){
 check(Object.hasOwn(config,key)&&input.chain===config[key].chain,'WRONG_CHAIN')
 check(Object.keys(input).every(k=>[...M.roles,...M.limits,'nonce','chain'].includes(k)),'ONLY_PUBLIC_FIELDS')
 const c=config[key],r=M.identities(key,input),q=M.amounts(input),{amm,mandate}=M.predicted(r.treasury,q.nonce)
 const proofs=E.getCreateAddress({from:amm,nonce:1})
 const denied=[...Object.values(r),c.eWrap,c.eUsdc]
 check(new Set([amm,mandate,proofs]).size===3&&[amm,mandate,proofs].every(a=>!denied.includes(M.address(key,a))),'ADDRESS_COLLISION')
 const chain=c.chain,gas=[10200000,5000000,200000,200000,200000,200000,200000,200000]
 check(typeof priceCapWei==='string'&&/^[1-9][0-9]{0,18}$/.test(priceCapWei),'PRICE_CAP_REQUIRED')
 const a=new E.Interface(art.AtomicAMM.abi),h=new E.Interface(art.AtomicMandate.abi)
 const events=expected({roles:r,limits:q,mandate}),actions=[]
 const step=(name,to,args)=>{
  const i=actions.length,abi=to===amm||!i?a:h
  const data=to?abi.encodeFunctionData(name,args):E.concat([art[name].creation,abi.encodeDeploy(args)])
  const logs=events[i].map(([n,v])=>abi.encodeEventLog(abi.getEvent(n),v))
  actions.push({name,chainId:chain,nonce:q.nonce+BigInt(i),from:r.treasury,to,value:'0x0',data,dataHash:E.keccak256(data),gas:gas[i],args,logs})
 }
 step('AtomicAMM',null,[c.eWrap,c.eUsdc,r.treasury,r.guardian,r.reporter,r.verifier,q.target,q.maxSize])
 step('AtomicMandate',null,[amm,r.account,r.reconciler])
 step('setGuardians',amm,[r.guardian,r.recoveryAdmin])
 step('setLimits',amm,[q.minInventory,q.maxInventory,q.maxGrossExposure,q.maxSkew,q.dailyVolumeLimit])
 step('setRisk',mandate,[q.maxPosition,q.maxResidual,q.minMargin,q.dailyLimit])
 step('bindMandate',amm,[mandate])
 step('rotateObserver',mandate,[r.reconciler,r.witness])
 step('configure',mandate,[E.ZeroAddress,0n,0n])
 const schema='balanca.atomic/5',planHash=hash(['string','uint256','address[9]','uint256','address[3]','bytes32[]'],
  [schema,chain,M.roles.map(k=>r[k]),q.nonce,[amm,mandate,proofs],actions.map(x=>x.dataHash)])
 const marketId=hash(['string','uint256','address','address','address'],['Balanca.Position.v1',chain,amm,c.eWrap,c.eUsdc])
 const domain={name:'Balanca.Atomic',version:'5',chainId:chain,verifyingContract:proofs}
 const short=x=>BigInt(E.zeroPadBytes(E.toUtf8Bytes(x),32))+BigInt(x.length)
 const expectedRuntime={
  amm:runtime(art.AtomicAMM,{base:c.eWrap,usd:c.eUsdc,unit:10n**18n,target:q.target,maxSize:q.maxSize,proofs}),
  mandate:runtime(art.AtomicMandate,{vault:amm,account:r.account,marketId}),
  proofs:runtime(art.AtomicProofs,{vault:amm,_cachedChainId:chain,_cachedThis:proofs,_cachedDomainSeparator:E.TypedDataEncoder.hashDomain(domain),
   _hashedName:E.id(domain.name),_hashedVersion:E.id(domain.version),_name:short(domain.name),_version:short(domain.version)})}
 return JSON.parse(JSON.stringify({chain,revision:5,roles:r,limits:q,amm,mandate,actions,maySign:false,writes:0,schema,proofs,
  network:key,capital:'0',paused:true,operator:E.ZeroAddress,flag:'EXPERIMENTAL_UNDEPLOYED',planHash,priceCapWei,
  expectedRuntime,genesis:{marketId,revision:'5',sequence:'1',roleEpoch:'1'},tokens:[c.eWrap,c.eUsdc],rpc:c.elysium,
  source:{chain:c.hyperChain,asset:key==='testnet'?135:159}},(_,v)=>typeof v==='bigint'?String(v):v))
}
module.exports={compiler,generate,digest}
