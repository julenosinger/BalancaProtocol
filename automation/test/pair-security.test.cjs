'use strict'
// Disposable in-memory D1 equivalent. All examples below are policy fixtures.
const test=require('node:test'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite'),fs=require('node:fs')
const {vars,postRotation:p}=require('../config.cjs')
const gate=require('../controlled/activation.cjs'),driver=require('../controlled/driver.cjs')
const {selectors}=require('../policy.cjs'),{digest}=require('../../vault/positions.cjs')
const {decision}=require('../audit/window.cjs')
const prices=require('../controlled/prices.cjs')
function grant(patch={}){
 const body={purpose:'Balança.V4.ObservationOnly.Once.v1',methods:selectors,
  ...Object.fromEntries(['amm','mandate','account','market','witness','reconciler','operator','guardian','hyper','chain'].map(k=>[k,p[k]])),
  rotation:gate.rotation,rotationHash:gate.blockHash,block:'0x23c626b',profileHash:digest(p),perRole:1,epoch:'1',seq:'3',revision:'7',
  expires:Math.floor(Date.now()/1000)+295,generation:2,gasCeiling:String(p.gasCeiling),
  maxPrice:String(gate.price),limits:{witness:String(gate.ceiling),reconciler:String(gate.ceiling)},...patch}
 return {...body,id:digest(body)}
}
function store(a){
 const sql=new DatabaseSync(':memory:')
 for(const file of ['schema.sql','controlled/pair.sql'])sql.exec(fs.readFileSync(__dirname+'/../'+file,'utf8'))
 const db={prepare:s=>({bind:(...args)=>({
  first:()=>sql.prepare(s).get(...args),run:()=>({success:true,meta:sql.prepare(s).run(...args)})})})}
 const enable=()=>sql.prepare('UPDATE controls SET grant_id=?,generation=?,stopped=0 WHERE market=?').run(a.id,a.generation,a.market)
 const lane=(slot,details,status='SIMULATED',at=Date.now())=>sql.prepare('INSERT INTO cycles VALUES(?,?,?,?,?)').run(a.market,slot,at,status,JSON.stringify(details))
 lane(1,{breaker:'CLOSED'})
 lane(-1,{evidence:{witness:{matched:true},reconciler:{matched:true},sequence:'2',paused:true}})
 return {db,sql,enable,lane}
}
function entry(a,patch={}){
 return {role:'witness',grant:a.id,state:'RESERVED',cost:'1000',nonce:'0',calldataHash:digest('fixture'),until:a.expires,...patch}
}
test('release binds both methods, rotation receipt, cap, identity and unique next sequence',()=>{
 const a=grant()
 assert.equal(gate.scope(a,p),a.id)
 for(const x of [{rotation:p.market},{rotationHash:p.market},{witness:p.guardian},{chain:99901},{seq:'2'},{epoch:'2'},
  {perRole:2},{methods:{...selectors,witness:'0x7ac45a13'}},{maxPrice:String(gate.price+1n)},{gasCeiling:'500001'},
  {limits:{witness:'1',reconciler:String(gate.ceiling+1n)}},{profileHash:p.market}])assert.throws(()=>gate.scope(grant(x),p))
})
test('read-only variables and a foreign signer binding cannot activate a private Worker',()=>{
 const a=grant(),env={...vars,DB:{},WITNESS_PRIVATE_KEY:'fixture',ENVIRONMENT:'elysium-testnet-once',
  MAX_DAILY_WRITES:'1',AUTOMATION_ENABLED:'true',DRY_RUN:'false'}
 assert.equal(gate.environment(env,p,a,'witness'),'WITNESS_PRIVATE_KEY')
 for(const f of [vars,{RECONCILER_PRIVATE_KEY:'never'},{ALCHEMY_API_KEY:'never'},{AUTO_HEDGE_ENABLED:'true'},
  {DRY_RUN:'true'},{CHAIN_ID:'99901'},{GAS_CEILING:'600000'},{MAX_DAILY_WRITES:'2'}])
  assert.throws(()=>gate.environment({...env,...f},p,a,'witness'))
 assert.throws(()=>gate.environment(env,p,a))
})
test('grant migration retains stop and requires a closed breaker on both latest lanes',async()=>{
 const a=grant(),{db,enable,lane,sql}=store(a)
 assert.equal(sql.prepare('SELECT stopped FROM controls_readonly_v1').get().stopped,1)
 await assert.rejects(gate.control(db,a),/EMERGENCY_STOP/)
 enable();await gate.control(db,a)
 await assert.rejects(gate.breaker(db,a,Date.now()+900100),/CIRCUIT_OPEN/)
 lane(2,{breaker:'OPEN'},'ERROR',Date.now()+1)
 await assert.rejects(gate.breaker(db,a,Date.now()+10),/CIRCUIT_OPEN/)
 const branch=store(a);branch.enable()
 branch.lane(-2,{evidence:{blocked:'DIVERGENT_PRICE'}},'BLOCKED',Date.now()+1)
 await assert.rejects(gate.breaker(branch.db,a,Date.now()+10),/CIRCUIT_OPEN/)
})
test('one competing reservation wins, a signed hash is immutable and an emergency stops commit',async()=>{
 const a=grant(),{db,enable,sql}=store(a),r=entry(a)
 await assert.rejects(gate.checkpoint(db,a,r),/SLOT_SPENT/)
 enable()
 const attempts=await Promise.allSettled([1,2,3].map(()=>gate.checkpoint(db,a,r)))
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1)
 const sent={...r,state:'RECOVERY_REQUIRED',tx:digest('signed-local')}
 await assert.rejects(gate.checkpoint(db,a,{...sent,cost:'999'}),/SLOT_SPENT/)
 sql.exec('UPDATE controls SET emergency_stop=1')
 await assert.rejects(gate.checkpoint(db,a,sent),/SLOT_SPENT/)
 assert.equal((await gate.entry(db,a,'witness')).tx,null)
 sql.exec('UPDATE controls SET emergency_stop=0')
 await gate.checkpoint(db,a,sent)
 await assert.rejects(gate.checkpoint(db,a,{...sent,tx:digest('other')}),/SLOT_SPENT/)
 assert.equal((await gate.entry(db,a,'witness')).tx,sent.tx)
})
test('stopped grants, expired approvals, daily and nonce ceilings survive a new generation',async()=>{
 const a=grant(),{db,enable,sql}=store(a)
 enable();await gate.checkpoint(db,a,entry(a))
 for(const x of [{seq:'4',generation:3},{seq:'5',generation:4,expires:100}]){
  const next=grant(x)
  sql.prepare('UPDATE controls SET generation=?,grant_id=?').run(next.generation,next.id)
  for(const nonce of ['0','1'])await assert.rejects(gate.checkpoint(db,next,entry(next,{nonce})),/SLOT_SPENT/)
 }
 await assert.rejects(gate.control(db,a),/EMERGENCY_STOP/)
})
test('worker restart with reserved nonce and missing hash never requests another signature',async()=>{
 const a=grant(),{db,enable}=store(a)
 enable();await gate.checkpoint(db,a,entry(a))
 let attempts=0
 await assert.rejects(driver.progress(db,a,p,null,()=>attempts++),/UNCERTAIN/)
 assert.equal(attempts,0)
})
test('a late or unresolved receipt only permits receipt recovery even after the deadline',async()=>{
 const a=grant(),{db,enable}=store(a)
 const r=entry(a)
 enable();await gate.checkpoint(db,a,r)
 await gate.checkpoint(db,a,{...r,state:'RECOVERY_REQUIRED',tx:digest('submitted')})
 const rpc=async m=>m==='eth_chainId'?'0x185d9':null
 let calls=0
 const x=await driver.progress(db,a,p,rpc,()=>calls++,()=>a.expires*1000+1)
 assert.equal(x.state,'RECOVERY_REQUIRED');assert.equal(calls,0)
})
test('Info and L1Read guard checks both pairs and cross-source scale, time, lag and fee',()=>{
 const now=Date.now(),b={timestamp:'0x'+Math.floor(now/1000).toString(16)}
 const info={started:now,received:now,mark:100n*10n**18n,oracle:100n*10n**18n,index:135}
 const external={anchor:b,index:135,mark:1000000n,oracle:1000000n}
 const x={head:b,errors:[],fresh:true,info,external,lag:209,gasPrice:gate.price}
 assert.equal(decision(x),null)
 assert.equal(decision(x,299),'FINALITY_WINDOW')
 assert.equal(decision({...x,lag:210}),'FINALITY_WINDOW')
 assert.equal(decision({...x,gasPrice:gate.price+1n}),'SESSION_BUDGET')
 assert.equal(decision({...x,errors:['RPC_THROTTLED']}),'RPC_THROTTLED')
 assert.equal(decision({...x,info:{...info,started:now-16000}}),'STALE_OBSERVATION')
 for(const changes of [{mark:1020000n},{oracle:1040000n},{mark:1100000n,oracle:1100000n}])
  assert.equal(decision({...x,external:{...external,...changes}}),'DIVERGENT_PRICE')
 assert.throws(()=>prices.agree(info,{...external,index:159}),/INVALID_PRICE/)
})
test('time budget rejects a stale finalized head and an unexpected rotation anchor',async()=>{
 const a=grant(),now=Math.floor(Date.now()/1000)
 const call=(lag,hash)=>async(method,[tag]=[])=>{
  if(method==='eth_chainId')return '0x'+p.chain.toString(16)
  if(tag===a.block)return {number:a.block,hash,transactions:[a.rotation]}
  const head=tag==='latest'||tag==='0x23c7000'
  return {number:head?'0x23c7000':'0x23c6fff',hash:p.market,timestamp:'0x'+(head?now:now-lag).toString(16)}
 }
 assert.equal(await gate.anchor(call(2,a.rotationHash),a,p,now,true),2)
 await assert.rejects(gate.anchor(call(290,a.rotationHash),a,p,now,true),/FINALITY_WINDOW/)
 await assert.rejects(gate.anchor(call(1,p.market),a,p,now,true),/ROTATION_REORG/)
})

