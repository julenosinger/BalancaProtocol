'use strict'
// A Treasury policy permits *market observations* for a bounded sequence range.
// It cannot be used as an order, allowance, account mandate or user signature.
const E=require('./typed-ethers23.mjs')
const {check,hash,fresh}=require('./finality.cjs')
const {keys}=require('./mandate234a.cjs')
const domain=p=>({name:'Balanca.PublicTrading',version:'5',chainId:p.chain,verifyingContract:p.amm})
const types={PublicSwapProofs:['bytes32 plan','address proofs','address mandate','bytes32 checkpoint',
 'uint64 height','uint64 safetyEpoch','uint64 serial','uint256 roleEpoch','uint256 firstSequence',
 'uint256 lastSequence','uint128 maxSize','uint64 begin','uint64 end'].map(f=>{
  const [type,name]=f.split(' ');return {name,type}
 })}
const uint=x=>typeof x==='string'&&/^[1-9][0-9]{0,76}$/.test(x)
const digest=m=>E.TypedDataEncoder.hash(m.domain,m.types,m.value)
function message(p,cp,value){
 const v=value
 check(keys(v,types.PublicSwapProofs.map(f=>f.name).join(' '))&&v.plan===p.planHash&&v.proofs===p.proofs&&
  v.mandate===p.mandate&&hash(cp.hash)&&v.checkpoint===cp.hash&&v.height===cp.height,'WRONG_RELEASE')
 check([v.safetyEpoch,v.serial,v.begin,v.end].every(n=>Number.isSafeInteger(n)&&n>0)&&v.end>v.begin&&
  v.end-v.begin<=86400000&&[v.roleEpoch,v.firstSequence,v.lastSequence,v.maxSize].every(uint),'INVALID_REQUEST')
 const count=BigInt(v.lastSequence)-BigInt(v.firstSequence)+1n
 check(count>0n&&BigInt(v.maxSize)<=BigInt(p.limits.maxSize)&&count*BigInt(v.maxSize)<=BigInt(p.limits.dailyVolumeLimit),'SIZE_LIMIT')
 return {domain:domain(p),types,value}
}
function draft(p,cp,h,state,size,count,seconds,now=Date.now()){
 const first=BigInt(state.sequence)+1n
 check(Number.isSafeInteger(count)&&count>0&&Number.isSafeInteger(seconds)&&seconds>0,'INVALID_REQUEST')
 return message(p,cp,{plan:p.planHash,proofs:p.proofs,mandate:p.mandate,checkpoint:cp.hash,height:cp.height,
  safetyEpoch:h.epoch,serial:h.serial+1,roleEpoch:String(state.roleEpoch),firstSequence:String(first),lastSequence:String(first+BigInt(count)-1n),
  maxSize:String(size),begin:now,end:now+seconds*1000})
}
function cancel(p,h){
 check(h.enabled&&hash(h.id),'NO_ACTIVE_PERMIT')
 return {domain:domain(p),types:{StopPublicProofs:[{type:'bytes32',name:'plan'},{type:'bytes32',name:'grant'},{type:'uint64',name:'serial'}]},
  value:{plan:p.planHash,grant:h.id,serial:h.serial}}
}
function restart(p,h){
 check(!h.enabled&&h.continuous&&hash(h.id),'ACTIVATION_CONFLICT')
 return {domain:{name:'Balanca.PublicTrading',version:'5',chainId:p.chain,verifyingContract:p.amm},
  types:{ResumePublicProofs:[{type:'bytes32',name:'plan'},{type:'bytes32',name:'stoppedService'},
   {type:'uint64',name:'serial'},{type:'uint64',name:'safetyEpoch'}]},
  value:{plan:p.planHash,stoppedService:h.id,serial:h.serial,safetyEpoch:h.epoch}}
}
function verify(p,m,sig){
 let who
 try{if(/^0x[a-f0-9]{130}$/i.test(sig))who=E.verifyTypedData(m.domain,m.types,m.value,sig)}catch{}
 check(who===p.roles.treasury,'TREASURY_REQUIRED')
 return digest(m)
}
function live(p,doc,now,epoch){
 const v=doc.value
 check(v.safetyEpoch===epoch&&v.begin<=now&&now+1500<v.end,'STOP_OR_EXPIRED')
 return v
}
function authorize(p,cp,doc,epoch,now){
 check(keys(doc,'value signature'),'INVALID_REQUEST')
 const m=message(p,cp,doc.value)
 return {grant:verify(p,m,doc.signature),...live(p,doc,now,epoch)}
}
function scope(p,a,request){
 const {trader,buy,size,nonce,revision,sequence}=request
 check(request.purpose==='SWAP_ATOMIC'&&typeof buy==='boolean'&&trader===E.getAddress(trader)&&trader!==E.ZeroAddress&&
  request.publicGrant===a.grant&&uint(size)&&BigInt(size)<=BigInt(a.maxSize)&&uint(sequence)&&uint(revision)&&
  typeof nonce==='string'&&/^(0|[1-9][0-9]{0,76})$/.test(nonce),'SCOPE')
 if(!a.continuous)check(BigInt(sequence)>=BigInt(a.firstSequence)&&BigInt(sequence)<=BigInt(a.lastSequence),'SEQUENCE_LIMIT')
 // The generated order is narrowed to the exact input/output in derive().
 // Each member recomputes it from the live feed and the pinned risk limits.
 return {plan:p.planHash,grant:a.grant,generation:a.serial,publicGrant:a.grant,roleEpoch:a.roleEpoch,
  ...(a.continuous?{continuous:true}:{begin:a.begin,end:a.end}),purpose:'SWAP_ATOMIC',trader,buy,size,nonce,revision,sequence,
  minOut:buy?size:'1',maxIn:buy?String((1n<<128n)-1n):size}
}
function desk(db,p,cp,clock=Date.now){
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 const ids=[p.planHash,p.chain]
 const guard='SELECT generation FROM release21 WHERE singleton=1 AND chain=? AND stopped=1 AND emergency_stop=0 '+
  'AND NOT EXISTS(SELECT 1 FROM v5_grant WHERE plan=? AND chain=? AND emergency_stop<>0)'
 const read=async()=>{
  const row=await sql('SELECT ('+guard+') AS epoch,v.* FROM (SELECT 1) LEFT JOIN v5_market_policy v ON v.plan=? AND v.chain=?',
   p.chain,...ids,...ids).first()
  check(row?.epoch>0,'EMERGENCY_STOP')
  return row
 }
 async function active(row){
  check(row&&row.revoked===0&&row.end_ms>clock(),'OWNER_AUTHORIZATION_REQUIRED')
  const a=authorize(p,cp,JSON.parse(row.document),row.epoch,clock())
  check(row.serial===a.serial&&row.grant_id===a.grant&&row.end_ms===a.end,'SCOPE_CHANGED')
  return a
 }
 async function status(){
  const row=await read(),base={epoch:row.epoch,serial:row.serial||0,enabled:false}
  if(!row.serial||row.revoked||row.end_ms<=clock()+1500||JSON.parse(row.document).value.safetyEpoch!==row.epoch)return base
  const a=await active(row)
  return {...base,enabled:true,id:a.grant,expires:a.end,firstSequence:a.firstSequence,lastSequence:a.lastSequence,maxSize:a.maxSize,roleEpoch:a.roleEpoch}
 }
 async function manage(action,data,load){
  const h=await status()
  if(action==='closePublic'){
   const m=cancel(p,h)
   check(keys(data,'signature'),'INVALID_REQUEST')
   verify(p,m,data.signature)
   const r=await sql('UPDATE v5_market_policy SET revoked=1 WHERE plan=? AND chain=? AND serial=? AND grant_id=? AND revoked=0',
    ...ids,h.serial,h.id).run()
   check(r.meta.changes===1,'ACTIVATION_CONFLICT')
  }else{
   check(action==='openPublic'&&!h.enabled,'AUTHORIZATION_CONFLICT')
   const a=authorize(p,cp,data,h.epoch,clock())
   check(a.serial===h.serial+1,'AUTHORIZATION_CONFLICT')
   const s=await load()
   fresh(s.block,clock())
   check(s.verified&&s.planHash===p.planHash&&s.treasury===p.roles.treasury&&
    s.roleEpoch===s.epoch&&String(s.roleEpoch)===a.roleEpoch&&String(s.sequence+1n)===a.firstSequence,'STATE_CHANGED')
   check(!s.paused,'MARKET_PAUSED')
   live(p,data,clock(),h.epoch)
   const r=await sql('INSERT INTO v5_market_policy SELECT ?,?,?,?,?,?,0 WHERE ('+guard+')=? '+
    'ON CONFLICT(plan,chain) DO UPDATE SET serial=excluded.serial,grant_id=excluded.grant_id,document=excluded.document,end_ms=excluded.end_ms,revoked=0 '+
    'WHERE v5_market_policy.serial=excluded.serial-1 AND (v5_market_policy.revoked=1 OR v5_market_policy.end_ms<=? OR '+
    "json_extract(v5_market_policy.document,'$.value.safetyEpoch')<>?)",...ids,a.serial,a.grant,JSON.stringify(data),a.end,
    p.chain,...ids,h.epoch,clock(),h.epoch).run()
   check(r.meta.changes===1,'ACTIVATION_CONFLICT')
  }
  return status()
 }
 const current=async()=>active(await read())
 async function permit(req){
  const a=await current()
  return {g:{grant_id:a.grant,role:null,finalized_hash:cp.hash,finalized_number:'0x'+cp.height.toString(16)},v:scope(p,a,req)}
 }
 async function reserve(key,id,digest,{deadline,blockTime,generation,evidence}){
  const now=clock(),a=await current()
  check(a.grant===id&&a.serial===generation&&hash(digest)&&hash(evidence)&&Number.isSafeInteger(deadline)&&
   deadline>now+1500&&deadline<=Math.min(a.end,now+30000)&&Number.isSafeInteger(blockTime)&&
   blockTime<=now+1500&&now-blockTime<15000&&deadline>blockTime,'EXPIRED')
  const r=await sql('INSERT INTO v5_lease SELECT ?,grant_id,serial,?,?,?,? FROM v5_market_policy '+
   'WHERE plan=? AND chain=? AND grant_id=? AND serial=? AND revoked=0 AND end_ms>=? AND ('+guard+')=? '+
   'AND NOT EXISTS(SELECT 1 FROM v5_used WHERE scope=?) ON CONFLICT(scope) DO UPDATE SET grant_id=excluded.grant_id,'+
   'generation=excluded.generation,digest=excluded.digest,evidence=excluded.evidence,deadline=excluded.deadline,reserved_at=excluded.reserved_at '+
   'WHERE v5_lease.deadline<? OR (v5_lease.grant_id=excluded.grant_id AND v5_lease.digest=excluded.digest '+
   'AND v5_lease.evidence=excluded.evidence AND v5_lease.deadline=excluded.deadline)',
   key,digest,evidence,deadline,now,...ids,id,generation,deadline,p.chain,...ids,a.safetyEpoch,key,Math.min(now,blockTime)).run()
  return r.meta.changes===1
 }
 return {status,manage,permit,current,reserve}
}
module.exports={restart,verify,message,digest,draft,cancel,authorize,scope,desk}
