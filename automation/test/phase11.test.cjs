'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const e=require('../../vault/node_modules/ethers')
const {pins:p,vars,reason}=require('../config.cjs'),C=require('../chain.cjs')
const A=require('../rotation.cjs'),S=require('../machine.cjs'),I=require('../key-preflight.cjs')
const {feeBudget,open}=require('./local-session.cjs')
const {grouped}=require('../group.cjs')
const P=require('../../vault/positions.cjs')
const old=()=>({...p,epoch:1n,roleEpoch:1n,maxOrder:A.cap,expiry:A.expiry,paused:true,first:{evidence:e.ZeroHash},
 active:e.ZeroHash,pending:0n,attestation:e.ZeroHash,block:{timestamp:1700000000n}})
test('Treasury review is strictly pinned to two ordered arguments and zero value',()=>{
 const x=A.request(old(),A.nominated)
 assert.deepEqual(x.decoded,[p.reconciler,A.nominated])
 assert.equal(x.transaction.from,p.treasury);assert.equal(x.transaction.to,p.mandate)
 assert.equal(x.transaction.value,'0x0')
 assert.equal(x.calldataHash,'0x033cc25e00f0392712b1e77db53c051e14a121a484a8999421c4c9a39bc26eca')
})
test('Witness may not collide with any privileged address, asset, null or foreign nominee',()=>{
 for(const address of [...Object.values(p),e.ZeroAddress,'0x1234',e.Wallet.createRandom().address])assert.throws(()=>A.candidate(address))
})
for(const [field,value] of Object.entries({paused:false,active:e.id('hedge'),pending:1n,first:{evidence:e.id('pending')},
 attestation:e.id('report'),epoch:9n,expiry:A.expiry+1n,maxOrder:A.cap+1n,operator:e.ZeroAddress})){
 test('administrative review blocks changed '+field,()=>assert.throws(()=>A.request({...old(),[field]:value},A.nominated)))
}
test('separate Operator review requires unexpired original half HYPE limit and cleared address',()=>{
 const g={...old(),witness:A.nominated,operator:e.ZeroAddress}
 assert.deepEqual(A.request(g,A.nominated,p,true).decoded,[p.operator,A.expiry,A.cap])
 for(const v of [{block:{timestamp:A.expiry}},{operator:p.operator},{witness:p.guardian},{maxOrder:1n}])
  assert.throws(()=>A.request({...g,...v},A.nominated,p,true))
})
test('a dry run cannot enter submission, verification or reconciliation states',()=>{
 for(const [a,b] of [['SIMULATING_WITNESS','WITNESS_SUBMITTED'],['SIMULATING_RECONCILER','RECONCILER_SUBMITTED'],
  ['VERIFYING_RECONCILIATION','RECONCILED'],['IDLE','RECONCILED']])assert.throws(()=>S.transition({state:a},b,1,'DRY_RUN'))
})
test('a restarted read records interrupted progress, preserving the former slot',()=>{
 const map=new Map(),kv={put:(k,v)=>map.set(k,structuredClone(v)),get:k=>map.get(k)}
 const a={slot:1,lease:'a'},b={slot:2,lease:'b'}
 kv.put('cycle',a);const prior=S.journal(kv,a,()=>1);prior.move('COLLECTING_WITNESS_EVIDENCE')
 kv.put('cycle',b);assert.throws(()=>prior.move('SIMULATING_WITNESS'))
 const resumed=S.journal(kv,b,()=>2)
 assert.deepEqual(resumed.steps.map(x=>x.state),['IDLE','CHECKING_STATE','COLLECTING_WITNESS_EVIDENCE','RECOVERY_REQUIRED','CHECKING_STATE'])
})
test('one-second boundary, latency, confirmations and gas govern the renewal decision',()=>{
 const g={...old(),first:{observedAt:100n}},opt={gasReady:true,session:true,need:true}
 assert.equal(S.schedule(g,364,opt).renewal,true)
 assert.equal(S.schedule(g,365,opt).renewal,false)
 for(const v of [{rpc:50},{confirmations:40},{inclusion:50},{collection:40},{gasReady:false},{session:false},{need:false}])
  assert.equal(S.schedule(g,364,{...opt,...v}).renewal,false)
 assert.throws(()=>S.schedule(g,325,{rpc:NaN}))
})
test('a provisioned secret is never read on the dry path, wrong role always fails',()=>{
 for(const role of ['witness','reconciler']){
  const env={...vars}
  Object.defineProperty(env,role.toUpperCase()+'_PRIVATE_KEY',{enumerable:true,get(){throw Error('key touched')}})
  assert.deepEqual(I.publicPolicy(env,role),vars)
  assert.throws(()=>I.publicPolicy(env,role==='witness'?'reconciler':'witness'),/UNEXPECTED_SECRET/)
  assert.throws(()=>I.secretFor(vars,role),/MISSING/)
  assert.throws(()=>I.publicPolicy({...vars,OWNER_PRIVATE_KEY:'do-not-log'},role),/UNEXPECTED_SECRET/)
 }
})
test('daily worst-case gas budget survives multiple reservations with bigint precision',()=>{
 const {db}=open(':memory:')
 db.prepare('INSERT INTO attempts(role,nonce,seq,day,cost) VALUES(?,?,?,?,?)').run('witness',0,1,Math.floor(Date.now()/86400000),'9007199254740993')
 assert.throws(()=>feeBudget(db,'witness',2n,9007199254740994n),/DAILY_GAS/)
 feeBudget(db,'reconciler',2n,2n);db.close()
})
test('wrong multicall bytecode never returns synthetic balances',async()=>{
 const read=grouped(async m=>m==='eth_getCode'?'0x12':'0x',C.a,C.h)
 await assert.rejects(read('eth_getBalance',[p.witness,'0x15']),/BYTECODE/)
})
test('stateful sender simulation is never packed with getters',async()=>{
 let seen
 const read=grouped(async(m,x)=>{seen=x;return '0x'},C.a,C.h)
 const tx={from:p.witness,to:p.mandate,data:'0xa68bc61c',value:'0x0'}
 await read('eth_call',[tx,'0x11']);assert.deepEqual(seen,[tx,'0x11'])
})
test('L1Read unavailable, incorrect instrument, divergence or expired evidence never become a zero position',async()=>{
 await assert.rejects(P.native(C.network,async()=>{throw Error('offline')},p.account),/offline/)
 const common={user:p.account,coin:'HYPE',id:998,index:135,position:0n,time:Date.now(),free:1n}
 const info={...common,responseHash:e.id('api'),source:'Hyperliquid Info'}
 const native={...common,height:'0x2',hash:e.id('evm'),source:'HyperEVM L1Read'}
 for(const opts of [{coin:'BTC'},{position:10n**16n},{free:2n},{time:Date.now()-16000}])
  assert.throws(()=>require('../policy.cjs').compare(info,{...native,...opts}))
})
for(const [input,result] of [[{status:429},'RPC_THROTTLED'],[{status:-32017},'RPC_THROTTLED'],[Error('Request timed out'),'TIMEOUT'],
 [Error('Network or CORS error'),'RPC_UNAVAILABLE']]){
 test('source errors are sanitized '+(input.status||result),()=>assert.equal(reason(input),result))
}

