'use strict'
// Strict, bounded continuation of the confirmed history. Never skip a nonce.
// A search result locates a block only. Both endpoints must confirm every fill.
const E=require('../../vault/node_modules/ethers')
const cfg=require('../live239/release.json')
const {iface,encode}=require('../../vault/intent239.cjs')
const {verifyEvents}=require('../settlement239/relay.cjs')
const {auditRow}=require('./read02.cjs')
const {number,hash}=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const {isDeepStrictEqual:equal}=require('node:util')
const ack=(ok,k='CONTINUITY')=>{if(!ok)throw Error(k)}
async function locate(lo,hi,nonce,at){
 ack([lo,hi,nonce].every(Number.isSafeInteger)&&hi>lo&&lo>=number&&nonce>=12)
 let left=nonce,right=Number.MAX_SAFE_INTEGER
 while(hi-lo>1){
   const h=lo+Math.floor((hi-lo)/2),n=await at(h)
   ack(Number.isSafeInteger(n)&&n>=left&&n<=right,'NON_MONOTONIC')
   if(n>nonce){hi=h;right=n}else lo=h
 }
 return hi
}
function inspect(tx,r,b,seen){
 const row={hash:tx.hash,block:Number(b.number),blockHash:b.hash,nonce:Number(tx.nonce),
   gas:String(BigInt(r.gasUsed)),price:String(BigInt(r.effectiveGasPrice)),cost:String(BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice)),
   limit:String(BigInt(tx.gas)),maxFee:String(BigInt(tx.maxFeePerGas)),confirmed:true,stage:'FINALIZED'}
 const to=E.getAddress(tx.to)
 ack(tx.from&&E.getAddress(tx.from)===cfg.executor&&BigInt(tx.value)===0n&&BigInt(r.status)===1n,'UNCLASSIFIED')
 if(to===cfg.router){
   const execute=new E.Interface([{type:'function',name:'execute',stateMutability:'nonpayable',outputs:[{type:'bytes32'}],
    inputs:[...JSON.parse(iface.getFunction('validate').format('json')).inputs,
     ...require('../v5/compiler232.json').AtomicAMM.abi.find(x=>x.type==='function'&&x.name==='swapAtomic').inputs]}])
   const [v]=execute.decodeFunctionData('execute',tx.input)
   const intent=Object.fromEntries(Object.entries(v.toObject()).map(([k,x])=>[k,typeof x==='bigint'?String(x):x]))
   ack(intent.owner!==cfg.executor&&BigInt(intent.executorFee)>0n,'UNCLASSIFIED')
   const e=verifyEvents(cfg,intent,encode(cfg,intent).digest,{...r,from:cfg.executor})
   Object.assign(row,{kind:'settle',buy:intent.buy,spent:e.paid,received:e.received,poolFee:e.poolFee,fee:e.executorFee})
 }else if(to===cfg.tokens[0]){
   const [amt]=new E.Interface(['function withdraw(uint256)']).decodeFunctionData('withdraw',tx.input)
   Object.assign(row,{kind:'unwrap',amount:String(amt),net:String(amt-BigInt(row.cost))})
 }else throw Error('UNCLASSIFIED')
 const proof=auditRow(row,tx,r,b,seen)
 return {row,proof}
}
async function continuation(clients,count){
 const pair=async f=>{
  const a=await Promise.all(clients.map(f))
  ack(a.length===2&&equal(a[0],a[1]),'STATE_CHANGED')
  return a[0]
 }
 const tag=E.toQuantity
 await pair(async x=>{
   ack(BigInt(await x.send('eth_chainId',[]))===99901n)
   const b=await x.block(number)
   ack(b.hash===hash&&b.number===number,'ANCHOR')
   return b.hash
 })
 const final=await Promise.all(clients.map(x=>x.block('finalized')))
 const top=Math.min(...final.map(b=>b.number))
 const last=await pair(async x=>{
  const n=await x.nonce('latest')
  ack(n===await x.nonce('pending'),'NONCE')
  return n
 })
 console.log('HISTORY_DELTA',last-count)
 ack(last>=count&&last-count<=6,'REVIEW_RANGE')
 let lo=number
 const rows=[]
 ack(clients[0].seen!==clients[1].seen&&clients.every(x=>x.seen.size===30),'ID_COUNT')
 // dRPC is used for historical state discovery. No state fallback to latest.
 const archive=clients[1]
 ack(await archive.nonce(top)===last,'NONCE')
 ack(await archive.nonce(number)===count,'ARCHIVE_BASE')
 for(let n=count;n<last;n++){
   const height=await locate(lo,top,n,archive.nonce)
   ack(await archive.nonce(height-1)===n&&await archive.nonce(height)===n+1,'NONCE')
   const item=await pair(async x=>{
     const block=await x.send('eth_getBlockByNumber',[tag(height),true])
     ack(Number(block.number)===height&&E.isHexString(block.hash,32))
     const hits=block.transactions.filter(t=>t.from&&E.getAddress(t.from)===cfg.executor)
     ack(hits.length===1&&Number(hits[0].nonce)===n,'NONCE')
     const tx=hits[0],r=await x.send('eth_getTransactionReceipt',[tx.hash])
     return inspect(tx,r,{...block,transactions:block.transactions.map(t=>t.hash)},x.seen)
   })
   rows.push(item.row);lo=height
   console.log('APPEND_CHECK',rows.length,item.row.kind,'SOURCES=2')
 }
 return rows
}
// Independent calculation over an extended, ordered settle/unwrap segment.
// Valid only while this accounting epoch has no approval, recycle or other tx.
function compare(records,p,rows){
 const sum=a=>a.reduce((x,y)=>x+y,0n),hi=(a,b)=>a>b?a:b,ceil=(n,d)=>1n+(n-1n)/d
 const unwrap=records.filter(x=>x.kind==='unwrap')
 const cost=a=>sum(a.map(x=>BigInt(x.cost)))
 for(const side of [0,1]){
  const all=records.filter(x=>x.kind==='settle'&&Number(x.buy)===side)
  const part=all.slice(-3)
  const est=part.map(x=>BigInt(x.limit)*20n/23n)
  const rates=part.map((x,i)=>ceil(BigInt(x.gas)*1000000n,est[i]))
  let peak=rates.reduce(hi)
  if(peak-rates.reduce((a,b)=>a<b?a:b)>10000n)peak=hi(peak,1000000n)
  const units=hi(ceil(peak*est.reduce(hi),1000000n),part.map(x=>BigInt(x.gas)).reduce(hi))
  const convert=v=>ceil(v*320000n,2960000000000000n)
  const paid=cost(all)+(side?0n:cost(unwrap))+719940000000000n
  const stress=hi(0n,(side?convert(paid):paid+60000000000000n)-sum(all.map(x=>BigInt(x.fee))))
  const normal=side?convert(units*p):(units+unwrap.map(x=>BigInt(x.gas)).reduce(hi))*p
  ack(rows[side].fee===hi(stress,normal)&&rows[side].stress===stress&&rows[side].expected===units*p,'PROJECTION')
 }
}
module.exports={continuation,locate,compare}
