'use strict'
// Offline administrator only. Not imported by either Worker entry point.
// An authenticated D1 client must be provided by the release administrator.
// No fetch handler, wallet, provider URL or credentials in this module.
const {check}=require('../config.cjs')
const gate=require('./activation.cjs')
const {hash}=require('../chain.cjs')
const roles=['coordinator','witness','reconciler']
function approve(review,p,authorization,at){
 const {grant:a,issuedAt,deadline,screen,blocked}=review
 gate.scope(a,p)
 check(screen===true&&blocked===null&&authorization.id===a.id&&authorization.deadline===deadline&&
  authorization.chain===p.chain&&authorization.onePair===true&&authorization.renewal===false&&
  authorization.resend===false&&authorization.value==='0','PUBLIC_RELEASE_LOCKED')
 check([at,issuedAt,deadline].every(Number.isSafeInteger)&&issuedAt<=at&&a.expires===Math.min(issuedAt+300,deadline)&&
  a.expires>at+90&&deadline-issuedAt<=3600,'SESSION_EXPIRED')
 return a
}
async function arm(db,review,p,authorization,artifact,remote,clock=Date.now){
 const a=approve(review,p,authorization,Math.floor(clock()/1000))
 // The readback must be from the active deployment, not a local dry-run module.
 check(artifact.grant===a.id&&artifact.chain===a.chain&&artifact.expires===a.expires&&roles.every(k=>
  /^[0-9a-f]{64}$/.test(artifact.artifacts[k])&&remote[k]?.sha256===artifact.artifacts[k]&&
  remote[k].traffic===100&&remote[k].namespace===remote.coordinator.namespace)&&
  remote.coordinator.namespace===require('../networks.cjs').profile(p).namespace&&
  remote.witness.private===true&&remote.reconciler.private===true&&
  remote.coordinator.keyless===true&&remote.coordinator.bindingsVerified===true,'UNVERIFIED_DEPLOYMENT')
 await gate.breaker(db,a,clock())
 // Even competing requests cannot reuse a generation or reset an uncertain nonce.
 const sql=`UPDATE controls SET generation=?,grant_id=?,stopped=0
  WHERE market=? AND generation=? AND emergency_stop=0 AND stopped=1
  AND unixepoch()>=? AND unixepoch()+90<?
  AND NOT EXISTS (SELECT 1 FROM pair_attempts WHERE state!='FINALIZED'
   OR (market=? AND sequence=?) OR (day=unixepoch()/86400 AND signer IN (?,?)))
  AND NOT EXISTS (SELECT 1 FROM pair_audit WHERE grant_id=?)`
 const r=await db.prepare(sql).bind(a.generation,a.id,p.market,a.generation-1,review.issuedAt,a.expires,
  a.market,a.seq,p.witness,p.reconciler,a.id).run()
 check(r.success&&r.meta.changes===1,'ARM_DENIED')
 return {id:a.id,expires:a.expires,chain:a.chain,maximumWei:String(BigInt(a.limits.witness)+BigInt(a.limits.reconciler)),transactions:0}
}
async function stop(db,market){
 check(hash(market),'WRONG_MARKET')
 const r=await db.prepare('UPDATE controls SET stopped=1,emergency_stop=1 WHERE market=?').bind(market).run()
 check(r.success&&r.meta.changes===1,'STOP_NOT_CONFIRMED')
 const result=await db.prepare('SELECT stopped,emergency_stop FROM controls WHERE market=?').bind(market).first()
 check(result?.stopped===1&&result.emergency_stop===1,'STOP_NOT_CONFIRMED')
 return result
}
module.exports={arm,approve,stop}
