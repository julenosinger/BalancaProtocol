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
test('unsigned plan accounts for higher live creation estimate and never promises public cost',()=>{
 const p={...plan,firstCreation:{price:2n,gas:15n,balance:170n}}
 const x=L.cost('mainnet',input,lab,p)
 assert.equal(x.scenarioWei,170n);assert.equal(x.remainingWei,0n);assert.equal(x.publicTotal,null)
 assert.throws(()=>L.cost('mainnet',input,lab,{...p,firstCreation:{...p.firstCreation,balance:169n}}),/GAS/)
 assert.throws(()=>L.cost('mainnet',input,lab,{...p,roles:{...p.roles,witness:input.treasury}}),/INTENT/)
 assert.throws(()=>L.cost('mainnet',{...input,nonce:'1'},lab,p),/LAB_SCOPE/)
})
test('launch configuration cannot mix monitoring deployments or enable writes',()=>{
 const test=L.topology('testnet'),main=L.topology('mainnet')
 for(const k of ['coordinator','namespace','database','coordinatorRpcBinding'])assert.notEqual(test[k],main[k])
 assert.deepEqual(main.privatePublicRoutes,[])
 const p={...postRotation,writesPerDay:0},v=L.bind('testnet',p)
 assert.equal(v.DRY_RUN,'true');assert.equal(v.AUTOMATION_ENABLED,'false')
 assert.equal(v.AUTO_HEDGE_ENABLED,'false');assert.equal(v.MAX_DAILY_WRITES,'0')
 assert.throws(()=>L.bind('mainnet',p))
 assert.throws(()=>L.bind('testnet',{...p,writesPerDay:1}))
})
test('asset checks compare both anchored token runtimes and refuse cross-chain metadata',()=>{
 const c=require('../../multi/registry.js').get('mainnet')
 const hashes={usdc:'0x487e3e7ba0f6ef76ccd39c373954f0edcdfe15c8817bdca4ef73f6df3963e694',
  wrapped:'0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353'}
 const a={chain:c.chain,tokens:{USDC:{address:c.usdc,decimals:6,hash:hashes.usdc},WHYPE:{address:c.wrapped,decimals:18,hash:hashes.wrapped}}}
 L.match('mainnet',a,hashes)
 for(const key of Object.keys(hashes))assert.throws(()=>L.match('mainnet',a,{...hashes,[key]:E.ZeroHash}))
 assert.throws(()=>L.match('testnet',a,hashes))
 a.tokens.WHYPE.decimals=6
 assert.throws(()=>L.match('mainnet',a,hashes))
})
test('unknown deployment modes cannot request network reads',async()=>{
 let calls=0
 await assert.rejects(L.run('mainnet','deploy',input,lab,()=>calls++),/WRONG_ENVIRONMENT/)
 assert.equal(calls,0)
})
