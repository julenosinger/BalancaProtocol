'use strict'
// Offline unsigned plans and read-only checks. No signer or broadcast transport.
const E=require('../vault/node_modules/ethers')
const pin=require('../vault/forge-build.json')
const {pins,nominated,check,reason}=require('./config.cjs')
const C=require('./chain.cjs')
const {context,head,contracts}=require('./fleet.cjs')
const {stringify}=require('./cycle.cjs')
const roles='treasury guardian recoveryAdmin reporter verifier account reconciler witness operator'.split(' ')
const limits='target maxSize minInventory maxInventory maxGrossExposure maxSkew dailyVolumeLimit maxPosition maxResidual minMargin dailyLimit'.split(' ')
function plan(key,input){
 const {c}=context(key)
 check(c.family==='Elysium'&&input.chain===c.chain,'WRONG_CHAIN')
 const r=Object.fromEntries(roles.map(k=>[k,E.getAddress(input[k])]))
 const deny=[E.ZeroAddress,c.usdc,c.wrapped]
 if(key==='mainnet')deny.push(...roles.map(k=>pins[k]),nominated,pins.amm,pins.mandate,pins.base,pins.usd)
 check(new Set(Object.values(r)).size===roles.length&&Object.values(r).every(x=>BigInt(x)>65535n&&
  !deny.some(d=>x.toLowerCase()===d.toLowerCase())),'ROLE_ISOLATION')
 const q=Object.fromEntries([...limits,'nonce'].map(k=>{
  check(typeof input[k]==='string'&&/^(0|[1-9]\d{0,77})$/.test(input[k]),'RAW_INTEGER_REQUIRED')
  return [k,BigInt(input[k])]
 }))
 check(q.nonce+8n<2n**64n&&q.minInventory<=q.target&&q.target<=q.maxInventory&&q.maxInventory<=q.maxGrossExposure&&
  q.maxSize>0n&&q.dailyVolumeLimit>=q.maxSize&&q.maxSkew>0n&&q.minMargin>0n&&q.maxPosition>0n&&q.dailyLimit>0n,'INVALID_LIMITS')
 const address=n=>E.getCreateAddress({from:r.treasury,nonce:q.nonce+n})
 const amm=address(0n),mandate=address(1n)
 check(![amm,mandate].some(a=>Object.values(r).includes(a)||deny.includes(a)),'ADDRESS_COLLISION')
 const actions=[]
 function step(name,to,data){actions.push({name,chainId:c.chain,nonce:q.nonce+BigInt(actions.length),from:r.treasury,to,value:'0x0',data,dataHash:E.keccak256(data)})}
 function creation(name,args){
  const a=pin.contracts[name+'.sol:'+name]
  step(name,null,E.concat([a.creation,new E.Interface(a.abi).encodeDeploy(args)]))
 }
 creation('BalancaAMM',[c.wrapped,c.usdc,r.treasury,r.guardian,r.reporter,r.verifier,q.target,q.maxSize])
 creation('HedgeMandate',[amm,r.account,r.reconciler])
 function configure(name,onVault,args){
  step(name,onVault?amm:mandate,(onVault?C.a:C.h).encodeFunctionData(name,args))
 }
 configure('setGuardians',true,[r.guardian,r.recoveryAdmin])
 configure('setLimits',true,[q.minInventory,q.maxInventory,q.maxGrossExposure,q.maxSkew,q.dailyVolumeLimit])
 configure('setRisk',false,[q.maxPosition,q.maxResidual,q.minMargin,q.dailyLimit])
 configure('bindMandate',true,[mandate])
 configure('rotateObserver',false,[r.reconciler,r.witness])
 configure('configure',false,[E.ZeroAddress,0n,0n])
 return {chain:c.chain,revision:pin.revision,roles:r,limits:q,amm,mandate,actions,maySign:false,writes:0}
}
async function prepare(key,input,call){
 const p=plan(key,input),{c}=context(key)
 const b=await head(call,c)
 const from=p.roles.treasury
 // Keep metadata, CREATE collision checks and balance at one height.
 const [codes,rawBalance]=await Promise.all([
  contracts(call,c,b),call('eth_getBalance',[from,b.number]),
  ...[from,p.amm,p.mandate].map(async addr=>check(await call('eth_getCode',[addr,b.number])==='0x','EXPECTED_EMPTY_CODE')),
  ...[p.amm,p.mandate].map(async addr=>check(C.quantity(await call('eth_getTransactionCount',[addr,b.number]))===0n,'ADDRESS_COLLISION'))
 ])
 const balance=C.quantity(rawBalance)
 const nonces=async()=>Promise.all(['latest','pending'].map(async tag=>
  check(C.quantity(await call('eth_getTransactionCount',[from,tag]))===p.limits.nonce,'NONCE_BUSY')))
 await nonces()
 const tx={from,data:p.actions[0].data,value:'0x0'}
 const gas=C.quantity(await call('eth_estimateGas',[tx]))
 const [rawPrice]=await Promise.all([call('eth_gasPrice'),nonces()])
 const price=C.quantity(rawPrice)
 check(gas>0n&&price>0n,'INVALID_GAS')
 await C.canonical(call,b)
 check(require('../vault/positions.cjs').fresh(Number(C.quantity(b.timestamp))*1000),'STALE_BLOCK')
 return {...p,block:b,codes,firstCreation:{gas,price,balance,estimatedWei:gas*price},totalCost:null}
}
// Derive a runtime profile only from the verified deployment and the anchored getters.
function hydrate(candidate){
 const {c,scope}=context('mainnet')
 check(candidate.chain===c.chain&&candidate.hyper===scope.hyper.chain&&candidate.base===c.wrapped&&
  candidate.usd===c.usdc&&candidate.operator===E.ZeroAddress&&candidate.age===300,'WRONG_TARGET')
 for(const k of ['base','usd','amm','mandate'])check(C.hash(candidate.code?.[k]),'BYTECODE_MISMATCH')
 const p=Object.freeze({...candidate,code:Object.freeze({...candidate.code}),minMargin:BigInt(candidate.minMargin),gasCeiling:BigInt(candidate.gasCeiling)})
 require('./networks.cjs').profile(p)
 const ids=[...roles.filter(k=>k!=='operator'),'amm','mandate','base','usd'].map(k=>E.getAddress(p[k]))
 check(new Set(ids).size===ids.length&&ids.every(a=>BigInt(a)>65535n)&&p.minMargin>0n&&p.gasCeiling>0n,'ROLE_ISOLATION')
 check(p.market===E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['string','uint256','address','address','address'],
  ['Balanca.Position.v1',p.chain,p.amm,p.base,p.usd])),'WRONG_MARKET')
 return p
}
async function verify(key,input,manifest,call){
 const p=plan(key,input),{c}=context(key)
 const f=await head(call,c,'finalized')
 const known=await require('../vault/manifest.cjs').verify(manifest,c,call,pin,{chain:c.chain,tag:f.number,hash:f.hash})
 check(known.BalancaAMM.address===p.amm&&known.HedgeMandate?.address===p.mandate,'DEPLOYMENT_MISMATCH')
 const v=known.BalancaAMM.read,h=known.HedgeMandate.read
 const checks=[[v,'paused',true],[v,'hedgeMandate',p.mandate],[h,'operator',E.ZeroAddress],[h,'riskConfigured',true],
  [h,'active',E.ZeroHash],[h,'pending',0n],[h,'epoch',(await v('roleEpoch'))[0]]]
 for(const role of roles.slice(0,-1))checks.push([roles.indexOf(role)<5?v:h,role,p.roles[role]])
 for(const name of limits)checks.push([limits.indexOf(name)<7?v:h,name,p.limits[name]])
 for(const [read,field,value] of checks)check((await read(field))[0]===value,'STATE_MISMATCH')
 const runtime={chain:c.chain,hyper:context(key).scope.hyper.chain,age:300,minMargin:p.limits.minMargin,
  gasCeiling:500000n,writesPerDay:0,market:(await h('marketId'))[0],amm:p.amm,mandate:p.mandate,base:c.wrapped,usd:c.usdc,
  ...p.roles,operator:E.ZeroAddress,code:{}}
 for(const k of ['base','usd','amm','mandate'])runtime.code[k]=E.keccak256(await call('eth_getCode',[runtime[k],f.number]))
 const profile=key==='mainnet'?hydrate(runtime):runtime
 await C.readAt(call,f,profile)
 await C.canonical(call,f)
 return {scope:'FINALIZED_PAUSED_CONFIGURATION',block:f,amm:p.amm,mandate:p.mandate,profile,maySign:false}
}
// One paced transport per CLI invocation. Never put a block response or
// a deployment estimate inside a JSON-RPC batch with another operation.
function deploymentReads(key,signal){
 const network=require('./networks.cjs').profiles[key]?.network
 check(network&&['mainnet','testnet'].includes(key),'INVALID_ENVIRONMENT')
 const T=require('./telemetry.cjs'),stats=T.create()
 const send=T.measured((url,body,s,ms)=>C.send(url,body,s,ms,key),stats,network)
 const pool=require('../multi/reads.js').create(C.paced(send,signal,Date.now,undefined,stats.elysium,network.rpcURL),
  {capacity:1,spacing:550,timeout:8500})
 const single=pool(network,signal,'interactive'),group=pool(network,signal,'verify')
 return C.bounded((method,args)=>(['eth_getBlockByNumber','eth_estimateGas'].includes(method)?single:group)(method,args),signal)
}
if(require.main===module)(async()=>{
 const [key,file,proof]=process.argv.slice(2)
 const load=f=>JSON.parse(require('node:fs').readFileSync(f,'utf8'))
 const call=deploymentReads(key,AbortSignal.timeout(120000))
 console.log(stringify(await (proof?verify(key,load(file),load(proof),call):prepare(key,load(file),call))))
})().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={plan,prepare,verify,hydrate,roles,limits,deploymentReads}
