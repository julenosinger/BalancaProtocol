'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {ZeroHash,ZeroAddress,id}=require('../../vault/node_modules/ethers')
const {vars,pins,postRotation:p}=require('../config.cjs')
const {fixed,ready}=require('../controlled/profile.cjs')
const O=require('../controlled/one-cycle.cjs'),T=require('../controlled/testnet.cjs')
const after=()=>({...p,...fixed,marketId:p.market,vault:p.amm,hedgeMandate:p.mandate,paused:true,unit:10n**18n,
 riskConfigured:true,active:ZeroHash,pending:0n,attestation:ZeroHash,first:{evidence:ZeroHash},positionAt:0n,
 marginAt:0n,marginFresh:false,positionFresh:false,riskBreach:true,marginDeficit:true,
 gas:{witness:500n,reconciler:900n}})
const verified=()=>({status:'FINALIZED',after:after(),block:'0x101',txHash:id('manual-rotation'),events:['PositionInvalidated','Mandate']})
const amount={witness:5n,reconciler:7n}
const expires=()=>Math.floor(Date.now()/1000)+260
const plan=()=>O.makePlan(verified(),p,expires(),1,amount)
const journal=()=>{const m=new Map();return {get:k=>m.get(k),put:(k,v)=>m.set(k,v)}}
test('post-rotation package freezes the two roles without altering default history',()=>{
 const profile=require('../controlled/post-config.cjs')
 assert.equal(profile.pins.witness,p.witness);assert.equal(profile.pins.operator,ZeroAddress)
 assert.equal(pins.guardian,pins.witness);assert.notEqual(pins.operator,ZeroAddress)
 assert.equal(profile.vars,vars);assert.equal(vars.MAX_DAILY_WRITES,'0');assert(ready(after()))
 assert.equal(plan().seq,'3')
})
for(const [k,value]of Object.entries({witness:pins.guardian,operator:pins.operator,guardian:p.witness,
 reconciler:p.witness,paused:false,roleEpoch:2n,revision:8n,sequence:3n,positionAt:1n,
 maxPosition:3n,dailyLimit:999n,margin:1n,first:{evidence:id('pending')},pending:1n})){
 test('post-rotation state rejects drift in '+k,()=>assert.throws(()=>ready({...after(),[k]:value})))
}
test('public sender cannot be armed by environment, service input or a real looking plan',async()=>{
 for(const role of ['witness','reconciler']){
  assert.throws(()=>O.privateRole(role,plan(),p,{}),/PUBLIC_RELEASE_LOCKED/)
  for(const env of [vars,{...vars,AUTOMATION_ENABLED:'true',DRY_RUN:'false',MAX_DAILY_WRITES:'1'}]){
   const hostile=new Proxy(env,{get:(o,k)=>{assert(!String(k).includes('PRIVATE_KEY'));return o[k]}})
   await assert.rejects(T.createService(role,hostile),/PUBLIC_RELEASE_LOCKED/)
  }
 }
})
test('invalid proof, duration, role allowance and funding deny a grant',()=>{
 for(const v of [{status:'INCLUDED'},{events:[]},{txHash:ZeroHash}]){
  assert.throws(()=>O.makePlan({...verified(),...v},p,expires(),1,amount),/ROTATION_PROOF/)
 }
 for(const end of [0,expires()+100,NaN])assert.throws(()=>O.makePlan(verified(),p,end,1,amount),/SESSION_WINDOW/)
 for(const budget of [{}, {...amount,reconciler:0n},{...amount,witness:501n}])
  assert.throws(()=>O.makePlan(verified(),p,expires(),1,budget),/SESSION_BUDGET/)
})
test('changing any target, epoch, sequence or deadline invalidates a sealed grant',()=>{
 for(const k of ['market','guardian','amm','mandate','epoch','seq','expires','rotation','generation','limits','operator','account','perRole'])
  assert.throws(()=>O.checkGrant({...plan(),[k]:0},p),/INVALID_GRANT/)
})
test('atomic reservation is permanent even without a hash or receipt',()=>{
 const kv=journal()
 O.reserve(kv,'slot',{state:'RESERVED'})
 assert.throws(()=>O.reserve(kv,'slot',{state:'RESERVED'}),/SLOT_SPENT/)
 assert.equal(kv.get('slot').state,'RESERVED')
})
test('concurrent delayed callbacks cannot overwrite confirmed coordinator state',async()=>{
 const kv=journal(),a=plan(),tx=id('tx')
 let resume
 const delayed=O.advance(kv,a,{witness:()=>new Promise(resolve=>{resume=resolve})})
 await O.advance(kv,a,{witness:async()=>({state:'FINALIZED',tx})})
 resume({state:'SUBMITTED',tx})
 await assert.rejects(delayed,/CONCURRENT_ADVANCE/)
 assert.equal(kv.get(a.market+'/cycle').first,tx)
})
test('only matching hashes can advance and a completed cycle can never self-renew',async()=>{
 const kv=journal(),a=plan(),tx=id('tx')
 await O.advance(kv,a,{witness:async()=>({state:'SUBMITTED',tx})})
 await assert.rejects(O.advance(kv,a,{witness:async()=>({state:'FINALIZED',tx:id('foreign')})}),/SUBMISSION_CHANGED/)
 await O.advance(kv,a,{witness:async()=>({state:'FINALIZED',tx})})
 const closed=await O.advance(kv,a,{reconciler:async first=>{assert.equal(first,tx);return {state:'FINALIZED',tx:id('second')}}})
 assert.equal(closed.state,'COMPLETE')
 assert.deepEqual(await O.advance(kv,a,{}),closed)
 await assert.rejects(O.advance(kv,{...a,id:id('more')},{}),/SLOT_SPENT/)
})
test('Treasury review ABI is the single V4 selector in the original argument order',()=>{
 const {Interface,keccak256}=require('../../vault/node_modules/ethers')
 const file=require('node:path').join(__dirname,'../controlled/rotateObserver.abi')
 const abi=JSON.parse(require('node:fs').readFileSync(file,'utf8'))
 assert.deepEqual(abi,require('../../vault/HedgeMandate.abi.json').filter(e=>e.type==='function'&&e.name==='rotateObserver'))
 assert.equal(abi.length,1)
 const data=new Interface(abi).encodeFunctionData('rotateObserver',[p.reconciler,p.witness])
 assert.equal(data.slice(0,10),'0x7ac45a13')
 assert.equal(keccak256(data),'0x033cc25e00f0392712b1e77db53c051e14a121a484a8999421c4c9a39bc26eca')
})
