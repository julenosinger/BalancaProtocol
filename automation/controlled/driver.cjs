'use strict'
// A lost response is resolved from the signer's durable hash, never from a second send.
const gate=require('./activation.cjs')
const {check,reason}=require('../config.cjs')
const R=require('./recover.cjs')
const C=require('../chain.cjs')
const {inspect}=require('../receipts.cjs')
const {stringify}=require('../cycle.cjs')
async function progress(db,a,p,call,request,clock=Date.now){
 const t=clock()
 const now=()=>Math.floor(clock()/1000)
 const records={}
 for(const role of ['witness','reconciler'])records[role]=await gate.entry(db,a,role)
 const role=records.witness?.state==='FINALIZED'?'reconciler':'witness'
 const rec=records[role]
 if(!rec){
  await gate.control(db,a)
  check(a.expires-now()>(role==='witness'?90:45)&&a.expires-now()<=300,'SESSION_EXPIRED')
  check(!records.reconciler&&(!records.witness||records.witness.grant===a.id&&
   records.witness.until-now()>45),'EXPIRED_OR_REVOKED')
  const result=await request(role)
  check(result?.state==='SUBMITTED'&&C.hash(result.tx),result?.reason||'UNCERTAIN')
  const stored=await gate.entry(db,a,role)
  check(stored?.grant===a.id&&stored.tx===result.tx,'RECORD_MISMATCH')
  return {state:'RECOVERY_REQUIRED',role,tx:stored.tx,elapsedMs:clock()-t}
 }
 check(rec.grant===a.id&&rec.role===role&&C.hash(rec.tx),'UNCERTAIN')
 const expected={role,nonce:BigInt(rec.nonce),tx:rec.tx,calldataHash:rec.calldataHash}
 const receipt=await inspect(call,expected,p)
 if(receipt.finality!=='FINALIZED'){
  check(receipt.finality!=='REVERTED','REVERTED')
  return {role,state:'RECOVERY_REQUIRED',finality:receipt.finality,tx:rec.tx,block:receipt.block,hash:receipt.blockHash}
 }
 const f=receipt.fields
 check(f.next===BigInt(a.seq)&&f.size===0n&&f.freeMargin===0n,'EVENT_MISMATCH')
 const state=role==='witness'?'WITNESS_CONFIRMED':'PAIR_FINALIZED'
 if(role==='reconciler'){
  const result=await R.recover(call,p,a,records)
  check(result.state==='PAIR_FINALIZED','RECOVERY_REQUIRED')
  const g=await C.snapshot(call,p)
  check(g.sequence===BigInt(a.seq)&&g.revision===BigInt(a.revision)+2n&&g.roleEpoch===BigInt(a.epoch)&&
   g.positionAt===f.start&&g.marginAt===f.start&&g.position===0n&&g.margin===0n&&g.marginDeficit&&
   g.riskBreach&&BigInt(g.first.evidence)===0n&&g.paused&&BigInt(g.operator)===0n,'STATE_CHANGED')
 }
 await db.prepare("UPDATE pair_attempts SET state='FINALIZED' WHERE grant_id=? AND role=? AND tx=?").bind(a.id,role,rec.tx).run()
 return {role,state,tx:rec.tx,block:receipt.block,hash:receipt.blockHash,finality:'FINALIZED',elapsedMs:clock()-t}
}
async function run(kv,db,a,p,call,request,clock=Date.now){
 const prior=kv.get('active')||{}
 if(prior.busyUntil>clock()||prior.terminal)return prior
 const lease=crypto.randomUUID()
 kv.put('active',{...prior,lease,busyUntil:clock()+100000})
 let out
 try{out=await progress(db,a,p,call,request,clock)}catch(e){
  const code=reason(e)
  const pending=await gate.entry(db,a,'reconciler')||await gate.entry(db,a,'witness')
  const retry=pending?.tx&&pending.state!=='FINALIZED'&&['TIMEOUT','RPC_THROTTLED','RPC_UNAVAILABLE','UNCERTAIN','RECOVERY_REQUIRED','SOURCE_OR_VALIDATION_FAILED'].includes(code)
  out={state:retry?'RECOVERY_REQUIRED':'BLOCKED',reason:code}
 }
 check(kv.get('active')?.lease===lease,'LEASE_LOST')
 const terminal=['BLOCKED','PAIR_FINALIZED'].includes(out.state)
 const at=clock()
 await db.prepare('INSERT OR IGNORE INTO pair_audit(grant_id,at_ms,state,details) VALUES(?,?,?,?)').bind(a.id,at,out.state,stringify(out)).run()
 if(terminal||at>=a.expires*1000)await db.prepare('UPDATE controls SET stopped=1 WHERE market=? AND grant_id=?').bind(a.market,a.id).run()
 const delay=out.reason==='RPC_THROTTLED'?60000:out.state==='WITNESS_CONFIRMED'?2000:at>=a.expires*1000?120000:12000
 const result={...out,at,terminal,busyUntil:0,next:at+delay}
 kv.put('active',result)
 return result
}
module.exports={run,progress}
