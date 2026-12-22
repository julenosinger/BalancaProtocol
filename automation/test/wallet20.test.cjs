'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const R=require('../readiness.cjs'),L=require('../audit/launch19.cjs'),B=require('../audit/budget.cjs')
const {postRotation}=require('../config.cjs')
const input={chain:99901,nonce:'0',
 ...Object.fromEntries(R.roles.map(k=>[k,E.getAddress(E.id('test-'+k).slice(0,42))])),
 ...Object.fromEntries(R.limits.map(k=>[k,'100']))}
const plan=R.plan('mainnet',input)
const lab={labOnly:true,maySign:false,chain:99901,scope:'FINALIZED_PAUSED_CONFIGURATION',
 planHash:B.fingerprint(plan),steps:plan.actions.map(a=>[a.name,10]),estimate:'80',used:'80',
 gas:plan.actions.map(({name,dataHash})=>({name,dataHash,estimate:'10'}))}

const {step}=require('../audit/wallet20.cjs')
const review={approvedPlan:lab.planHash,hashes:[]}
test('stepper stops on ambiguous or altered owner review before RPC',async()=>{
 for(const patch of [{uncertain:true},{approvedPlan:E.ZeroHash},{hashes:[E.ZeroHash]},{hashes:[E.id('a'),E.id('a')]}]){
  await assert.rejects(step('mainnet',input,lab,{...review,...patch},()=>assert.fail()),/REVIEW_OR_RECOVERY/)
 }
 await assert.rejects(step('mainnet',{...input,guardian:postRotation.guardian},lab,review,()=>assert.fail()),/ROLE_ISOLATION/)
})
test('one explicit unsigned creation, nonce and dry simulation bound to rehearsal',async t=>{
 const block={hash:E.id('header'),number:'0x3',timestamp:'0x1'}
 t.mock.method(L,'run',async()=>({assets:{block}}))
 const context={...lab,labManifest:{contracts:[{runtimeBytecodeHash:E.keccak256('0x60')}]}}
 const mock={eth_gasPrice:'0x10',eth_getBlockByNumber:block,eth_getTransactionCount:'0x0',eth_estimateGas:'0xff',eth_getBalance:'0x80000',eth_getCode:'0x',eth_call:'0x60'}
 const read=async m=>{assert(Object.hasOwn(mock,m));return mock[m]}
 const r=await step('mainnet',input,context,review,read)
 assert.equal(r.chain,99901);assert.equal(r.index,1);assert.equal(r.unsigned.data,plan.actions[0].data)
 assert.equal(r.writes,0);assert.equal(r.unsigned.from,input.treasury)
 mock.eth_getTransactionCount='0x2'
 await assert.rejects(step('mainnet',input,context,review,read),/NONCE_BUSY/)
 mock.eth_getTransactionCount='0x0';mock.eth_call='0xdead'
 await assert.rejects(step('mainnet',input,context,review,read),/SIMULATION_MISMATCH/)
})
test('hash alone never advances the deployment assistant',async t=>{
 t.mock.method(L,'run',async()=>({assets:{block:{number:'0x3'}}}))
 await assert.rejects(step('mainnet',input,lab,{...review,hashes:[E.id('local')]},async m=>m==='eth_gasPrice'?'0x1':null),/INCORRECT_RECEIPT/)
})