test('private simulation fallback reports the failed step without upstream messages',async()=>{
 const {checked}=require('../policy.cjs')
 const refusal=async()=>{throw Error('sensitive response')}
 for(const code of ['CALL_FAILED','ESTIMATE_FAILED','STATE_READ_FAILED','CANONICAL_READ_FAILED']){
  await assert.rejects(checked(code,refusal),e=>reason(e)===code&&!String(e).includes('sensitive'))
 }
 await assert.rejects(checked('CALL_FAILED',async()=>{throw {status:429}}),e=>reason(e)==='RPC_THROTTLED')
 assert.equal(reason(Error('Invalid RPC identity')),'BAD_RPC_RESPONSE')
 assert.equal(reason({status:503}),'RPC_UNAVAILABLE')
})
test('validation backoff is stage-aware and cannot truncate a provider cooldown or a live lease',()=>{
 const {due,acquire,finish}=require('../cycle.cjs')
 let old={slot:3,next:1801000,failures:8,breaker:'OPEN',lastError:{at:1000,code:'RPC_THROTTLED',stage:'snapshot'}}
 const kv={get:()=>old,put:(_,x)=>{old=x}}
 for(const code of ['RPC_THROTTLED','RPC_UNAVAILABLE','TIMEOUT','BAD_RPC_RESPONSE']){
  old.lastError.code=code
  assert.equal(due(old),1801000)
  assert.equal(acquire(kv,4,301000),null)
 }
 old.lastError.code='SOURCE_OR_VALIDATION_FAILED'
 old.lockUntil=310000
 assert.equal(acquire(kv,4,301000),null)
 const job=acquire(kv,4,310000)
 const state=finish(kv,job,{status:'ERROR',reason:'CALL_FAILED',stage:'SIMULATING_WITNESS'},311000)
 assert.equal(state.failures,1)
 assert.equal(state.next,371000)
 assert.equal(state.breaker,'OPEN')
})
