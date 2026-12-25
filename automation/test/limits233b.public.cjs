'use strict'
// Read-only post-broadcast validation. No wallet, no deployment inputs, no signing.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {mainnet:p}=require('../evidence/phase233a.json')
const hist=require('../v5/history233b.cjs')
const origin=(process.env.PROMMX_PREVIEW==='1'?'https://prommx-237-preview.julenosinger.workers.dev':'https://balanca-automation-preview.julenosinger.workers.dev')
const {receiptURL}=require('../../worker/explorer234.cjs')
const hash='0x926acf0074f979b42d0ba7bcb71a3225fbff2fbf86d1548bdf1ef9c43b98a1e5'
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function get(url,data){
 for(let n=0;;n++){
  try{
   const conf={redirect:'error',signal:AbortSignal.timeout(15000)}
   if(data)Object.assign(conf,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})
   const r=await fetch(url,conf)
   assert(r.ok,'HTTP '+r.status)
   return await r.json()
  }catch(e){if(n===2)throw e;await wait(1000*2**n)}
 }
}
async function rpc(method,params=[]){
 assert(/^eth_(getBlockByNumber|getTransactionByHash|getTransactionReceipt|getCode|call|getBalance|getTransactionCount|chainId)$/.test(method))
 const b=await get(p.checks[0],{method,params,id:1,jsonrpc:'2.0'})
 assert(b.id===1&&!b.error&&b.result!=null,method+' '+(b.error?.code||'unavailable'))
 return b.result
}
const block=tag=>rpc('eth_getBlockByNumber',[tag,false])
async function checkpoint(){
 const c=(await get(origin+'/api/activation?network=mainnet')).authenticatedCheckpoint
 assert(c&&c.chain===99901&&c.source==='Alchemy'&&c.writes===0&&c.maySign===false&&c.scope==='HISTORICAL_ONLY')
 const h=await block(c.finalized.number)
 assert.equal(h.hash,c.finalized.hash)
 console.log('Alchemy historical checkpoint',+h.number,h.hash,h.timestamp)
 return c
}
async function historical(){
 const path=origin+'/api/v5/guardian-receipt'
 const res=await fetch(path,{redirect:'error',signal:AbortSignal.timeout(12000)})
 console.log('Published explorer lookup HTTP',res.status)
 const x=p.receipts[2]
 const third=(await get(receiptURL('mainnet',x.hash))).result
 assert(hist.evidenceMatches(third))
 assert.equal(+third.effectiveGasPrice,500010000)
 if(res.status===503){
  assert.equal((await res.json()).error,'EXPLORER_UNAVAILABLE')
 }else{
  assert(res.ok)
  const v=await res.json()
  assert(hist.evidenceMatches(v))
  assert.equal(+v.effectiveGasPrice,500010000)
 }
 const read=async q=>{
  const rows=[]
  for(const [m,args] of q){rows.push(await rpc(m,args));await wait(125)}
  return rows
 }
 const debit=await hist.verifyDebit({chain:p.chain,roles:{treasury:p.treasury},planHash:p.plan,
  priceCapWei:p.priceCeilingWei,limits:{nonce:'0'}},read,checkpoint)
 assert.equal(debit,53427568530000n)
 console.log('PASS published checkpoint and independent historical debit',String(debit))
}
async function limits(){
 const a=p.step4,amm=p.runtime[0].address
 assert.equal(+await rpc('eth_chainId'),99901)
 const tx=await rpc('eth_getTransactionByHash',[hash])
 const r=await rpc('eth_getTransactionReceipt',[hash])
 const h=await block(r.blockNumber),i=Number(r.transactionIndex)
 assert.equal(h.hash,r.blockHash);assert.equal(h.transactions[i],hash)
 assert.equal(tx.blockHash,h.hash);assert.equal(tx.hash,hash)
 assert.equal(+tx.chainId,p.chain);assert.equal(+tx.nonce,a.nonce)
 assert.equal(+tx.type,2);assert.equal(+tx.value,0)
 assert.equal(E.getAddress(tx.to),amm);assert.equal(E.getAddress(tx.from),p.treasury)
 assert.equal(E.keccak256(tx.input),a.dataHash)
 const signed=E.Transaction.from({type:2,chainId:p.chain,nonce:a.nonce,to:amm,value:0,
  gasLimit:tx.gas,maxFeePerGas:tx.maxFeePerGas,maxPriorityFeePerGas:tx.maxPriorityFeePerGas,
  data:tx.input,accessList:tx.accessList,signature:{r:tx.r,s:tx.s,v:+tx.v}})
 assert.equal(signed.hash,hash);assert.equal(signed.from,p.treasury)
 const abi=new E.Interface(require('../v5/compiler232.json').AtomicAMM.abi)
 assert.deepEqual([...abi.decodeFunctionData('setLimits',tx.input)].map(String),a.args)
 assert.equal(abi.encodeFunctionData('setLimits',a.args),tx.input)
 const expected=abi.encodeEventLog(abi.getEvent('Risk'),a.args)
 const tip=BigInt(tx.maxPriorityFeePerGas),cap=BigInt(tx.maxFeePerGas),price=BigInt(h.baseFeePerGas)+tip
 const actual=price<cap?price:cap
 const third=(await get(receiptURL('mainnet',hash))).result
 for(const v of [r,third]){
  assert.equal(v.transactionHash,hash);assert.equal(v.blockHash,h.hash)
  assert.equal(+v.blockNumber,+h.number);assert.equal(+v.transactionIndex,i)
  assert.equal(+v.status,1);assert.equal(+v.gasUsed,+r.gasUsed)
  assert.equal(BigInt(v.effectiveGasPrice),actual)
  const logs=v.logs.filter(l=>E.getAddress(l.address)===amm)
  assert.equal(logs.length,1)
  assert.deepEqual(logs[0].topics,expected.topics);assert.equal(logs[0].data,expected.data)
 }
 const fee=actual*BigInt(r.gasUsed),spent=BigInt(p.actualWei)+fee
 console.log('setLimits',hash,+h.number,h.hash,'index',i,'time',new Date(Number(h.timestamp)*1000).toISOString())
 console.log('Treasury',signed.from,'nonce',signed.nonce,'to',signed.to,'value',String(signed.value),'Risk',a.args.join(','))
 console.log('gas',+tx.gas,'used',+r.gasUsed,'cap',String(cap),'tip',String(tip),'base',+h.baseFeePerGas,'effective',String(actual))
 console.log('wei',String(fee),'total',String(spent),'remaining',String(BigInt(p.budgetWei)-spent),'signed cap deviation',cap>BigInt(p.priceCeilingWei),'signed gas deviation',+tx.gas>a.gasCeiling)
 assert.equal(E.keccak256(await rpc('eth_getCode',[amm,h.number])),p.runtime[0].keccak256)
 for(const [j,k] of ['minInventory','maxInventory','maxGrossExposure','maxSkew','dailyVolumeLimit'].entries()){
  const out=await rpc('eth_call',[{to:amm,data:abi.encodeFunctionData(k)},h.number])
  assert.equal(String(abi.decodeFunctionResult(k,out)[0]),a.args[j])
 }
 const finalized=await block('finalized'),latest=await block('latest')
 assert.equal((await block(finalized.number)).hash,finalized.hash)
 assert.equal((await block(h.number)).hash,h.hash)
 console.log('Runtime and all five limits verified. Canonical inclusion',+h.number,'latest',+latest.number,
  'finalized',+finalized.number,finalized.hash,'settled',+finalized.number>=+h.number)
 const c=await checkpoint()
 console.log('Independent checkpoint covers inclusion',+c.finalized.number>=+h.number)
}
;(process.argv.includes('--history')?historical():limits()).catch(e=>{console.error(e.name,e.message.slice(0,160),e.stack.split('\n').slice(1,4));process.exitCode=1})
