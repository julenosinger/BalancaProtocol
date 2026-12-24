'use strict'
// Public authority is the deployed, verified market plus a durable service switch.
// There is no administrative clock, trader list or sequence quota. Order deadlines,
// per-trader nonces, the global sequence and every vault limit still apply.
const E=require('./typed-ethers23.mjs')
const {check,hash}=require('./finality.cjs')
const {scope,cancel,verify,restart}=require('./public235.cjs')
const {keys}=require('./mandate234a.cjs')
const control='SELECT generation FROM release21 WHERE singleton=1 AND chain=? AND stopped=1 AND emergency_stop=0 '+
 'AND NOT EXISTS(SELECT 1 FROM v5_grant WHERE plan=? AND chain=? AND emergency_stop<>0)'
function desk(db,p,cp,clock=Date.now){
 check(hash(p.planHash)&&hash(cp.hash)&&Number.isSafeInteger(cp.height)&&cp.height>0,'WRONG_RELEASE')
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 const ids=[p.planHash,p.chain,cp.hash],safe=[p.chain,p.planHash,p.chain]
 const where='plan=? AND chain=? AND checkpoint=?'
 async function status(){
  const row=await sql('SELECT ('+control+') AS epoch,serial,safety_epoch,enabled FROM v5_public_service WHERE '+where,
   ...safe,...ids).first()
  check(row&&Number.isSafeInteger(row.serial)&&row.serial>0,'WRONG_RELEASE')
  check(row.epoch>0,'EMERGENCY_STOP')
  const id=E.id(['Balanca.PublicService','5',...ids,p.amm,p.mandate,p.proofs,cp.height,row.epoch,row.serial].join('/'))
  return {continuous:true,id,serial:row.serial,epoch:row.epoch,enabled:row.enabled===1&&row.safety_epoch===row.epoch,
   maxSize:String(p.limits.maxSize),roleEpoch:p.genesis.roleEpoch}
 }
 async function manage(action,data,load){
  const h=await status(),stop=action==='closePublic'
  check(keys(data,'signature')&&(stop||action==='resumePublic'),'INVALID_REQUEST')
  verify(p,stop?cancel(p,h):restart(p,h),data.signature)
  if(!stop){
   const s=await load()
   check(s.verified&&s.planHash===p.planHash&&s.treasury===p.roles.treasury&&
    s.epoch===s.roleEpoch&&String(s.roleEpoch)===h.roleEpoch,'STATE_CHANGED')
  }
  const row=await sql('UPDATE v5_public_service SET enabled=?,serial=serial+1,safety_epoch=? WHERE '+where+
   ' AND serial=? AND ('+control+')=?',stop?0:1,h.epoch,...ids,h.serial,...safe,h.epoch).run()
  check(row.meta.changes===1,'ACTIVATION_CONFLICT')
  return status()
 }
 async function current(){
  const h=await status()
  check(h.enabled,'STOPPED')
  return {...h,grant:h.id}
 }
 async function permit(req){
  const a=await current()
  return {g:{grant_id:a.id,role:null,finalized_hash:cp.hash,finalized_number:'0x'+cp.height.toString(16)},v:scope(p,a,req)}
 }
 async function reserve(key,id,digest,{deadline,blockTime,generation,evidence}){
  const now=clock(),a=await current()
  check(a.id===id&&generation===a.serial&&hash(digest)&&hash(evidence)&&Number.isSafeInteger(deadline)&&
   deadline>now+1500&&deadline<=now+30000&&Number.isSafeInteger(blockTime)&&blockTime<=now+1500&&
   now-blockTime<15000&&deadline>blockTime,'EXPIRED')
  // Bind the same scope as the historical path. Only the identical deterministic
  // digest may be recovered until BOTH the canonical clock and wall clock advance.
  const r=await sql('INSERT INTO v5_lease SELECT ?,?,serial,?,?,?,? FROM v5_public_service WHERE '+where+
   ' AND serial=? AND enabled=1 AND safety_epoch=? AND ('+control+')=safety_epoch '+
   'AND NOT EXISTS(SELECT 1 FROM v5_used WHERE scope=?) ON CONFLICT(scope) DO UPDATE SET '+
   'grant_id=excluded.grant_id,generation=excluded.generation,digest=excluded.digest,evidence=excluded.evidence,'+
   'deadline=excluded.deadline,reserved_at=excluded.reserved_at WHERE v5_lease.deadline<? OR '+
   '(v5_lease.grant_id=excluded.grant_id AND v5_lease.digest=excluded.digest AND v5_lease.generation=excluded.generation '+
   'AND v5_lease.evidence=excluded.evidence AND v5_lease.deadline=excluded.deadline)',
   key,id,digest,evidence,deadline,now,...ids,generation,a.epoch,...safe,key,Math.min(now,blockTime)).run()
  return r.meta.changes===1
 }
 return {continuous:true,status,manage,current,permit,reserve}
}
module.exports={desk,restart}
