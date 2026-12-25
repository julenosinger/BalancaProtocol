'use strict'
// Read only. Populate the historical checks from the seven public transactions.
// Neither builds a deployable plan nor needs the owner's local identity file.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {reader,prefix}=require('./fee-proof.public.cjs')
const T=require('../v5/treasury23.cjs')
const {mainnet:m}=require('../evidence/phase233a.json')
const art=require('../v5/compiler232.json')
const origin=(process.env.PROMMX_PREVIEW==='1'?'https://prommx-237-preview.julenosinger.workers.dev':'https://balanca-automation-preview.julenosinger.workers.dev')
const archive=require('../evidence/deployment-acknowledgments.json')
const recovery=require('../v5/recovery233a.cjs')
const recent=archive.additionalReceipts.map(r=>r.hash)
async function regression(){
 const read=reader(m.checks[0]),{p,hashes}=await prefix(read)
 hashes.push(...recent)
 const vault=new E.Interface(art.AtomicAMM.abi),mandate=new E.Interface(art.AtomicMandate.abi)
 const [tx]=await read([['eth_getTransactionByHash',[recent.at(-1)]]])
 const [reconciler,witness]=mandate.decodeFunctionData('rotateObserver',tx.input)
 assert.equal(reconciler,p.roles.reconciler)
 assert(!Object.values(p.roles).includes(witness))
 p.roles.witness=witness
 const risk=[100000000000000000n,50000000000000000n,10000000n,20000000000000000n]
 Object.assign(p.limits,{maxPosition:risk[0],maxResidual:risk[1],minMargin:risk[2],dailyLimit:risk[3]})
 const logs=require('../activation21/expected.cjs').expected(p)
 for(const [j,[name,args]] of [['setRisk',risk],['bindMandate',[p.mandate]],['rotateObserver',[reconciler,witness]],
  ['configure',[E.ZeroAddress,0n,0n]]].entries()){
  const i=4+j,api=i===5?vault:mandate,data=api.encodeFunctionData(name,args)
  if(i===4)assert.equal(data,p.actions[i].data)
  Object.assign(p.actions[i],{name,data,dataHash:E.keccak256(data),nonce:String(i),from:m.treasury,chainId:p.chain,
   to:i===5?p.amm:p.mandate,value:'0x0',logs:logs[i].map(([k,v])=>api.encodeEventLog(api.getEvent(k),v))})
 }
 assert.equal(p.actions[7].dataHash,'0xfe692b3d2c5480c9cbb6dde351e8a6a1966f4b31ef2788f3a67cc6e8f9014f24')
 assert.deepEqual(recovery.recover(p,{hashes:[]},false).hashes,hashes)
 // Replay only the three owner-reported receipt projections, keeping all
 // transaction and inclusion fields from live RPC. This is not the extension.
 const projected=async(q,stage)=>(await read(q,stage)).map((v,i)=>{
  if(q[i][0]==='eth_getTransactionByHash'){
   const t=E.Transaction.from({type:2,chainId:p.chain,nonce:+v.nonce,to:v.to,gasLimit:v.gas,maxFeePerGas:v.maxFeePerGas,
    maxPriorityFeePerGas:v.maxPriorityFeePerGas,data:v.input,value:v.value,accessList:v.accessList,signature:{v:+v.v,r:v.r,s:v.s}})
   assert.equal(t.hash,v.hash);assert.equal(t.from,p.roles.treasury)
  }
  if(q[i][0]!=='eth_getTransactionReceipt')return v
  const index=hashes.indexOf(v.transactionHash)
  const base=new Map([[2,500000000n],[3,500000000n],[6,500100000n]]).get(index)
  if(!base)return v
  assert.equal(BigInt(v.effectiveGasPrice),base+(index===6?1n:10000n))
  return {...v,effectiveGasPrice:E.toQuantity(base)}
 })
 const pair=[projected,read],published=process.argv.includes('--published')
 const fetchReceipt=async k=>{
  const url=published?origin+'/api/v5/fee-receipt?network=mainnet&hash='+k.hash:require('../../worker/explorer234.cjs').receiptURL('mainnet',k.hash)
  const r=await fetch(url,{signal:AbortSignal.timeout(16000),redirect:'error'})
  assert(r.ok,'Historical receipt missing '+r.status)
  const data=await r.json()
  return published?data:data.result
 }
 const debit=process.argv.includes('--debit')
 const checkpoint=async()=>{
  const r=await fetch(origin+'/api/activation?network=mainnet',{signal:AbortSignal.timeout(15000),redirect:'error'})
  assert(r.ok)
  return (await r.json()).authenticatedCheckpoint
 }
 const options={gas:{mode:'eip1559'},debitRead:read,checkpoint,feeProof:debit?async()=>null:fetchReceipt}
 const entries=await T.verifyHistory(p,hashes,pair,Date.now,options)
 const fees=T.reconcileFees(p,entries)
 for(const r of fees.rows)console.log(r.step,+entries[r.step-1].number,r.maxWei,r.priorityWei,r.effectiveWei,r.used,r.feeWei,r.projection?.origin||'RPC')
 assert.deepEqual(fees.rows.filter(r=>r.projection).map(r=>r.step),[3,4,7])
 for(const row of fees.rows){
  assert(recovery.acknowledged(p,row))
  assert(row.deviations.includes('SIGNED_PRICE_CAP'))
 }
 assert.equal(fees.rows[6].feeWei,'59115320818207')
 assert.equal(fees.feeWei,'6215101114348207')
 assert.equal(fees.ceilingWei,'9840000000000000')
 console.log('PASS verified seven inclusions, projections and fees in wei',fees.feeWei)
 // Optional read-only audit once the final transaction exists. A receipt
 // submitted to this test grants no recovery rights in the application.
 const last=process.argv.find(x=>x.startsWith('--final='))
 if(last){
  const txHash=last.slice('--final='.length)
  assert(/^0x[a-f0-9]{64}$/.test(txHash)&&!hashes.includes(txHash))
  const completed=await T.review(p,[...hashes,txHash],pair,Date.now,options)
  assert.equal(completed.complete,true)
  assert.equal(completed.included.length,8)
  assert.equal(completed.tx,undefined)
  const eighth=completed.fees.rows[7]
  assert.equal(eighth.hash,txHash)
  assert.equal(BigInt(completed.fees.feeWei),BigInt(fees.feeWei)+BigInt(eighth.used)*BigInt(eighth.effectiveWei))
  assert.equal(completed.fees.ceilingWei,fees.ceilingWei)
  console.log('PASS eight finalized receipts and paused state',+completed.block.number,txHash,
   eighth.effectiveWei,eighth.used,eighth.feeWei,eighth.deviations,completed.fees.feeWei,'no wallet, no submission')
  return
 }
 const [nonce,pending]=await read(['latest','pending'].map(t=>['eth_getTransactionCount',[m.treasury,t]]))
 if(+nonce!==7||pending!==nonce)return console.log('No review for superseded or pending nonce',+nonce,+pending)
 const v=await T.review(p,hashes,pair,Date.now,options)
 assert.equal(v.tx.to,p.mandate);assert.equal(v.tx.data,p.actions[7].data)
 assert.equal(v.tx.value,'0x0');assert.equal(+v.tx.nonce,7)
 assert.equal(BigInt(v.gasPlan.availableWei),3624898885651793n)
 assert(BigInt(v.tx.maxFeePerGas)<=600000000n&&BigInt(v.tx.gas)<=200000n)
 console.log('PASS read-only configure simulation',+v.views[0].block.number,v.estimate,v.price,v.gasPlan.availableWei,'no wallet, no submission')
}
regression().catch(e=>{
 console.error(e.name,e.message.slice(0,250),e.stack.split('\n').slice(1,5),e.rpc?.stage,e.rpc?.method)
 process.exitCode=1
})
