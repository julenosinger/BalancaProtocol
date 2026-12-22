'use strict'
// Standalone, unsigned plan. Never load a V5 manifest into a V4 verifier.
const E=require('../../vault/node_modules/ethers'),fs=require('node:fs')
const R=require('../readiness.cjs'),{config}=require('../../balances/common')
const {check,fresh,quantity}=require('./finality.cjs')
const {address}=require('../activation21/identities.cjs')
const {derive}=require('./derive.cjs')
const {verifyEvents}=require('../activation21/events.cjs')
function provenance(name,m){
 const s=m.settings
 check(m.compiler.version==='0.8.30+commit.73712a01'&&s.evmVersion==='paris'&&s.viaIR&&s.optimizer.enabled&&
  s.optimizer.runs===200&&s.metadata.bytecodeHash==='none'&&s.compilationTarget['src/'+name+'.sol']===name,'WRONG_BUILD')
 check(m.sources['src/'+name+'.sol'],'MISSING_SOURCE')
 for(const [file,entry] of Object.entries(m.sources)){
  check(/^(?:src\/(?:generated\/)?|\.\.\/\.\.\/vault\/(?:node_modules\/@openzeppelin\/contracts\/)?)\w[\w/]*\.sol$/.test(file),'WRONG_SOURCE')
  check(E.keccak256(fs.readFileSync(__dirname+'/'+file))===entry.keccak256,'OUTDATED_ARTIFACT')
 }
}
function artifact(name){
 const x=require('./out/'+name+'.sol/'+name+'.json')
 check(x.deployedBytecode.object.length<=2+24576*2&&x.bytecode.object.length<=2+49152*2,'CODE_SIZE')
 return x
}
function plan(key,input){
 const parent=R.plan(key,input),c=config[key],r=parent.roles,q=parent.limits
 const proofs=E.getCreateAddress({from:parent.amm,nonce:1})
 check(![parent.amm,parent.mandate,...Object.values(r)].includes(address(key,proofs)),'ADDRESS_COLLISION')
 for(const [name,text] of Object.entries(derive()))check(
  fs.readFileSync(__dirname+'/src/generated/'+name+'.sol','utf8')===text,'SOURCE_DRIFT')
 for(const name of ['AtomicAMM','AtomicMandate','AtomicProofs'])provenance(name,artifact(name).metadata)
 const actions=parent.actions.map((step,i)=>{
  const name=['AtomicAMM','AtomicMandate'][i]||step.name
  const contract=i===0||step.to===parent.amm?'AtomicAMM':'AtomicMandate'
  const a=artifact(contract),iface=new E.Interface(a.abi)
  const args=i===0?[c.eWrap,c.eUsdc,r.treasury,r.guardian,r.reporter,r.verifier,q.target,q.maxSize]:
   i===1?[parent.amm,r.account,r.reconciler]:iface.decodeFunctionData(name,step.data)
  const data=i<2?E.concat([a.bytecode.object,iface.encodeDeploy(args)]):iface.encodeFunctionData(name,args)
  check(i<2||data===step.data,'CONFIG_MISMATCH')
  return {...step,name,data,dataHash:E.keccak256(data)}
 })
 return {...parent,revision:5,schema:'balanca.atomic/5',proofs,actions,network:key,capital:'0',paused:true,
  operator:E.ZeroAddress,flag:'REVIEW_ONLY',planHash:E.keccak256(E.AbiCoder.defaultAbiCoder().encode(
   ['string','uint256','address[9]','uint256','address[3]','bytes32[]'],
   ['balanca.atomic/5',parent.chain,R.roles.map(k=>r[k]),q.nonce,[parent.amm,parent.mandate,proofs],actions.map(s=>s.dataHash)]))}
}
// Check the next action only. Input is an ordered list of previously broadcast hashes.
// Inject two distinct, trusted read transports. A nonce jump, partial receipt or
// wrong CREATE destination blocks advancement. A completed plan returns no further action.
async function next(key,input,previous,read,now=Date.now,peer){
 const p=plan(key,input),step=p.actions[previous.length],from=p.roles.treasury
 check(Array.isArray(previous)&&previous.every(require('./finality.cjs').hash)&&new Set(previous).size===previous.length,'INVALID_HISTORY')
 check(previous.length<=p.actions.length&&quantity(await read('eth_chainId',[]))===p.chain,'WRONG_STEP')
 const {start,readView,advance,assertPair}=require("./finality.cjs")
 for(let i=0;i<previous.length;i++){
  const hash=previous[i],a=p.actions[i]
  check(typeof peer==='function'&&peer!==read,'SECOND_PROVIDER_REQUIRED')
  const [first,second]=await Promise.all([read,peer].map(async (rpc,index)=>{
   const journal=start(p.chain,hash,null,index?'peer':'primary')
   const view=await readView(journal,qs=>Promise.all(qs.map(([method,params])=>rpc(method,params))))
   const result=advance(journal,view,now())
   if(result.settled){
    const receipt=view.receipt
    if(i<2)check(E.getAddress(receipt.contractAddress)===(i?p.mandate:p.amm),'CREATE_MISMATCH')
    // The eight initial actions keep the exact V4 event sequence, topics and arguments.
    verifyEvents(p,i,receipt)
   }
   return result
  }))
  assertPair(first,second)
  const tx=await read('eth_getTransactionByHash',[hash])
  check(tx.hash===hash&&tx.blockHash===first.inclusion.hash&&tx.blockNumber===first.inclusion.number&&
   quantity(tx.chainId)===p.chain&&E.getAddress(tx.from)===from&&BigInt(tx.nonce)===a.nonce&&
   E.keccak256(tx.input)===a.dataHash&&BigInt(tx.value)===0n&&(!a.to?tx.to===null:tx.to&&E.getAddress(tx.to)===a.to),'STEP_MISMATCH')
 }
 const head=await read("eth_getBlockByNumber",["latest",false])
 fresh(head,now())
 check(await read('eth_getCode',[from,head.number])==='0x','TREASURY_MUST_BE_EOA')
 await Promise.all([p.amm,p.mandate,p.proofs].map(async (addr,i)=>{
  const code=await read('eth_getCode',[addr,head.number])
  const exists=previous.length>(i===1?1:0)
  if(!exists)check(code==='0x'&&quantity(await read('eth_getTransactionCount',[addr,head.number]))===0,'DUPLICATE_CREATE')
  else runtime(artifact(['AtomicAMM','AtomicMandate','AtomicProofs'][i]),code)
 }))
 const get=async (addr,name,args=[])=>{
  const iface=new E.Interface(artifact(addr===p.amm?'AtomicAMM':addr===p.mandate?'AtomicMandate':'AtomicProofs').abi)
  const raw=await read('eth_call',[{to:addr,data:iface.encodeFunctionData(name,args)},head.number])
  const values=iface.decodeFunctionResult(name,raw)
  check(iface.encodeFunctionResult(name,values)===raw.toLowerCase(),'BAD_GETTER')
  return values[0]
 }
 if(previous.length){
  const c=config[key],v=p.amm
  const checks=[[v,'paused',true],[v,'proofs',p.proofs],[p.proofs,'vault',v],
   [v,'base',c.eWrap],[v,'usd',c.eUsdc],[v,'unit',10n**18n],[v,'economicExposure',0n],
   [v,'available',0n,[c.eUsdc]],[v,'available',0n,[c.eWrap]],
   [v,'roleEpoch',previous.length>=3?1n:0n],[v,'proposedTreasury',E.ZeroAddress],
   [v,'target',p.limits.target],[v,'maxSize',p.limits.maxSize],
   ...R.roles.slice(0,5).filter(r=>r!=='recoveryAdmin'||previous.length>=3).map(k=>[v,k,p.roles[k]])]
  if(previous.length>=2)checks.push([p.mandate,'vault',v],[p.mandate,'account',p.roles.account],
   [p.mandate,'reconciler',p.roles.reconciler],[p.mandate,'operator',E.ZeroAddress],
   [p.mandate,'witness',previous.length>=7?p.roles.witness:p.roles.guardian],
   [p.mandate,'marketId',E.keccak256(E.AbiCoder.defaultAbiCoder().encode(
    ['string','uint256','address','address','address'],['Balanca.Position.v1',p.chain,v,c.eWrap,c.eUsdc]))],
   [p.mandate,'sequence',previous.length>=7?1n:0n],[p.mandate,'MAX_AGE',300n])
  if(previous.length>=4)checks.push(...R.limits.slice(2,7).map(k=>[v,k,p.limits[k]]))
  if(previous.length>=5)checks.push(...R.limits.slice(7).map(k=>[p.mandate,k,p.limits[k]]))
  if(previous.length>=6)checks.push([v,'hedgeMandate',p.mandate])
  if(!step)checks.push([p.mandate,'epoch',await get(v,'roleEpoch')],[p.mandate,'active',E.ZeroHash],
   [p.mandate,'pending',0n],[p.mandate,'riskConfigured',true],[p.mandate,'marginFresh',false])
  // Callers may group pinned getters using the existing read scheduler.
  await Promise.all(checks.map(async ([addr,name,value,args])=>
   check(await get(addr,name,args)===value,'STATE_MISMATCH_'+name)))
 }
 const canonical=async()=>{
  check((await read('eth_getBlockByNumber',[head.number,false])).hash===head.hash,'REORG')
  fresh(head,now())
 }
 if(!step){
  await canonical()
  return {schema:p.schema,planHash:p.planHash,amm:p.amm,proofs:p.proofs,mandate:p.mandate,
   receipts:previous,checkedAt:head.number,paused:true,operator:E.ZeroAddress,maySign:false,writes:0}
 }
 const tx={from,value:step.value,data:step.data,...(step.to?{to:step.to}:{})}
 const output=await read('eth_call',[tx,head.number])
 if(step.to)check(output==='0x','SIMULATION_MISMATCH')
 else runtime(artifact(step.name),output)
 const gas=BigInt(await read('eth_estimateGas',[tx])),price=BigInt(await read('eth_gasPrice',[]))
 check(gas>0n&&price>0n&&BigInt(await read('eth_getBalance',[from,head.number]))>=gas*price,'GAS')
 for(const t of ['latest','pending'])check(BigInt(await read('eth_getTransactionCount',[from,t]))===step.nonce,'NONCE_BUSY')
 await canonical()
 return {schema:p.schema,planHash:p.planHash,step,gas,priceWei:price,estimatedWei:gas*price,maySign:false,writes:0}
}
// Compare every runtime byte except compiler-specified immutable slots. Their getters
// and every constructor argument have to be checked separately.
function runtime(art,actual){
 const d=art.deployedBytecode
 check(actual.length===d.object.length,'BYTECODE_MISMATCH')
 const a=E.getBytes(actual),b=E.getBytes(d.object)
 for(const refs of Object.values(d.immutableReferences)){
  let first
  for(const {start,length} of refs){
   const value=E.hexlify(a.slice(start,start+length))
   check(!first||first===value,'IMMUTABLE_MISMATCH')
   first=value;a.fill(0,start,start+length);b.fill(0,start,start+length)
  }
 }
 check(E.hexlify(a)===E.hexlify(b),'BYTECODE_MISMATCH')
 return E.keccak256(actual)
}
if(require.main===module){
 const p=plan(process.argv[2],JSON.parse(fs.readFileSync(process.argv[3],'utf8')))
 console.log(JSON.stringify(p,(_,x)=>typeof x==='bigint'?String(x):x,2))
}
module.exports={plan,next,artifact,runtime,provenance}
