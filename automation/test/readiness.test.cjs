'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {postRotation:p,pins}=require('../config.cjs')
const R=require('../readiness.cjs'),{decide}=require('../controlled/renewal.cjs')
const {explain}=require('../exposure.cjs')
function config(chain){
 return {chain,nonce:'4',...Object.fromEntries(R.roles.map((k,i)=>[k,E.getAddress(E.id(chain+'/'+i).slice(0,42))])),
  ...Object.fromEntries(R.limits.map(k=>[k,'100']))}
}
for(const [key,chain] of [['testnet',99801],['mainnet',99901]]){
 test('unsigned '+key+' fixes deployer, constructor, roles and leaves Operator disabled',()=>{
  const input=config(chain),a=R.plan(key,input)
  assert.equal(a.amm,E.getCreateAddress({from:input.treasury,nonce:4}))
  assert.equal(a.mandate,E.getCreateAddress({from:input.treasury,nonce:5}))
  assert.equal(a.actions.length,8)
  const h=require('../chain.cjs').h
  assert.equal(h.decodeFunctionData('configure',a.actions.at(-1).data)[0],E.ZeroAddress)
  assert(a.actions.every(t=>t.chainId===chain&&t.value==='0x0'))
  for(const change of [{chain:1},{nonce:1},{maxSkew:'0'},{maxSize:'0'},{account:input.treasury},{minMargin:'0'}])
   assert.throws(()=>R.plan(key,{...input,...change}))
 })
}
test('Mainnet refuses existing Testnet identities',()=>{
 for(const k of R.roles)assert.throws(()=>R.plan('mainnet',{...config(99901),[k]:pins[k]}),/ROLE_ISOLATION/)
})
test('production profile hydration requires independent identities, tokens, chain and Market ID',()=>{
 const input=config(99901),v=R.plan('mainnet',input)
 const c=require('../fleet.cjs').context('mainnet').c
 const p={chain:99901,hyper:999,base:c.wrapped,usd:c.usdc,amm:v.amm,mandate:v.mandate,
  market:E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['string','uint256','address','address','address'],
    ['Balanca.Position.v1',99901,v.amm,c.wrapped,c.usdc])),
  ...v.roles,age:300,minMargin:'10000000',gasCeiling:'500000',operator:E.ZeroAddress,
  code:Object.fromEntries(['amm','mandate','base','usd'].map(k=>[k,E.id('fixture/'+k)]))}
 assert.equal(R.hydrate(p).gasCeiling,500000n)
 for(const drift of [{market:pins.market},{amm:pins.amm},{base:pins.base},{hyper:998},{guardian:p.witness},
  {witness:pins.reconciler},{operator:input.operator},{gasCeiling:0},{age:301},{code:{}}])
  assert.throws(()=>R.hydrate({...p,...drift}))
})
function state(){
 return {...p,marketId:p.market,vault:p.amm,hedgeMandate:p.mandate,paused:true,unit:10n**18n,
 MAX_AGE:300n,riskConfigured:true,active:E.ZeroHash,pending:0n,first:{observedAt:0n},positionAt:750n,marginAt:750n,margin:p.minMargin,
 marginFresh:true,positionFresh:true,riskBreach:false,marginDeficit:false,block:{timestamp:'0x3e8'},
 gas:{witness:500n,reconciler:900n},epoch:1n,roleEpoch:1n,sequence:2n}
}
const grant={...p,generation:1,epoch:1n,first:3n,count:2,start:900,end:2000,budgets:{witness:20n,reconciler:30n}}
const ledger={stop:false,generation:1,pending:null,confirmed:2n,used:{witness:0n,reconciler:0n}}
test('scoped renewal waits, prepares or recovers and cannot sign',()=>{
 const run=g=>decide(p,g,grant,ledger,1000)
 assert.equal(run({...state(),positionAt:960n,marginAt:960n}).action,'WAIT')
 const x=run(state());assert.equal(x.action,'PREPARE_WITNESS');assert.equal(x.maySign,false)
 assert.equal(decide(p,state(),grant,{...ledger,pending:{}},1000).action,'RECOVER')
 assert.equal(run({...state(),sequence:4n}).action,'RECOVER')
 assert.equal(decide(p,{...state(),sequence:4n},grant,{...ledger,confirmed:4n},1000).action,'COMPLETE')
})
test('renewal rejects stale evidence, emergency, role, nonce recovery conflict and budget drift',()=>{
 for(const change of [{pending:1n},{epoch:2n},{margin:0n},{positionAt:700n},{block:{timestamp:'0x3d9'}}])
  assert.throws(()=>decide(p,{...state(),...change},grant,ledger,1000))
 for(const change of [{generation:2},{stop:true},{confirmed:1n},{used:grant.budgets}])
  assert.throws(()=>decide(p,state(),grant,{...ledger,...change},1000))
 for(const change of [{chain:99901},{witness:p.reconciler},{end:1000},{end:1010}])
  assert.throws(()=>decide(p,state(),{...grant,...change},ledger,1000))
})
test('coverage of total holdings differs from target deviation, no false short for empty vault',()=>{
 const r=explain(20n,10n,-5n,0n,10n,true)
 assert.equal(r.coverageInventoryBps,2500n);assert.equal(r.coverageDeviationBps,5000n)
 assert.equal(r.net,15n);assert.equal(r.residual,5n);assert.equal(r.gross,25n)
 const empty=explain(0n,1n,null,null,10n,true)
 assert.equal(empty.deviation,-1n);assert.equal(empty.position,null);assert.equal(empty.gross,null)
 assert(empty.reasons.includes('POSITION_UNCONFIRMED'))
})
test('rate policy waits only within feasible life of both confirmations',()=>{
 const g={...state(),positionAt:960n,marginAt:960n}
 const run=(minIntervalSeconds,x=g)=>decide(p,x,{...grant,minIntervalSeconds},ledger,1000)
 assert.equal(run(50).nextSeconds,10)
 assert.throws(()=>run(299),/WINDOW_TOO_SHORT/)
 assert.throws(()=>run(50,{...g,marginAt:701n}),/WINDOW_TOO_SHORT/)
 assert.throws(()=>run(-1),/INVALID_TIMING/)
})
for(const [key,id] of [['mainnet',99901],['testnet',99801]])test('cost scenario bound to all eight ordered intents '+id,()=>{
 const B=require('../audit/budget.cjs'),input=config(id),p=R.plan(key,input)
 const lab={labOnly:true,maySign:false,planHash:B.fingerprint(p),chain:id,scope:'FINALIZED_PAUSED_CONFIGURATION',
  gas:p.actions.map(x=>({name:x.name,dataHash:x.dataHash,estimate:'30000'})),
  steps:p.actions.map(x=>[x.name,29000]),estimate:'240000',used:'232000'}
 const run=(x,i=input)=>B.compare(key,i,x,'1000000000000')
 assert.equal(run(lab).illustrativeWei,240000000000000000n)
 assert.equal(run(lab).publicCost,null)
 assert.throws(()=>run({...lab,gas:lab.gas.slice(1)}),/INCOMPLETE_REHEARSAL/)
 assert.throws(()=>run({...lab,gas:[...lab.gas].reverse()}),/INTENT_MISMATCH/)
 assert.throws(()=>run({...lab,used:'1'}),/TOTAL_MISMATCH/)
 assert.throws(()=>run(lab,{...input,nonce:'5'}),/LAB_SCOPE/)
 assert.throws(()=>run(lab,{...input,operator:E.getAddress(E.id('new operator').slice(0,42))}),/LAB_SCOPE/)
 assert.throws(()=>run({...lab,chain:1}),/LAB_SCOPE/)
})
for(const [key,id] of [['testnet',99801],['mainnet',99901]])test('CREATE plan invalid if nonce moves during estimate '+key,async()=>{
 const spec=config(id);let estimated=false
 const c=require('../fleet.cjs').context(key).c
 const block={number:'0xaa',hash:E.id('block'),timestamp:E.toQuantity(Math.floor(Date.now()/1000))}
 const call=async(m,[addr,tag]=[])=>{
  if(m==='eth_chainId')return E.toQuantity(id)
  if(m==='eth_getBlockByNumber')return block
  if(m==='eth_getCode')return [c.usdc,c.wrapped,c.wallet,c.minter].includes(addr)?'0x1234':'0x'
  if(m==='eth_call')return E.zeroPadValue(addr.to===c.usdc?'0x06':'0x12',32)
  if(m==='eth_getTransactionCount')return addr===spec.treasury?(estimated&&tag==='pending'?'0x5':'0x4'):'0x0'
  if(m==='eth_estimateGas')estimated=true
  return '0x1'
 }
 await assert.rejects(R.prepare(key,spec,call),/NONCE_BUSY/)
 assert.equal(estimated,true)
})
