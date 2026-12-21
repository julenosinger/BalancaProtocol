'use strict'
// Shared policy for a separately released, single-use pair. There is no HTTP activation path.
const C=require('../chain.cjs')
const {check,postRotation}=require('../config.cjs')
const {profile}=require('../networks.cjs')
const P=require('../../vault/positions.cjs')
const rotation='0x0295987e535f876fe420ae9babcbdecc314c627bf761d018a575ad4460b61356'
const blockHash='0xd267c8dd2daa5a6f17c9305530a9985118d44ea827832286d9466fd4543a721b'
const ceiling=60000000000000n,price=120000000n
function scope(grant,p){
 const {id,...body}=grant
 const methods=require('../policy.cjs').selectors
 check(grant.purpose==='Balança.V4.ObservationOnly.Once.v1'&&grant.methods?.witness===methods.witness&&
  grant.methods.reconciler===methods.reconciler&&Object.keys(grant.methods).length===2,'INVALID_INTENT')
 check(id===P.digest(body)&&grant.profileHash===P.digest(p)&&C.hash(id)&&C.hash(grant.rotation)&&C.hash(grant.rotationHash)&&
  grant.chain===p.chain&&grant.hyper===profile(p).hyper.chain&&grant.perRole===1&&
  Number.isSafeInteger(grant.generation)&&grant.generation>=2&&Number.isSafeInteger(grant.expires)&&
  grant.expires>0&&grant.gasCeiling===String(p.gasCeiling)&&grant.maxPrice&&BigInt(grant.maxPrice)>0n,'INVALID_GRANT')
 for(const k of ['witness','reconciler','account','mandate','amm','market','guardian','operator'])
  check(grant[k]===p[k],'WRONG_TARGET')
 check(/^\d+$/.test(grant.seq)&&BigInt(grant.seq)>0n&&/^\d+$/.test(grant.revision)&&/^\d+$/.test(grant.epoch),'INVALID_GRANT')
 check(BigInt(p.operator)===0n&&p.witness!==p.guardian&&p.witness!==p.reconciler,'ROLE_COLLISION')
 for(const k of ['witness','reconciler'])check(BigInt(grant.limits[k])>0n&&BigInt(grant.limits[k])<=p.gasCeiling*BigInt(grant.maxPrice),'SESSION_BUDGET')
 if(p.chain===99801){
  check(p===postRotation&&grant.rotation===rotation&&grant.rotationHash===blockHash&&
   BigInt(grant.block)===37511787n&&grant.seq==='3'&&grant.epoch==='1'&&grant.revision==='7','ROTATION_PROOF')
  check(p.gasCeiling<=500000n&&BigInt(grant.maxPrice)<=price&&
   ['witness','reconciler'].every(r=>BigInt(grant.limits[r])<=ceiling),'SESSION_BUDGET')
 }
 return id
}
function environment(env,p,a,role){
 const {network}=profile(p)
 scope(a,p)
 const expected={CHAIN_ID:String(p.chain),AMM_ADDRESS:p.amm,HEDGE_MANDATE_ADDRESS:p.mandate,
  DEDICATED_ACCOUNT:p.account,MARKET_ID:p.market,GAS_CEILING:String(p.gasCeiling),
  ENVIRONMENT:'elysium-'+network.env+'-once',AUTO_HEDGE_ENABLED:'false',
  AUTOMATION_ENABLED:'true',DRY_RUN:'false',MAX_DAILY_WRITES:'1'}
 check(Object.entries(expected).every(([k,v])=>env[k]===v),'WRONG_ENVIRONMENT')
 const key=role&&role.toUpperCase()+'_PRIVATE_KEY'
 const fields=Object.keys(env)
 const extra=role?['DB',key]:['DB','CYCLES','WITNESS','RECONCILER',network.env==='mainnet'?'ALCHEMY_MAINNET_API_KEY':'ALCHEMY_API_KEY']
 // The existing testnet monitor already owns both provider bindings. Never select the other key.
 check(fields.every(k=>Object.hasOwn(expected,k)||extra.includes(k)||!role&&p.chain===99801&&k==='ALCHEMY_MAINNET_API_KEY')&&extra.every(k=>fields.includes(k)),'UNEXPECTED_SECRET')
 return key
}
// The latest entry of each lane is decisive. An older success cannot cover an open breaker.
async function breaker(db,a,now=Date.now()){
 const last=async condition=>db.prepare("SELECT status,finished,details FROM cycles WHERE market=? AND slot"+condition+" ORDER BY finished DESC LIMIT 1").bind(a.market).first()
 const [direct,paired]=await Promise.all([last('>=0'),last('<0')])
 for(const row of [direct,paired])check(row?.status==='SIMULATED'&&Number.isSafeInteger(row.finished)&&
  row.finished<=now&&now-row.finished<=900000,'CIRCUIT_OPEN')
 const d=JSON.parse(direct.details),v=JSON.parse(paired.details).evidence
 check(d.breaker==='CLOSED'&&v?.witness?.matched===true&&v.reconciler?.matched===true&&v.paused===true&&
  v.sequence===String(BigInt(a.seq)-1n)&&!v.blocked&&!v.error,'CIRCUIT_OPEN')
}
async function control(db,a){
 await breaker(db,a)
 const c=await db.prepare('SELECT stopped,emergency_stop,generation,grant_id AS "grant" FROM controls WHERE market=?').bind(a.market).first()
 check(c?.stopped===0&&c.emergency_stop===0&&c.generation===a.generation&&c.grant===a.id,'EMERGENCY_STOP')
 return c
}
// This can reject a start. A small current lag alone never guarantees a future finalization.
async function anchor(call,a,p,now,first){
 const [id,block,final,head]=await Promise.all([call('eth_chainId'),call('eth_getBlockByNumber',[a.block,false]),
  call('eth_getBlockByNumber',['finalized',false]),C.head(call,p)])
 check(C.quantity(id)===BigInt(p.chain)&&block?.number===a.block&&block.hash===a.rotationHash&&
  block.transactions.includes(a.rotation)&&C.hash(final.hash)&&C.quantity(final.number)>=C.quantity(block.number)&&
  C.quantity(final.number)<=C.quantity(head.number),'ROTATION_REORG')
 await Promise.all([C.canonical(call,final),C.canonical(call,head)])
 const lag=Number(C.quantity(head.timestamp)-C.quantity(final.timestamp))
 check(lag>=0&&a.expires>now&&a.expires-now<=300,'SESSION_EXPIRED')
 if(first)check(lag+90<a.expires-now,'FINALITY_WINDOW')
 return lag
}
async function entry(db,a,role){
 return db.prepare('SELECT role, grant_id AS "grant", tx, nonce, calldata_hash AS calldataHash, state, cost, until_at AS "until" FROM pair_attempts WHERE market=? AND sequence=? AND role=?').bind(a.market,a.seq,role).first()
}
async function checkpoint(db,a,r){
 check(r.grant===a.id&&['witness','reconciler'].includes(r.role)&&BigInt(r.cost)>0n&&BigInt(r.cost)<=BigInt(a.limits[r.role])&&
  C.hash(r.calldataHash)&&/^(0|[1-9]\d*)$/.test(r.nonce)&&Number.isSafeInteger(r.until)&&
  (r.state==='RESERVED'&&!r.tx||r.state==='RECOVERY_REQUIRED'&&C.hash(r.tx)),'RECORD_MISMATCH')
 const allowed='SELECT 1 FROM controls WHERE market=? AND stopped=0 AND emergency_stop=0 AND generation=? AND grant_id=? AND unixepoch()>=? AND unixepoch()<?'
 const tail=[a.market,a.generation,a.id,a.expires-300,a.expires]
 const result=r.state==='RESERVED'?
  await db.prepare('INSERT OR IGNORE INTO pair_attempts(market,sequence,role,signer,grant_id,nonce,calldata_hash,cost,until_at,state,day) SELECT ?,?,?,?,?,?,?,?,?,?,unixepoch()/86400 WHERE EXISTS ('+allowed+')')
   .bind(a.market,a.seq,r.role,a[r.role],a.id,r.nonce,r.calldataHash,r.cost,r.until,r.state,...tail).run():
  await db.prepare("UPDATE pair_attempts SET tx=?,state='RECOVERY_REQUIRED' WHERE grant_id=? AND role=? AND state='RESERVED' AND tx IS NULL AND nonce=? AND calldata_hash=? AND cost=? AND until_at=? AND EXISTS ("+allowed+")")
   .bind(r.tx,a.id,r.role,r.nonce,r.calldataHash,r.cost,r.until,...tail).run()
 check(result.success&&result.meta.changes===1,'SLOT_SPENT')
}
module.exports={breaker,control,environment,entry,checkpoint,scope,anchor,rotation,blockHash,price,ceiling}
