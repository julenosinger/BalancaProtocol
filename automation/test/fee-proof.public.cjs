'use strict'
// Public read paths and eth_call only. Payloads from already finalized
// transactions are reconstructed in memory, never exported as a manifest.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const T=require('../v5/treasury23.cjs')
const {budget}=require('../v5/batch23.cjs')
const {mainnet:m}=require('../evidence/phase233a.json')
const history=require('../evidence/deployment-acknowledgments.json')
const release=require('../v5/testnet-history233.json')
const origin=(process.env.PROMMX_PREVIEW==='1'?'https://prommx-237-preview.julenosinger.workers.dev':'https://balanca-automation-preview.julenosinger.workers.dev')
const hash5='0x603eb0564d3504a37acc691a9e8b8dfb01121b271d973fb038273a5597749ec8'
function reader(url){
 return budget(async (batch,single)=>{
  const r=await fetch(url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
   signal:AbortSignal.timeout(18000),body:JSON.stringify(single?batch[0]:batch)})
  if(!r.ok)throw Object.assign(Error('RPC unavailable'),{status:r.status})
  return r.json()
 },undefined,{size:5,spacing:375})
}
async function prefix(read){
 const hashes=history.receipts.map(r=>r.hash)
 const tx=await read(hashes.map(h=>['eth_getTransactionByHash',[h]]))
 const art=require('../v5/compiler232.json')
 const a=new E.Interface(art.AtomicAMM.abi),h=new E.Interface(art.AtomicMandate.abi)
 const abi=E.AbiCoder.defaultAbiCoder()
 const ctor=(i,api,creation)=>{
  const data=tx[i].input
  assert(data.startsWith(creation))
  const args=abi.decode(api.deploy.inputs,'0x'+data.slice(creation.length))
  assert.equal(creation+api.encodeDeploy(args).slice(2),data)
  return args
 }
 const [base,usd,treasury,guardian,reporter,verifier]=ctor(0,a,art.AtomicAMM.creation)
 const [amm,account,reconciler]=ctor(1,h,art.AtomicMandate.creation)
 const [g,recoveryAdmin]=a.decodeFunctionData('setGuardians',tx[2].input)
 assert.equal(g,guardian);assert.equal(treasury,m.treasury);assert.equal(amm,m.runtime[0].address)
 const [minInventory,maxInventory,maxGrossExposure,maxSkew,dailyVolumeLimit]=m.step4.args
 const roles={treasury,guardian,reporter,verifier,recoveryAdmin,account,reconciler}
 const limits={minInventory,maxInventory,maxGrossExposure,maxSkew,dailyVolumeLimit,nonce:'0'}
 const logs=require('../activation21/expected.cjs').expected({roles,limits})
 // Only the static ABI and per-step gas schedule are shared with the contract specification.
 const gas=[10200000,5000000,200000,200000,200000,200000,200000,200000]
 const actions=gas.map(gas=>({gas}))
 const [first,proofs,mandate]=m.runtime
 for(let i=0;i<tx.length;i++){
  const dataHash=i===3?m.step4.dataHash:m.receipts[i].inputHash
  assert.equal(E.keccak256(tx[i].input),dataHash)
  Object.assign(actions[i],{chainId:99901,name:i===3?m.step4.name:m.receipts[i].name,nonce:String(i),from:treasury,
   to:i<2?null:amm,value:'0x0',dataHash,data:tx[i].input,logs:logs[i].map(([k,v])=>a.encodeEventLog(a.getEvent(k),v))})
 }
 const data=h.encodeFunctionData('setRisk',[100000000000000000n,50000000000000000n,10000000n,20000000000000000n])
 console.log('Read-only setRisk calldata digest',E.keccak256(data))
 assert.equal(E.keccak256(data),hash5)
 Object.assign(actions[4],{name:'setRisk',data,dataHash:hash5,nonce:'4',from:treasury,chainId:99901,to:mandate.address,value:'0x0'})
 const marketId=E.keccak256(abi.encode(['string','uint256','address','address','address'],['Balanca.Position.v1',99901,amm,base,usd]))
 const p={chain:m.chain,roles,network:'mainnet',planHash:m.plan,limits,actions,priceCapWei:m.priceCeilingWei,
  amm,proofs:proofs.address,mandate:mandate.address,tokens:[base,usd],genesis:{marketId},
  expectedRuntime:{amm:first.keccak256,mandate:mandate.keccak256,proofs:proofs.keccak256}}
 return {p,hashes}
}
async function run(main){
 const network=main?'mainnet':'testnet',rpc=main?m.checks[0]:require('../v5/manifest23.json').rpc
 const read=reader(rpc)
 const {p,hashes}=main?await prefix(read):{p:require('../v5/manifest23.json'),hashes:release.hashes}
 // This controlled projection exercises the wallet adapter. Both browser
 // paths here use the public node. Alchemy is consulted independently.
 const projected=async(q,stage)=>{
  const rows=await read(q,stage)
  return rows.map((v,i)=>{
   if(!v)return v
   const method=q[i][0]
   if(method==='eth_getTransactionByHash'){
    const j=hashes.indexOf(v.hash),s=main?history.receipts[j]:release.history[j].bill
    assert.equal(E.keccak256(v.input),p.actions[j].dataHash)
    assert.equal(String(BigInt(v.maxFeePerGas)),s.maxWei)
    assert.equal(String(BigInt(v.maxPriorityFeePerGas)),s.priorityWei)
    const t=E.Transaction.from({type:2,chainId:p.chain,nonce:+v.nonce,to:v.to,gasLimit:v.gas,maxFeePerGas:v.maxFeePerGas,
     maxPriorityFeePerGas:v.maxPriorityFeePerGas,data:v.input,value:v.value,accessList:v.accessList,signature:{v:+v.v,r:v.r,s:v.s}})
    assert.equal(t.hash,v.hash);assert.equal(t.from,p.roles.treasury)
   }
   if(method!=='eth_getTransactionReceipt')return v
   const j=hashes.indexOf(v.transactionHash)
   const s=main?history.receipts[j]:release.history[j].bill
   assert.equal(String(BigInt(v.effectiveGasPrice)),s.effectiveWei)
   assert.equal(String(BigInt(v.gasUsed)),s.used)
   return {...v,effectiveGasPrice:main&&j>=2?'500000000':'0x0'}
  })
 }
 const checkpoint=async()=>{
  const r=await fetch(origin+'/api/activation?network='+network,{redirect:'error',signal:AbortSignal.timeout(15000)})
  assert(r.ok)
  return (await r.json()).authenticatedCheckpoint
 }
 const c=await checkpoint()
 let proofs=0
 const options={debitRead:read,checkpoint:async()=>c,feeProof:async()=>{proofs++;return null},gas:{mode:'eip1559'}}
 const pair=[projected,read]
 const entries=await T.verifyHistory(p,hashes,pair,Date.now,options)
 assert.equal(proofs,hashes.length)
 const fees=T.reconcileFees(p,entries)
 for(const row of fees.rows){
  assert.equal(row.projection?.source,'Wallet RPC')
  console.log('Historical input with controlled projection',network,row.step,row.hash,row.effectiveWei,row.used,row.feeWei,row.deviations.join(','))
 }
 assert.equal(fees.feeWei,main?'6082732293530000':'1252993080000000')
 console.log('PASS debit checks',network,proofs,'Alchemy finalized',+c.finalized.number,'total wei',fees.feeWei)
 if(main){
  const [nonce,pending]=await read(['latest','pending'].map(k=>['eth_getTransactionCount',[m.treasury,k]]))
  if(+nonce!==4||pending!==nonce){
   console.log('No simulation against superseded or pending nonce',+nonce,+pending)
   return
  }
  const result=await T.review(p,hashes,pair,Date.now,options)
  assert.equal(result.tx.data,p.actions[4].data)
  assert.equal(proofs,4);assert.equal(+result.tx.nonce,4)
  console.log('Read-only simulation setRisk',+result.block?.number||+result.views[0].block.number,'estimated gas',result.estimate,
   'price',result.price,'remaining wei',result.gasPlan.availableWei,'wallet requests 0')
 }
}
module.exports={prefix,reader}
if(require.main===module)run(process.argv[2]==='mainnet').catch(e=>{
 console.error(e.name,e.message.slice(0,160),e.stack.split('\n').slice(1,5),e.rpc?.stage,e.rpc?.method)
 process.exitCode=1
})
