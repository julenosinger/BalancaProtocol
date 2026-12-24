'use strict'
const {check,hash}=require('./finality.cjs')
// SQLite serializes the conditional UPSERT. The canonical chain clock AND the local
// clock must be beyond the prior EVM deadline (inclusive) to rotate the slot.
function leases(db,p,role,clock=Date.now){
 const query='plan=? AND chain=? AND role=?',params=[p.planHash,p.chain,role]
 const first=(sql,values)=>db.prepare(sql).bind(...values).first()
 const lookup=scope=>first('SELECT * FROM v5_lease WHERE scope=?',[scope])
 const policy=id=>first('SELECT * FROM v5_policy WHERE '+query+' AND grant_id=?',[...params,id])
 async function reserve(scope,id,digest,{deadline,blockTime,generation,evidence}){
  const at=clock()
  check(hash(id)&&hash(digest)&&hash(evidence)&&Number.isSafeInteger(generation)&&
   Number.isSafeInteger(deadline)&&deadline>at+1500&&deadline<=at+30000&&Number.isSafeInteger(blockTime)&&
   blockTime<=at+1500&&at-blockTime<15000&&deadline>blockTime,'EXPIRED')
  const sql='INSERT INTO v5_lease(scope,grant_id,generation,digest,evidence,deadline,reserved_at) '+
   'SELECT ?,grant_id,generation,?,?,?,? FROM v5_grant WHERE '+query+
   ' AND grant_id=? AND generation=? AND stopped=0 AND emergency_stop=0 AND begin_ms<=? AND end_ms>=? '+
   'AND NOT EXISTS(SELECT 1 FROM v5_used WHERE scope=?) '+
   'ON CONFLICT(scope) DO UPDATE SET grant_id=excluded.grant_id,generation=excluded.generation,'+
   'digest=excluded.digest,evidence=excluded.evidence,deadline=excluded.deadline,reserved_at=excluded.reserved_at '+
   'WHERE v5_lease.deadline<? AND (v5_lease.grant_id<>excluded.grant_id OR v5_lease.generation<=excluded.generation)'
  const result=await db.prepare(sql).bind(scope,digest,evidence,deadline,at,...params,id,generation,at,deadline,scope,Math.min(at,blockTime)).run()
  if(result.meta.changes===1)return true
  // A lost reply can only reproduce the identical deterministic signature.
  const row=await first('SELECT l.* FROM v5_lease l JOIN v5_grant g ON g.grant_id=l.grant_id AND g.generation=l.generation '+
    'WHERE l.scope=? AND '+query+' AND stopped=0 AND emergency_stop=0 AND begin_ms<=? AND end_ms>=?',[scope,...params,clock(),deadline])
  return !!row&&row.grant_id===id&&row.generation===generation&&row.digest===digest&&row.evidence===evidence&&row.deadline===deadline
 }
 async function record(permit,evidence){
  // One independent fetch. A restarted invocation can prove what this role
  // actually saw, without relying on a coordinator-supplied digest alone.
  check(hash(permit)&&hash(evidence),'INVALID_READING')
  const key=[p.chain,p.planHash,role,permit,evidence].join('/')
  await db.prepare('INSERT OR IGNORE INTO v5_reading VALUES(?,?,?)').bind(key,evidence,clock()+15000).run()
 }
 async function seen(permit,evidence,lane=role){
  const key=[p.chain,p.planHash,lane,permit,evidence].join('/')
  const row=await first('SELECT evidence FROM v5_reading WHERE scope=? AND expires>?',[key,clock()])
  return row?.evidence===evidence
 }
 return {lookup,reserve,policy,record,seen}
}
module.exports={leases}
