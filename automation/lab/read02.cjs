'use strict'
// Read-only boundary for the existing Price2312A policy. No executor constructor,
// writable store, offer, signer, admission or provider is accessible here.
const E=require('../../vault/node_modules/ethers')
const {iface,encode}=require('../../vault/intent239.cjs')
const {verifyEvents}=require('../settlement239/relay.cjs')
const {reconcile}=require('../live2311/ledger2311a.cjs')
const {table}=require('../live2312a/policy.cjs')
const cfg=require('../live239/release.json')
const {independent}=require('./archive-oracle.cjs')
const {history}=require('./fee-history.cjs')
const sample=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const amm=require('../v5/compiler232.json').AtomicAMM.abi
const execute=new E.Interface([{type:'function',name:'execute',stateMutability:'nonpayable',outputs:[{type:'bytes32'}],
 inputs:[...JSON.parse(iface.getFunction('validate').format('json')).inputs,...amm.find(x=>x.type==='function'&&x.name==='swapAtomic').inputs]}])
const withdraw=new E.Interface(['function withdraw(uint256)'])
const check=(ok,k)=>{if(!ok)throw Error(k)}
const same=(a,b)=>E.getAddress(a)===E.getAddress(b)
function orderTerms(v,o,p,m,t){
 check(v.buy===o.buy&&o.maxIn<=v.maxIn-v.executorFee&&o.minOut>=v.minOut&&o.deadline<=v.expires&&
   v.size>0n&&v.maxIn>v.executorFee&&v.minOut>0n&&(v.buy?v.minOut===v.size:v.maxIn-v.executorFee===v.size),'ORDER')
 check(v.validAfter<=t&&t<v.expires&&v.expires<=v.validAfter+600n&&o.deadline>=t&&
   p.info.observedAt>=v.validAfter&&[p.info.observedAt,p.read.observedAt,m.feed.time].every(x=>x<=t&&t<=x+15n),'FRESHNESS')
}
function burn(logs,amount){
 const sender=E.zeroPadValue(cfg.executor,32).toLowerCase()
 const withdrawal=E.id('Withdrawal(address,uint256)'),transfer=E.id('Transfer(address,address,uint256)')
 let count=0
 const seen=new Set()
 for(const l of logs){
   if(!same(l.address,cfg.tokens[0]))continue
   const [type,who,to]=l.topics
   if(type!==withdrawal&&type!==transfer)continue
   check(!seen.has(type)&&who.toLowerCase()===sender&&
      (type===withdrawal?l.topics.length===2:l.topics.length===3&&to===E.ZeroHash)&&
      E.isHexString(l.data,32)&&BigInt(l.data)===amount&&amount>0n,'UNWRAP_EVENT')
   count++;seen.add(type)
 }
 check(count>=1,'UNWRAP_EVENT')
}
function auditRow(row,tx,r,b,seen){
 const hash=row.hash
 check(hash===tx.hash&&r.transactionHash===hash&&row.blockHash===tx.blockHash&&b.hash===row.blockHash&&
   r.blockHash===b.hash&&Number(b.number)===row.block&&Number(r.blockNumber)===row.block&&Number(tx.blockNumber)===row.block&&
   Number(tx.transactionIndex)===Number(r.transactionIndex)&&b.transactions[Number(r.transactionIndex)]===hash,'BLOCK')
 check(BigInt(tx.chainId)===99901n&&BigInt(tx.value)===0n&&same(tx.from,cfg.executor)&&same(r.from,cfg.executor)&&
  same(r.to,tx.to)&&Number(tx.nonce)===row.nonce&&BigInt(r.status)===1n&&r.logs.every(l=>!l.removed&&l.transactionHash===hash&&l.blockHash===b.hash),'DOMAIN')
 check(BigInt(tx.gas)===BigInt(row.limit)&&BigInt(tx.maxFeePerGas)===BigInt(row.maxFee)&&
  BigInt(r.gasUsed)===BigInt(row.gas)&&BigInt(r.effectiveGasPrice)===BigInt(row.price)&&
  BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice)===BigInt(row.cost),'GAS')
 if(row.kind==='unwrap'){
   check(same(tx.to,cfg.tokens[0])&&tx.input===withdraw.encodeFunctionData('withdraw',[BigInt(row.amount)])&&
     BigInt(row.net)===BigInt(row.amount)-BigInt(row.cost),'UNWRAP')
   burn(r.logs,BigInt(row.amount))
   return [row.kind,row.nonce,row.cost,row.net]
 }
 check(row.kind==='settle'&&same(tx.to,cfg.router),'MARKET')
 const [raw,,order,pair,prices,proofs]=execute.decodeFunctionData('execute',tx.input)
 const intent=Object.fromEntries(Object.entries(raw.toObject()).map(([k,v])=>[k,typeof v==='bigint'?String(v):v]))
 orderTerms(raw,order,pair,prices,BigInt(b.timestamp))
 const id=encode(cfg,intent).digest
 check(order.trader===intent.trader&&order.nonce===raw.marketNonce&&order.size===raw.size&&intent.buy===row.buy&&
   proofs.length===4&&new Set(proofs).size===4,'ORDER')
 const paid=verifyEvents(cfg,intent,id,{...r,from:cfg.executor})
 check(paid.paid===row.spent&&paid.received===row.received&&paid.poolFee===row.poolFee&&paid.executorFee===row.fee,'AMOUNTS')
 for(const key of [id,paid.trade,intent.owner+'/'+intent.nonce]){
   check(!seen.has(key),'DUPLICATE')
   seen.add(key)
 }
 // Internal only. No raw logs, intent data, proofs or identifiers in output.
 return [row.kind,row.nonce,row.cost,id,paid.trade,paid.paid,paid.received,paid.poolFee,paid.executorFee]
}
function reference(){
 const {records,archive}=history()
 const {units,stress}=independent(sample,archive)
 check(records.length===12&&JSON.stringify(records)===JSON.stringify(sample.records),'DRIFT')
 return {records,units,stress}
}
function price(input,extra=null){
 const {records:seed,units,stress}=reference()
 const records=seed.concat(extra??[])
 check(records.every((r,i)=>r.confirmed===true&&['settle','unwrap'].includes(r.kind)&&(!i||records[i-1].block<r.block)),'HISTORY')
 const {block,providers,prices,balance,pending,now}=input
 check(block&&block.number>sample.number&&block.number>=records.at(-1).block&&E.isHexString(block.hash,32)&&typeof block.base==='bigint'&&block.base>0n&&
    Number.isSafeInteger(now)&&Number.isSafeInteger(block.time)&&now>=block.time*1000&&now-block.time*1000<15000,'STALE_BLOCK')
 check(providers.length===2&&providers[0]==='PUBLICNODE'&&providers[1]==='DRPC'&&
   prices.length===2&&prices.every(p=>typeof p==='bigint'&&p>0n),'ORIGINS')
 const ledger=reconcile(records,balance,pending)
 const p=prices.reduce((a,b)=>a>b?a:b,block.base)
 const rows=table(ledger,records,p)
 // Independently calibrated from the closed archive only, never a new pool.
 const buy=(units[1]*p*320000n+2960000000000000n-1n)/2960000000000000n
 const expected=[(units[0]+47898n)*p,buy].map((fee,k)=>fee>stress[k]?fee:stress[k])
 if(extra!==null)require('./continuity02.cjs').compare(records,p,rows)
 if(!extra?.length)check(rows.length===2&&rows.every((r,k)=>r.fee===expected[k]&&r.expected===p*units[k]&&r.stress===stress[k]&&r.units===units[k]),'PROJECTION')
 return {scope:'READ_ONLY_02',chain:99901,blockNumber:block.number,feeSell:String(rows[0].fee),feeBuy:String(rows[1].fee),
   gasSell:String(rows[0].expected),gasBuy:String(rows[1].expected),writes:0,maySign:false,executable:false,certified:0,deploymentAllowed:false}
}
module.exports={price,reference,auditRow,orderTerms,burn}