function approvals(){
 const a=grant(),issuedAt=Math.floor(Date.now()/1000),deadline=a.expires
 const review={grant:a,issuedAt,deadline,blocked:null,screen:true}
 const owner={id:a.id,deadline,chain:p.chain,onePair:true,renewal:false,resend:false,value:'0'}
 const names=['coordinator','witness','reconciler'],artifacts={},remote={}
 for(const name of names){
  artifacts[name]=require('node:crypto').createHash('sha256').update(name).digest('hex')
  remote[name]={sha256:artifacts[name],namespace:require('../networks.cjs').profile(p).namespace,
   traffic:100,...(name==='coordinator'?{keyless:true,bindingsVerified:true}:{private:true})}
 }
 return {a,review,owner,artifact:{grant:a.id,expires:a.expires,chain:p.chain,artifacts},remote}
}
test('a blocked, expired, extended or altered review cannot authorize any attempt',()=>{
 const {approve}=require('../controlled/authorize.cjs')
 const {review,owner,a}=approvals()
 const now=review.issuedAt
 assert.equal(approve(review,p,owner,now).id,a.id)
 for(const change of [{id:p.market},{deadline:owner.deadline+1},{value:'1'},{renewal:true},{resend:true},{chain:99901}])
  assert.throws(()=>approve(review,p,{...owner,...change},now),/LOCKED/)
 for(const change of [{blocked:'DIVERGENT_PRICE'},{screen:false},{issuedAt:now-10}])
  assert.throws(()=>approve({...review,...change},p,owner,now))
 assert.throws(()=>approve(review,p,owner,a.expires-90),/EXPIRED/)
})
test('arming compares the actual release namespace and artifact digests and cannot undo stop',async()=>{
 const {arm,stop}=require('../controlled/authorize.cjs')
 const {review,owner,a,artifact,remote}=approvals()
 const {db}=store(a)
 for(const change of [{private:false},{sha256:'0'.repeat(64)},{namespace:'mainnet'},{traffic:50}]){
  await assert.rejects(arm(db,review,p,owner,artifact,{...remote,witness:{...remote.witness,...change}}),/UNVERIFIED_DEPLOYMENT/)
 }
 const result=await arm(db,review,p,owner,artifact,remote)
 assert.equal(result.transactions,0)
 assert.equal(result.maximumWei,'120000000000000')
 await assert.rejects(arm(db,review,p,owner,artifact,remote),/ARM_DENIED/)
 await stop(db,p.market)
 await assert.rejects(gate.control(db,a),/EMERGENCY_STOP/)
 await assert.rejects(arm(db,review,p,owner,artifact,remote),/ARM_DENIED/)
})
