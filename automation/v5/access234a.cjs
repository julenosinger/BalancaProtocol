'use strict'
const {roles,checkGrant,authorize,ready,cancel,keys}=require('./mandate234a.cjs')
const {check}=require('./finality.cjs')
const E=require('./typed-ethers23.mjs')
const C=require('./private23.cjs')
const control='SELECT generation FROM release21 WHERE singleton=1 AND chain=? AND stopped=1 AND emergency_stop=0'
const guards="plan=? AND chain=? AND role IN ('coordinator','witness','reconciler','reporter','verifier')"
const live=' AND stopped=0 AND end_ms>?'
function access(db,p,cp,role,clock=Date.now){
 const key=[p.planHash,p.chain]
 const s=(q,...v)=>db.prepare(q).bind(...v)
 const store=C.store(db,p,role)
 // stopped=1 belongs to the unattended transaction engine. It stays stopped.
 // A changed safety generation invalidates even previously issued manual grants.
 async function status(){
  const now=clock()
  const x=await s('SELECT ('+control+') AS epoch,coalesce(max(generation),0) AS generation,'+
   "max(emergency_stop) AS breaker,max(CASE WHEN role='coordinator' AND stopped=0 AND end_ms>? THEN grant_id END) AS current,"+
   "max(CASE WHEN role='coordinator' AND stopped=0 AND end_ms>? THEN end_ms END) AS expires FROM v5_grant WHERE "+guards,
   p.chain,now,now,...key).first()
  check(x?.epoch>0&&!x.breaker,'EMERGENCY_STOP')
  if(x.current){
   const g=await s("SELECT * FROM v5_grant WHERE "+guards+" AND role='coordinator' AND grant_id=?",...key,x.current).first()
   check(g&&g.generation===x.generation&&g.stopped===0,'CHANGED_GRANT')
   checkGrant(p,g,cp,x.epoch)
  }
  return {epoch:x.epoch,generation:x.generation,active:!!x.current,grant:x.current||null,expires:x.expires||null}
 }
 async function get(){
  const row=await s('SELECT *,('+control+') AS epoch FROM v5_grant WHERE plan=? AND chain=? AND role=?',p.chain,...key,role).first()
  check(row,'OWNER_AUTHORIZATION_REQUIRED')
  check(row.epoch>0&&!row.emergency_stop,'EMERGENCY_STOP')
  check(row.stopped===0&&row.begin_ms<=clock()&&clock()<row.end_ms,'OWNER_AUTHORIZATION_REQUIRED')
  checkGrant(p,row,cp,row.epoch)
  return row
 }
 async function issue(input,read){
  check(role==='coordinator','DENIED')
  const st=await status()
  const v=authorize(p,cp,st,input,clock())
  const {g,request:r}=input
  const state=await read(v)
  ready(p,state,r,clock())
  authorize(p,cp,st,input,clock())
  const commands=[]
  // The first statement claims the next generation. All lanes and their exact
  // policies are committed by one D1 batch. A failed CAS violates NOT NULL and
  // rolls back the whole batch, including any earlier successful inserts.
  for(const k of roles(r.purpose)){
   const acquire=k==='coordinator'
    ? ' AND coalesce((SELECT max(generation) FROM v5_grant WHERE '+guards+'),0)=?'+
      ' AND NOT EXISTS(SELECT 1 FROM v5_grant WHERE '+guards+' AND (emergency_stop=1 OR (stopped=0 AND end_ms>?)))'
    : " AND EXISTS(SELECT 1 FROM v5_grant WHERE "+guards+" AND role='coordinator' AND grant_id=? AND generation=? AND stopped=0)"
   const params=k==='coordinator'?[...key,st.generation,...key,clock()]:[...key,g.grant_id,g.generation]
   commands.push(s('INSERT INTO v5_grant VALUES(?,?,?,CASE WHEN ('+control+')=?'+acquire+
    ' THEN ? ELSE NULL END,?,?,?,?,?,0,0) ON CONFLICT(plan,chain,role) DO UPDATE SET grant_id=excluded.grant_id,'+
    'begin_ms=excluded.begin_ms,end_ms=excluded.end_ms,generation=excluded.generation,finalized_hash=excluded.finalized_hash,'+
    'finalized_number=excluded.finalized_number,stopped=0 WHERE emergency_stop=0 AND generation<excluded.generation AND (stopped=1 OR end_ms<=?)',
    ...key,k,p.chain,st.epoch,...params,g.grant_id,g.begin_ms,g.end_ms,g.generation,g.finalized_hash,g.finalized_number,clock()))
   commands.push(s('INSERT INTO v5_policy VALUES(?,?,?,(SELECT grant_id FROM v5_grant WHERE plan=? AND chain=? AND role=? AND grant_id=? AND generation=? AND stopped=0 AND emergency_stop=0),?,?,?,?,?,?,?,?,?,?)',
    ...key,k,...key,k,g.grant_id,g.generation,r.purpose,r.trader,r.buy,r.size,r.max_in,r.min_out,r.nonce,r.sequence,r.revision,r.signature))
  }
  const batch=await db.batch(commands).catch(()=>{throw Error('ACTIVATION_CONFLICT')})
  check(batch.every(t=>t.meta.changes===1),'ACTIVATION_CONFLICT')
  return status()
 }
 async function revoke(input){
  check(role==='coordinator'&&keys(input,'grant signature'),'DENIED')
  const st=await status(),m=cancel(p,st)
  check(st.grant===input.grant&&E.verifyTypedData(m.domain,m.types,m.value,input.signature)===p.roles.treasury,'TREASURY_REQUIRED')
  const result=await s('UPDATE v5_grant SET stopped=1,generation=generation+1 WHERE '+guards+' AND grant_id=? AND generation=?'+live,
   ...key,st.grant,st.generation,clock()).run()
  check(result.meta.changes>=3,'CHANGED_GRANT')
  return status()
 }
 return {...store,get,status,issue,revoke}
}
module.exports={access}
