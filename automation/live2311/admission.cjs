'use strict'
// Isolated, non-financial model of the accounting decisions. This program
// cannot consume an intent or contact a wallet. Every row is a test scenario.
// No production service imports this file. Supply a fresh test SQLite file.
const {DatabaseSync}=require('node:sqlite')
const {offer,inventory,scenario,check,dec,cap,recycle,unwrap,batch,floor,gasCheck,gasCoverage}=require('./cost-policy.cjs')
const E=require('../../vault/node_modules/ethers')
const c=require('../live239/release.json')
const v5=require('../live239/execution-price.cjs')
const hash=s=>typeof s==='string'&&/^0x[0-9a-f]{64}$/.test(s)&&BigInt(s)>0n
function admitted(r,buy,fee,now){
 offer(r,now)
 check(typeof buy==='boolean'&&dec(fee,true)===dec(r.executorFees[+buy],true),'FEE_SCHEDULE')
 return true
}
function reservation(state,order,now){
 const {history,balance,pending,quote}=state
 const ledger=inventory(history,balance,pending)
 check(hash(order.id)&&order.chain===99901&&dec(order.nonce)===ledger.nonce,'SIMULATION_IDENTITY')
 check(ledger.native>=cap+recycle+unwrap,'NO_NATIVE_COVERAGE')
 const q=scenario(ledger,quote,order.buy,now)
 check(q.candidate!=null&&dec(order.fee,true)===q.candidate,'MODEL_PRICE')
 const qty=dec(order.size,true),frame=quote.frame
 v5.quote(frame,order.buy,qty,now)
 const inventoryBefore=dec(frame.state.economicExposure),available=dec(frame.state.whype)
 if(order.buy){
  check(available>=qty+floor&&inventoryBefore>=qty,'RESERVE_FOR_RECYCLE')
  const after={...frame,state:{...frame.state,economicExposure:String(inventoryBefore-qty),whype:String(available-qty)}}
  check(v5.fundedSize(after,batch,floor,now)>=floor,'BATCH_AFTER_SWAP')
 }
 return {id:order.id,nonce:order.nonce,buy:order.buy,fee:order.fee,amount:order.size,
  native:balance.native,whype:balance.whype,usdc:balance.usdc,until:quote.until,anchor:frame.hash}
}
// The caller already validated intent, bounds and proofs and passes the
// commitment to that exact calldata. This accounting model never stores it.
function committed(tx,digest){
 check(hash(digest)&&E.isHexString(tx?.data,true)&&E.keccak256(tx.data)===digest,'CHANGED_TRANSACTION')
}
function recent(gas,frame){
 check(BigInt(gas.block)>=BigInt(frame.height)&&
   (BigInt(gas.block)>BigInt(frame.height)||gas.hash===frame.hash),'GAS_REORG')
}
async function preflight({state,order,tx,rpc,clock=Date.now,readGas}){
 const held=reservation(state,order,clock()),digest=order.calldataHash
 committed(tx,digest)
 const gas=await gasCheck({rpc,tx,kind:'settlement',readGas})
 committed(tx,digest)
 check(order.calldataHash===digest,'CHANGED_TRANSACTION')
 const current=reservation(state,order,clock())
 check(JSON.stringify(held)===JSON.stringify(current),'CHANGED_ORDER')
 recent(gas,state.quote.frame)
 const ledger=inventory(state.history,state.balance,state.pending)
 return {gas,coverage:gasCoverage(ledger,held.buy,gas,held.fee),live:false}
}
// A batch is assessed one step at a time. Charge the whole batch only once.
// Prior steps must have finalized, with independent actual receipt accounting.
// The ledger is the reconciled pre-batch checkpoint, never an unearned fee.
async function recycleCheck({state,kind,prior=[],tx,rpc,clock=Date.now,readGas,limit}){
 const ledger=inventory(state.history,state.balance,state.pending)
 const stages=kind==='unwrap'?['unwrap']:['approve','batchBuy','batchUnwrap']
 check(prior.length<stages.length&&stages[prior.length]===kind,'RECYCLE_ORDER')
 const known=new Set(state.history.map(x=>x.hash))
 let spent=0n
 for(const [i,item] of prior.entries()){
  check(item?.kind===stages[i]&&hash(item.hash)&&!known.has(item.hash)&&item.finalized===true&&
    item.success===true&&dec(item.nonce)===ledger.nonce+BigInt(i),'RECYCLE_RECEIPT')
  known.add(item.hash)
  const cost=dec(item.cost,true)
  check(cost<=(i===0?unwrap:cap),'GAS_CAP')
  spent+=cost
 }
 const standAlone=kind==='unwrap',remaining=(standAlone?unwrap:recycle)-spent
 check(remaining>0n&&ledger.native>=cap+remaining+spent,'NO_NATIVE_COVERAGE')
 const amount=dec(limit.amount,true)
 if(standAlone){
  check(amount===ledger.slots[0].fees&&amount>unwrap,'UNWRAP_FEES')
 }else{
  check(ledger.shortfall===0n,'UNFUNDED_BATCH')
  check(amount===batch,'BATCH_AMOUNT')
 }
 if(kind==='approve'){
  const abi=new E.Interface(['function approve(address,uint256)'])
  check(tx.data===abi.encodeFunctionData('approve',[c.amm,batch]),'APPROVAL')
 }else if(kind==='batchBuy'){
  // A private approval checker binds the exact validated V5 calldata.
  committed(tx,limit.calldataHash)
  check(limit.trader===c.executor&&limit.buy===true&&dec(limit.minimum,true)>=floor&&
   dec(limit.maximum,true)<=batch,'BATCH_LIMITS')
 }else{
  const qty=standAlone?amount:dec(prior[1].received,true)
  if(!standAlone)check(qty>=floor&&dec(prior[1].paid,true)<=batch,'BATCH_RECEIPT')
  const abi=new E.Interface(['function withdraw(uint256)'])
  check(tx.data===abi.encodeFunctionData('withdraw',[qty]),'UNWRAP')
 }
 const gas=await gasCheck({rpc,tx,kind,remaining,readGas})
 if(kind==='approve'||kind==='batchBuy'){
  const now=clock(),frame=state.quote.frame
  offer(state.quote,now)
  recent(gas,frame)
  const qty=kind==='approve'?floor:dec(limit.minimum,true)
  const maximum=kind==='approve'?batch:dec(limit.maximum,true)
  check(v5.fundedSize(frame,maximum,qty,now)>=qty,'BATCH_LIQUIDITY')
 }
 const reserveTail=kind==='approve'?cap+unwrap:kind==='batchBuy'?unwrap:0n
 check(gas.ceiling+reserveTail<=remaining,'GAS_CAP')
 return {kind,spent,remaining,gas,after:remaining-gas.ceiling,live:false}
}
function openModel(file){
 const db=new DatabaseSync(file)
 db.exec(`PRAGMA busy_timeout=1000;
 CREATE TABLE IF NOT EXISTS trial(
 id TEXT PRIMARY KEY, nonce TEXT UNIQUE NOT NULL, snapshot TEXT NOT NULL,
 phase TEXT NOT NULL CHECK (phase IN ('HELD','UNCERTAIN','INCLUDED','FINAL','HALT')),
 hash TEXT UNIQUE, blockHash TEXT, observedCost TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS singleton_hold ON trial((1)) WHERE phase!='FINAL';`)
 const get=id=>db.prepare('SELECT * FROM trial WHERE id=?').get(id)
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE')
  try{const result=fn();db.exec('COMMIT');return result}
  catch(e){db.exec('ROLLBACK');throw e}
 }
 function hold(state,order,now){
  return atomic(()=>{
   const snapshot=JSON.stringify(reservation(state,order,now)),existing=get(order.id)
   if(existing){check(snapshot===existing.snapshot,'CONFLICT');return existing.phase}
   check(!db.prepare("SELECT id FROM trial WHERE phase!='FINAL' OR CAST(nonce AS INTEGER)>=?").get(BigInt(order.nonce)),'RESERVED')
   db.prepare("INSERT INTO trial(id,nonce,snapshot,phase) VALUES(?,?,?,'HELD')").run(order.id,order.nonce,snapshot)
   return 'HELD'
  })
 }
 function markUnknown(id,tx,now){
  return atomic(()=>{
   const row=get(id)
   check(hash(tx)&&row?.phase==='HELD'&&JSON.parse(row.snapshot).until>now,'AMBIGUOUS_OR_STALE')
   db.prepare("UPDATE trial SET phase='UNCERTAIN',hash=? WHERE id=?").run(tx,id)
  })
 }
 function reconcile(id,left,right){
  return atomic(()=>{
   const row=get(id)
   check(row&&['UNCERTAIN','INCLUDED'].includes(row.phase),'NOT_PENDING')
   check(left?.provider&&right?.provider&&left.provider!==right.provider,'TWO_READS')
   const {isDeepStrictEqual}=require('node:util')
   const r=left.result,prior=JSON.parse(row.snapshot)
   check(r&&isDeepStrictEqual(r,right.result)&&r.tx===row.hash&&r.id===id&&
    r.chain===99901&&r.nonce===row.nonce&&hash(r.blockHash),'DISAGREEMENT')
   if(row.phase==='INCLUDED')check(row.blockHash===r.blockHash,'REORG')
   let phase='HALT'
   const cost=dec(r.cost,true)
   if(r.success===true&&r.buy===prior.buy&&r.fee===prior.fee&&cost<=cap&&
    dec(r.nativeAfter)+cost===dec(prior.native)&&dec(r.nonceAfter)===dec(prior.nonce)+1n&&
    dec(r.usdcAfter)===dec(prior.usdc)+(prior.buy?dec(prior.fee):0n)&&
    dec(r.whypeAfter)===dec(prior.whype)+(prior.buy?0n:dec(prior.fee))){
    phase=r.finalized===true?'FINAL':'INCLUDED'
   }
   db.prepare('UPDATE trial SET phase=?,blockHash=?,observedCost=? WHERE id=?').run(phase,r.blockHash,r.cost,id)
   return phase
  })
 }
 return {get,hold,markUnknown,reconcile,close:()=>db.close()}
}
module.exports={openModel,reservation,admitted,preflight,recycleCheck}
