'use strict'
// Local one-step companion to launch19. Only consumes public addresses and receipts.
// No provider sends, no signing, no auto-advance on a lost wallet response.
const E=require('../../vault/node_modules/ethers')
const R=require('../readiness.cjs'),B=require('./budget.cjs'),launch=require('./launch19.cjs')
const C=require('../chain.cjs'),{check,reason}=require('../config.cjs')
const {stringify}=require('../cycle.cjs')
const {context}=require('../fleet.cjs')
const pin=require('../../vault/forge-build.json')
async function step(key,input,lab,{approvedPlan,hashes,uncertain=false},call){
 const plan=R.plan(key,input),{c}=context(key)
 check(!uncertain&&Array.isArray(hashes)&&hashes.length<=8&&hashes.every(C.hash)&&
  new Set(hashes).size===hashes.length&&approvedPlan===B.fingerprint(plan),'REVIEW_OR_RECOVERY_REQUIRED')
 const read=(m,p=[])=>{
  check(/^eth_(chainId|call|getCode|getStorageAt|getBalance|getBlockByNumber|getTransactionByHash|getTransactionReceipt|getTransactionCount|gasPrice|estimateGas)$/.test(m),'READ_ONLY')
  return call(m,p)
 }
 const price=C.quantity(await read('eth_gasPrice'))
 check(price>0n,'INVALID_GAS')
 B.compare(key,input,lab,String(price))
 const {assets}=await launch.run(key,'inspect',null,null,read)
 const manifest={schema:'contractforge.deployment/v1',contracts:[]}
 const records=[]
 for(const [i,hash] of hashes.entries()){
  const a=plan.actions[i]
  const [t,r]=await Promise.all([read('eth_getTransactionByHash',[hash]),read('eth_getTransactionReceipt',[hash])])
  check(t&&r&&t.hash===hash&&r.transactionHash===hash&&r.status==='0x1'&&r.blockHash===t.blockHash&&
   r.blockNumber===t.blockNumber&&C.hash(t.blockHash)&&Number(t.chainId)===c.chain&&BigInt(t.nonce)===a.nonce&&
   E.getAddress(t.from)===a.from&&(t.to?E.getAddress(t.to):null)===a.to&&t.input===a.data&&BigInt(t.value)===0n,'INCORRECT_RECEIPT')
  const b=await read('eth_getBlockByNumber',[r.blockNumber,false])
  check(b?.number===r.blockNumber&&b.hash===r.blockHash&&BigInt(r.blockNumber)<=BigInt(assets.block.number),'NOT_FINAL')
  records.push({hash,name:a.name,block:r.blockNumber,hashOfBlock:b.hash,gas:BigInt(r.gasUsed),
   events:require('../activation21/events.cjs').verifyEvents(plan,i,r)})
  if(a.to)continue
  const deployed=E.getAddress(r.contractAddress)
  const expected=lab.labManifest?.contracts[i]
  check(deployed===(i?plan.mandate:plan.amm)&&expected?.address===deployed&&expected.initCodeHash===a.dataHash,'DEPLOYMENT_MISMATCH')
  const code=await read('eth_getCode',[deployed,assets.block.number])
  check(expected.runtimeBytecodeHash===E.keccak256(code),'BYTECODE_MISMATCH')
  manifest.contracts.push({...expected,transactionHash:hash,deploymentBlock:Number(b.number),blockHash:b.hash})
 }
 if(manifest.contracts.length)await require('../../vault/manifest.cjs').validate(manifest,c,pin)
 await C.canonical(read,assets.block)
 const result={chain:c.chain,approvedPlan,records,amm:plan.amm,mandate:plan.mandate,roles:plan.roles,limits:plan.limits,writes:0,maySign:false}
 if(hashes.length===8){
  const {result:verified,vars}=await launch.run(key,'verify',input,manifest,read)
  return {...result,manifest,verified,vars}
 }
 const a=plan.actions[hashes.length],from=a.from
 const tx={from,chainId:E.toQuantity(c.chain),value:'0x0',nonce:E.toQuantity(a.nonce),data:a.data,...(a.to?{to:a.to}:{})}
 const [confirmed,pending,gas,balance]=await Promise.all([read('eth_getTransactionCount',[from,'latest']),
  read('eth_getTransactionCount',[from,'pending']),read('eth_estimateGas',[tx]),read('eth_getBalance',[from,'latest'])])
 check(BigInt(confirmed)===a.nonce&&BigInt(pending)===a.nonce,'NONCE_BUSY')
 if(!a.to){
  const addr=hashes.length?plan.mandate:plan.amm
  check(await read('eth_getCode',[addr,'latest'])==='0x'&&BigInt(await read('eth_getTransactionCount',[addr,'latest']))===0n,'ADDRESS_COLLISION')
 }
 check(C.quantity(gas)>0n&&C.quantity(balance)>=C.quantity(gas)*price,'INSUFFICIENT_GAS')
 const sim=await read('eth_call',[tx,'latest'])
 check(a.to?sim==='0x':C.hash(E.keccak256(sim))&&E.keccak256(sim)===lab.labManifest.contracts[hashes.length].runtimeBytecodeHash,'SIMULATION_MISMATCH')
 return {...result,index:hashes.length+1,action:a.name,gas:BigInt(gas),price,estimatedWei:BigInt(gas)*price,
  dataHash:a.dataHash,unsigned:tx,requiresSeparateOwnerConfirmation:true}
}
if(require.main===module)(async()=>{
 const [key,...paths]=process.argv.slice(2)
 check(paths.length===3,'REVIEW_REQUIRED')
 const [input,lab,approval]=paths.map(path=>JSON.parse(require('node:fs').readFileSync(path,'utf8')))
 console.log(stringify(await step(key,input,lab,approval,R.deploymentReads(key,AbortSignal.timeout(180000)))))
})().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={step}
