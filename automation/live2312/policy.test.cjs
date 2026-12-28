'use strict'
const a=require('node:assert/strict'),{test}=require('node:test')
const {reconcile}=require('../live2311/ledger2311a.cjs')
const {cap,batch,net,recycle,unwrap}=require('../live2311/cost-policy.cjs')
const {rate,active,validateOffer,table,fence,attach}=require('./policy.cjs')
const f=require('../../reports/prommx-2312/FINALIZED-SAMPLE.json')
const ledger=reconcile(f.records,f.balance,f.balance.nonce)
const mid=501050000n
test('no activation by default or legacy approval',()=>{
 a.equal(active({}),false)
 a.equal(active({AUTHORIZED_2311A:'PROMMX_2311A_SINGLE_LANE_V1'}),false)
})
test('sale pricing uses realized gas, one conversion and no repeated reserve',()=>{
 const r=rate(ledger,f.records,false,mid)
 a.equal(r.units,683706n)
 a.equal(r.fee,(683706n+47898n)*mid)
 a(r.fee<684608283000000n)
 a.equal(r.ceiling,cap)
})
test('buy net output already includes the recycle allowance',()=>{
 const r=rate(ledger,f.records,true,mid)
 a.equal(r.units,751007n)
 a.equal(r.conversion,0n)
 a.equal(r.fee,(r.units*mid*batch+net-1n)/net)
 a(r.fee<53900n)
})
test('two-sided fee follows gas in both directions within ceiling',()=>{
 for(const side of [true,false]){
  const q=n=>rate(ledger,f.records,side,n).fee
  a(q(500000000n)<q(mid)&&q(mid)<q(507000000n))
  a.throws(()=>q(507000001n),/GAS_PRICE/)
  a.throws(()=>q(0n),/GAS_PRICE/)
 }
})
test('cannot base prices on unsupported history or a pending nonce',()=>{
 a.throws(()=>table(ledger,f.records.slice(0,2),mid),/HISTORY/)
 a.throws(()=>reconcile(f.records,f.balance,'13'),/NONCE/)
 a.throws(()=>reconcile([...f.records,f.records[0]],f.balance,'12'),/HISTORY/)
 a.throws(()=>reconcile(f.records.map((v,j)=>j?{...v}:{...v,confirmed:false}),f.balance,'12'))
})
test('admission reserve is protected against recycle commitments and deficit',()=>{
 for(const patch of [{native:cap+recycle+unwrap-1n},{approval:1n},{output:1n}]){
  a.throws(()=>table({...ledger,...patch},f.records,mid))
 }
 a.throws(()=>table({...ledger,slots:ledger.slots.map(r=>({...r,fees:1n}))},f.records,mid),/PRIOR_DEFICIT/)
 const state={...ledger,usdc:319999n,slots:ledger.slots.map(v=>({...v,fees:319999n,cost:net-cap+1n}))}
 a.throws(()=>rate(state,f.records,true,mid),/BATCH_DEFICIT/)
})
test('version, expiry, owner usage, exact signed amount and side remain bound',()=>{
 const grant={policy:'PROMMX_2312_SINGLE_LANE_1',at:1000,side:false,fee:'400000000000000'}
 const i={buy:false,executorFee:grant.fee,owner:'owner',nonce:'7',expires:'500'}
 a(validateOffer(grant,i,1001))
 a(!validateOffer(grant,i,301000))
 a(!validateOffer({...grant,policy:'legacy'},i,1001))
 for(const change of [{executorFee:'123'},{buy:true},{nonce:'0'},{expires:'1'}])a(!validateOffer(grant,{...i,...change},1001))
 fence(ledger,i,mid,cap,BigInt(grant.fee))
 a.throws(()=>fence(ledger,i,mid,cap,BigInt(grant.fee)+1n),/NEW_CONSENT_REQUIRED/)
 a.throws(()=>fence(ledger,{...i,nonce:'0'},mid,cap,BigInt(grant.fee)),/NO_PRIOR_TRADER/)
})
test('queue row for same digest and enabled scope only, no second lane',()=>{
 const grant={policy:'PROMMX_2312_SINGLE_LANE_1'}
 const one=(query,id)=>id==='x'?{packet:JSON.stringify({policy2312:grant})}:null
 const on=attach({one,enabled:()=>true})
 a.deepEqual(on.queued('x'),grant)
 a.equal(on.queued('y'),null)
 a.equal(attach({one,enabled:()=>false}).queued('x'),null)
 const busy=attach({one:()=>({id:'pending'}),enabled:()=>true})
 a.throws(()=>busy.reserve(),/GAS_RESERVED/)
})
test('staging refuses unknown shared module, never executes a candidate',()=>{
 const s=require('./stage.cjs')
 a.throws(()=>s.patch('unknown','gateway'),/EXECUTOR_SOURCE_DRIFT/)
 a.throws(()=>s.edits('aaa',[['a','b']]),/SOURCE_DRIFT/)
})
