'use strict'
// Isolated, non-financial model of the accounting decisions. This program
// cannot consume an intent or contact a wallet. Every row is a test scenario.
// No production service imports this file. Supply a fresh test SQLite file.
const {DatabaseSync}=require('node:sqlite')
const {offer,inventory,scenario,check,dec,cap,recycle,unwrap,batch,floor}=require('./cost-policy.cjs')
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
module.exports={openModel,reservation,admitted}
