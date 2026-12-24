'use strict'
// Read-only public evidence. Faults below affect isolated copies, never chain data.
const {verify}=require('./guardian233b.public.cjs')
const assert=require('node:assert/strict')
const {mainnet:p}=require('../evidence/phase233a.json')
const F=require('../v5/fees233a.cjs')
const H=require('../v5/history233b.cjs')
const T=require('../v5/treasury23.cjs')
async function run(){
 const {tx,receipt,explorer,block}=await verify()
 const E=require('../../vault/node_modules/ethers')
 const abi=new E.Interface(require('../v5/compiler232.json').AtomicAMM.abi)
 const [guardian,recoveryAdmin]=abi.decodeFunctionData('setGuardians',tx.input)
 const logs=require('../activation21/expected.cjs').expected({roles:{guardian,recoveryAdmin},limits:{}})[2]
  .map(([event,values])=>abi.encodeEventLog(abi.getEvent(event),values))
 const a={name:'setGuardians',from:p.treasury,to:p.runtime[0].address,nonce:2,gas:200000,
  value:'0x0',data:tx.input,dataHash:p.receipts[2].inputHash,logs}
 const plan={amm:p.runtime[0].address,mandate:p.runtime[2].address,proofs:p.runtime[1].address,chain:p.chain,roles:{treasury:p.treasury},limits:{nonce:'0'},priceCapWei:p.priceCeilingWei,planHash:p.plan,actions:[null,null,a]}
 const bill=T.assessReceipt(plan,2,tx.hash,receipt,tx)
 assert.equal(bill.feeWei,p.receipts[2].feeWei)
 const view={...F.evidence(2,receipt,tx),base:BigInt(block.baseFeePerGas)}
 assert(F.binds(plan,2,tx.hash,view,view.sig))
 const check=(x,y)=>H.settle(plan,2,tx.hash,x,y,block,[receipt.transactionIndex,receipt.transactionIndex],{feeProof:async()=>explorer})
 for(const projection of [view.base,view.max,0n]){
  const wrong={...view,price:projection,gp:projection}
  for(const [a,b] of [[wrong,view],[view,wrong]]){
   const v=await check(a,b)
   assert.equal(v.feeWei,bill.feeWei)
   assert.deepEqual(v.deviations,['SIGNED_PRICE_CAP'])
   console.log('Controlled historical projection only',String(projection),'outlier',v.projection.source,'canonical fee',v.feeWei)
  }
 }
 await assert.rejects(check({...view,price:view.base,sig:{}},{...view,sig:{}}),/GAS_EVIDENCE_CONFLICT/)
 await assert.rejects(check({...view,price:view.base,used:view.used+1n},view),/GAS_EVIDENCE_CONFLICT/)
 console.log('PASS original signed type-2 envelope, original finalized inclusion and independent receipt. Writes 0')
}
run().catch(e=>{console.error(e.name,e.message.slice(0,140));process.exitCode=1})
