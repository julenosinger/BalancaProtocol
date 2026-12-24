'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const F=require('../v5/fees233a.cjs')
const H=require('../v5/history233b.cjs')
const {mainnet:m}=require('../evidence/phase233a.json')
const tx=m.receipts[2]
const p={chain:99901,planHash:m.plan,priceCapWei:m.priceCeilingWei,roles:{treasury:m.treasury},limits:{nonce:'0'},
 actions:[null,null,{name:'setGuardians',nonce:2,from:m.treasury,to:m.runtime[0].address,value:0,dataHash:tx.inputHash,gas:200000}]}
const ref={kind:2n,gas:161790n,used:106853n,price:500010000n,gp:500010000n,base:500000000n,
 tip:10000n,max:715100000n,sig:{}}
const entry={hash:tx.blockHash,number:tx.block}
const third={transactionHash:tx.hash,transactionIndex:1,blockHash:tx.blockHash,blockNumber:tx.block,
 status:1,gasUsed:tx.gasUsed,effectiveGasPrice:tx.effectiveGasPrice}
const bad={...ref,price:ref.base}
function run(a=bad,b=ref,proof=third,opts={}){
 return H.settle(opts.plan??p,2,opts.hash??tx.hash,a,b,opts.inclusion??entry,opts.indexes??[1,1],
  {feeProof:async()=>proof,onFeeRead:opts.display})
}
test('233b previous error is reproduced, the strict pair remains strict',()=>{
 assert.throws(()=>F.paired(p,2,tx.hash,bad,ref),e=>e.message==='GAS_EVIDENCE_CONFLICT'&&e.fee.field==='effectiveGasPrice')
})
test('233b equal RPC prices require no extra read and do not clear the signed price exception',async()=>{
 const out=await run(ref,ref,null)
 assert.equal(out.feeWei,'53427568530000')
 assert.deepEqual(out.deviations,['SIGNED_PRICE_CAP'])
 assert.equal(out.projection,undefined)
})
test('233b diagnostic separates reported price, tx price, priority and computed result',()=>{
 const s=H.describe({...bad,sig:{r:'do-not-print'},secret:'do-not-print'},ref,'Blocked')
 assert.match(s,/Wallet RPC · effectiveGasPrice 500000000 · gasPrice 500010000/)
 assert.match(s,/Public RPC · effectiveGasPrice 500010000/)
 assert.match(s,/priority 10000 · cap 715100000/)
 assert.match(s,/EIP-1559 calculation · 500010000/)
 assert.doesNotMatch(s,/do-not-print|https:|0x/)
 assert.match(H.describe(ref,{...ref,price:'fake-key'},'Blocked'),/Public RPC · effectiveGasPrice missing/)
})
test('233b a trusted historical hash alone never authenticates a missing signature',async()=>{
 await assert.rejects(run(),/GAS_EVIDENCE_CONFLICT/)
})
// Unit tests below isolate the conflict policy. The network integration test
// separately uses the original transaction and actual signed envelope.
for(const [name,x,y] of [['wallet',bad,ref],['public',ref,bad],['mined cap',{...ref,price:ref.max},ref],
 ['one projected transaction price',{...bad,gp:bad.base},ref]]){
 test('233b proven projection on '+name+' preserves the original row and exact paid cost',async t=>{
  t.mock.method(F,'binds',()=>true)
  const before={...x},out=await run(x,y)
  assert.equal(out.effectiveWei,'500010000')
  assert.equal(out.feeWei,tx.feeWei)
  assert.equal(out.projection.source,x===ref?'Public RPC':'Wallet RPC')
  assert.deepEqual(out.deviations,['SIGNED_PRICE_CAP'])
  assert.deepEqual(before,x)
 })
}
for(const [label,change] of Object.entries({gasUsed:{gasUsed:106852},status:{status:0},blockHash:{blockHash:tx.hash},
 block:{blockNumber:tx.block+1},index:{transactionIndex:0},hash:{transactionHash:tx.blockHash},
 price:{effectiveGasPrice:'500010001'},missing:{effectiveGasPrice:null},badPrice:{effectiveGasPrice:'1e8'}})){
 test('233b independent evidence rejects inconsistent '+label,async t=>{
  t.mock.method(F,'binds',()=>true)
  await assert.rejects(run(bad,ref,{...third,...change}),/GAS_EVIDENCE_CONFLICT/)
 })
}
test('233b conflicting observations, wrong scope, changed signed fields and reorgs are never corrected',async t=>{
 t.mock.method(F,'binds',()=>true)
 for(const diff of [{used:106854n},{tip:10001n},{max:715100001n},{kind:1n},{base:500000001n},{gas:161791n}]){
  await assert.rejects(run({...bad,...diff}),/GAS_EVIDENCE_CONFLICT/)
 }
 for(const opts of [{plan:{...p,chain:99801}},{hash:tx.blockHash},{indexes:[1,2]},
  {inclusion:{...entry,hash:tx.hash}},{plan:{...p,planHash:tx.blockHash}}])
  await assert.rejects(run(bad,ref,third,opts),/GAS_EVIDENCE_CONFLICT/)
 await assert.rejects(run(bad,bad),/GAS_EVIDENCE_CONFLICT/)
 await assert.rejects(run(ref,bad,null),/GAS_EVIDENCE_CONFLICT/)
})
test('233b receipt lookup is read-only, forwards no arguments, and strips extra fields',async t=>{
 const {guardianReceipt}=require('../../worker/guardian-receipt.cjs')
 let count=0
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  count++
  assert.equal(url,'https://elysium.kinetiq.xyz/api?module=proxy&action=eth_getTransactionReceipt&txhash='+tx.hash)
  assert.deepEqual(options.headers,{accept:'application/json'})
  return Response.json({result:{...Object.fromEntries(Object.entries(third).map(([k,v])=>
   [k,k.endsWith('Hash')?v:'0x'+BigInt(v).toString(16)])),junk:'private'}})
 })
 const u='https://preview.invalid/api/v5/guardian-receipt'
 assert.equal((await guardianReceipt(new Request(u,{method:'POST'}))).status,400)
 assert.equal((await guardianReceipt(new Request(u+'?url=other'))).status,400)
 const rows=await Promise.all([1,2].map(async()=> (await guardianReceipt(new Request(u))).json()))
 assert.equal(count,1);assert(H.evidenceMatches(rows[0]));assert(!JSON.stringify(rows).includes('private'))
})
test('233b explorer outage permits only the exact historical debit and a separate Alchemy finality anchor',async t=>{
 t.mock.method(F,'binds',()=>true)
 const prev={number:'0x'+(tx.block-1).toString(16),hash:tx.inputHash}
 const head={number:'0x'+tx.block.toString(16),hash:tx.blockHash,parentHash:prev.hash,baseFeePerGas:ref.base,transactions:[null,tx.hash]}
 const f={number:'0x'+m.finalized.number.toString(16),hash:m.finalized.hash,timestamp:'0x1'}
 const c={source:'Alchemy',scope:'HISTORICAL_ONLY',chain:99901,maySign:false,writes:0,finalized:f}
 const response=[99901,prev,head,f,53427568530001n,2n,1n,3n]
 let reads=0
 const attempt=(changes={},anchor=c,other=null)=>{
  const debitRead=async q=>{reads++;return q.length===2?[prev,head]:Object.assign(response.slice(),changes)}
  return H.settle(p,2,tx.hash,bad,ref,entry,[1,1],{feeProof:async()=>other,debitRead,checkpoint:async()=>anchor})
 }
 const x=await attempt()
 assert.equal(x.feeWei,tx.feeWei);assert.equal(x.projection.explorerWei,null)
 assert.equal(reads,2)
 await assert.rejects(attempt({},c,{...third,gasUsed:1}),/GAS_EVIDENCE_CONFLICT/)
 assert.equal(reads,2)
 for(const patch of [{0:99801},{4:53427568530000n},{5:1n},{7:4n},{3:head},{2:{...head,parentHash:tx.hash}}])
  await assert.rejects(attempt(patch),/GAS_EVIDENCE_CONFLICT/)
 for(const diff of [{writes:1},{chain:99801},{source:'Other'},{finalized:{...f,number:'0x1'}}])
  await assert.rejects(attempt({},{...c,...diff}),/GAS_EVIDENCE_CONFLICT/)
})
