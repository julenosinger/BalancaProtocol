'use strict'
// Elysium Mainnet only. No wallet, signing, admission or transaction transport.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const p=require('./plan-99901.json')
const a=require('./creation-99901.json')
const {mainnet:v}=require('../v5/runtime234.cjs').plans()
const {AtomicAMM,AtomicMandate}=require('../v5/compiler232.json')
const urls=['https://rpc.elysium.kinetiq.xyz','https://elysium-rpc.publicnode.com']
const traderRuntime='0x4cdc654fe92ebc6a999965b93031c0e9bf813c44be2932e09c30025b823e17c8'
const print=(tag,r)=>console.log(tag,JSON.stringify(r,(_,x)=>typeof x==='bigint'?String(x):x))
const cap=BigInt(p.gasLimit)*BigInt(p.maxFeePerGas)
async function inspect(rpc,height){
 const blockTag=height,opts={blockTag}
 const b=await rpc.getBlock(height)
 assert(b&&b.hash&&Math.abs(b.timestamp*1000-Date.now())<30000,'stale head')
 const hashCode=async addr=>E.keccak256(await rpc.getCode(addr,height))
 for(const k of ['amm','proofs','mandate']){
  assert.equal(p.expected[k],v.expectedRuntime[k],k)
  assert.equal(await hashCode(v[k]),p.expected[k],k)
 }
 const pool=new E.Contract(v.amm,AtomicAMM.abi,rpc)
 const mandate=new E.Contract(v.mandate,AtomicMandate.abi,rpc)
 const [base,usd,proofs,hedge,treasury]=await Promise.all(['base','usd','proofs','hedgeMandate','treasury'].map(k=>pool[k](opts)))
 assert.deepEqual([base,usd,proofs,hedge,treasury],[...v.tokens,v.proofs,v.mandate,p.from])
 const reserves=[]
 for(const token of v.tokens){
  const [actual,tracked]=await pool.reconcile(token,opts)
  assert(actual>=tracked,'unbacked ledger')
  reserves.push((await pool.ledger(token,opts))[0])
 }
 const market={reserves,paused:await pool.paused(opts),revision:await pool.revision(opts),
  checkpointMargin:await mandate.margin(opts),minimum:await mandate.minMargin(opts),operator:await mandate.operator(opts)}
 const code=await rpc.getCode(p.address,height)
 const state={height,hash:b.hash,market,installed:code!=='0x'}
 if(state.installed){
  assert.equal(E.keccak256(code),p.runtime)
  assert.equal(await hashCode(p.implementation),traderRuntime)
  const router=new E.Contract(p.address,a.abi,rpc),impl=new E.Contract(p.implementation,a.adapterAbi,rpc)
  assert.equal(await router.pool(opts),p.pool)
  assert.equal(await router.implementation(opts),p.implementation)
  assert.equal(await impl.pool(opts),p.pool)
  assert.equal(await impl.factory(opts),p.address)
 }else{
  for(const addr of [p.address,p.implementation]){
   assert.equal(await rpc.getCode(addr,height),'0x')
   assert.equal(await rpc.getTransactionCount(addr,height),0)
  }
  assert.equal(await rpc.getCode(p.from,height),'0x')
  const nonce=await rpc.getTransactionCount(p.from,height)
  const balance=await rpc.getBalance(p.from,height)
  assert.equal(nonce,p.nonce,'sender nonce')
  assert(balance>=cap,'sender gas balance')
  const tx={from:p.from,data:a.creation,value:0n,nonce,gasLimit:BigInt(p.gasLimit),
   maxFeePerGas:BigInt(p.maxFeePerGas),maxPriorityFeePerGas:BigInt(p.maxPriorityFeePerGas),type:2}
  const estimate=await rpc.estimateGas(tx)
  assert(estimate<=tx.gasLimit,'creation gas limit')
  const runtime=E.keccak256(await rpc.call({...tx,blockTag}))
  const implementation=E.keccak256(await rpc.call({from:p.address,data:E.concat([a.adapterCreation,a.constructorArgs]),value:0n,blockTag}))
  assert.equal(runtime,p.runtime)
  assert.equal(implementation,traderRuntime)
  const pending=await rpc.getTransactionCount(p.from,'pending')
  assert.equal(pending,nonce,'pending nonce')
  assert.equal(await rpc.getTransactionCount(p.from,'latest'),nonce)
  Object.assign(state,{nonce,pending,balance,runtime,implementation})
  print('READ239',{url:rpc._getConnection().url,height,estimate,baseFee:b.baseFeePerGas,cap})
 }
 assert.equal((await rpc.getBlock(height)).hash,b.hash,'reorg')
 return state
}
async function main(){
 assert.equal(p.implementationHash,traderRuntime)
 assert.deepEqual(a,require('../settlement239/deployment.cjs').release(v),'artifact is not the compiled release')
 assert.equal(p.chain,99901)
 assert.equal(a.chain,99901)
 assert.equal(v.chain,99901)
 assert.equal(a.planHash,v.planHash)
 assert.equal(p.pool,v.amm)
 assert.equal(a.market,p.pool)
 assert.equal(p.from,v.roles.treasury)
 assert.equal(E.getCreateAddress({from:p.from,nonce:p.nonce}),p.address)
 assert.equal(E.getCreateAddress({from:p.address,nonce:1}),p.implementation)
 assert.equal(a.constructorArgs,new E.Interface(a.abi).encodeDeploy([p.pool]))
 assert(a.creation.endsWith(a.constructorArgs.slice(2)))
 assert.equal(E.keccak256(a.creation.slice(0,-64)),a.initHash)
 assert.equal(E.keccak256(a.creation),p.creationHash)
 assert.equal(a.creationHash,p.creationHash)
 assert.equal(String(cap),p.cap)
 assert.equal(p.maxPriorityFeePerGas,'0')
 assert.equal(new Set(urls.map(x=>new URL(x).hostname)).size,2)
 const clients=urls.map(url=>new E.JsonRpcProvider(url,p.chain,{batchMaxCount:1,cacheTimeout:-1}))
 try{
  const heads=await Promise.all(clients.map(async rpc=>{
   assert.equal(Number(await rpc.send('eth_chainId',[])),99901)
   return rpc.getBlockNumber()
  }))
  const [one,two]=await Promise.all(clients.map(rpc=>inspect(rpc,Math.min(...heads))))
  assert.deepEqual(one,two,'providers disagree')
  print('AGREED239',{...one,chain:p.chain,from:p.from,address:p.address,trader:p.implementation,
   creationHash:p.creationHash,value:'0',capHype:E.formatEther(cap)})
 }finally{clients.forEach(rpc=>rpc.destroy())}
}
main().catch(e=>{console.error('CHECK_FAILED',e.shortMessage||e.message.slice(0,180),e.stack?.split('\n').slice(1,3));process.exitCode=1})
