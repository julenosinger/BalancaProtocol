'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const E=require('../../../vault/node_modules/ethers')
const legacy=require('../../live239/release.json')
const {compare}=require('./launch-check.cjs')
const sha=x=>require('node:crypto').createHash('sha256').update(E.getBytes(x)).digest('hex')
test('offline fork comparison pins launch identity and rejects a moving nonce or activated market',()=>{
 const addr=n=>E.getAddress(E.toBeHex(n,20)),word=n=>E.toBeHex(n,32)
 const creation='0x6000'
 const image=(a,b=a,tail='0x00')=>E.concat(['0x7f',word(a),'0x7f',word(b),tail])
 const template=image(0),runtime=image(31)
 const immutableReferences={'11':[{start:1,length:32},{start:34,length:32}]}
 const build={name:'SignedMainnetPropAMM',chain:99901,creationSHA256:sha(creation),templateSHA256:sha(template),
  creationBytes:2,templateBytes:E.dataLength(template),immutableReferences,activation:{startsPaused:true,requiresSeparateTradingRelease:true,immutableExecutor:true}}
 const p={chain:99901,nonce:3,protectionCommitment:word(61),deployer:addr(30),executor:addr(31),coverageBeneficiary:addr(32),operationsAccount:addr(33),
  roles:['0xbA876237B0F021A6c6D852d6c26E107997cC5E81','0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65',...[11,12,13,14,15,16].map(addr)],
  excluded:[addr(40)],minimumMarginBps:2000,minimumCostBps:1,maxAge:15,mandate:word(1),gasLimit:'90',maxFeeWei:'2'}
 const predicted=E.getCreateAddress({from:p.deployer,nonce:3}),abi=E.AbiCoder.defaultAbiCoder()
 const encoded=abi.encode(['address[8]','address[]','bytes32','uint16','uint16','uint16','address'],
  [p.roles,p.excluded,p.mandate,2000,1,15,p.executor])
 const result={chain:99901,anchor:word(50),height:5,observedAt:20000,legacyAccount:addr(40),
  legacyAmmHash:legacy.expected.amm,legacyMandateHash:legacy.expected.mandate,tokenCodeHashes:legacy.tokensHash,
  from:p.deployer,latestNonce:3,pendingNonce:3,predicted,market:E.keccak256(abi.encode(
   ['uint256','address','address[8]','address[]'],[99901,predicted,p.roles,p.excluded])),
  initSha256:sha(E.concat([creation,encoded])),vacant:true,paused:true,tradingEnabled:false,settlementExecutor:p.executor,
  operator:{coverageBeneficiary:p.coverageBeneficiary,operationsAccount:p.operationsAccount,protectionCommitment:p.protectionCommitment},
  policy:{roles:p.roles,mandate:p.mandate,minimumMarginBps:2000,minimumCostBps:1,maxAge:15},
  runtime,runtimeBytes:E.dataLength(runtime),runtimeSha256:sha(runtime),supply:'0',reserveWHYPE:'0',reserveUSDC:'0',valueWei:'0',
  gasUsed:'80',balanceWei:'180',requiredFeeWei:'2'}
 const observations=['one','two'].map((origin,i)=>({origin,provenance:word(i+51),result:structuredClone(result)}))
 const run=()=>compare(E,legacy,build,creation,p,observations,20100,template)
 a.equal(run().pool,predicted);a.equal(run().deploymentAllowed,false)
 a.equal(run().codeHash,E.keccak256(runtime))
 const steps='open activate pause resume contain approveWHYPE approveUSDC deposit partial full sell buy revert'.split(' ')
 p.stepMaxFeeWei={guardian:'2',lp:'2',executor:'2'}
 p.stepGasLimits=Object.fromEntries(steps.map(k=>[k,'21']))
 const rehearsal={chain:99901,anchor:result.anchor,pool:predicted,codeHash:E.keccak256(runtime),guardian:p.roles[2],
  lp:addr(78),executor:p.executor,seedWHYPE:'161000000000000000',seedUSDC:'10787000',
  sellWHYPE:'1000000000000000',buyWHYPE:'1000000000000000',usedUnits:Object.fromEntries(steps.map(k=>[k,'20']))}
 const funding={guardianWei:'0',lpWei:'0',rehearsal,chain:99901,anchor:result.anchor,market:result.market,pool:predicted,mandate:p.mandate,executor:p.executor,
  hedge:p.roles[3],protection:p.protectionCommitment,operationsAccount:p.operationsAccount,shortWHYPE:'0',pendingOrders:0,
  lp:addr(78),at:19999,guaranteedUntil:35000,lpWHYPE:'0',lpUSDC:'0',executorWei:'0',freeInfoUSDC:'100000000',
  freeReadUSDC:'0',deskUSDC:'0',committedUSDC:'0',peakDebitWei:'100',replenishmentReserveUSDC:'150000',contingencyUSDC:'7',
  assumptions:{stepWHYPE:'10000000000000000',minNotionalUSDC:'10000000',bidUSDC:'67000000',askUSDC:'67000000',
   inventoryWHYPE:'0',depthWHYPE:'1000000000000000000',volatilityBps:'2',costBps:'1',marginBps:'2000',
   takerPpm:'450',fundingPpm:'10',slippagePpm:'20',conversionUSDC:'1',operationsUSDC:'2',returnUSDC:'1',
   oracleUSDC:'67000000',buyRunWHYPE:'1000000000000000',sellRunWHYPE:'1000000000000000'}}
 const prepare=(patch={},override={})=>require('./launch-check.cjs').prepare(E,legacy,build,creation,{...p,...override},
  observations.map(o=>({...o,result:{...o.result,funding:{...funding,...patch}}})),20100,template)
 const z=prepare()
 a.deepEqual(z.shortfalls,['lpWHYPE','lpUSDC','hedgeReadUSDC','indemnityUSDC','deskUSDC','executorWei','guardianWei','lpWei'])
 a.equal(z.required.guardianWei,'210');a.equal(z.required.lpWei,'210')
 a.equal(z.gas.throughActivationWei,'390')
 a.equal(BigInt(z.required.executorWei)-BigInt(z.plan.executorContinuityWei),126n)
 const lower=prepare({replenishmentReserveUSDC:'1'})
 a.equal(lower.required.replenishmentPrincipalUSDC,'67335')
 a.equal(BigInt(z.required.deskUSDC)-BigInt(lower.required.deskUSDC),82665n)
 const complete=prepare({guardianWei:z.required.guardianWei,lpWei:z.required.lpWei,lpWHYPE:z.plan.lpBaseWHYPE,lpUSDC:z.plan.lpCashUSDC,freeReadUSDC:z.required.hedgeFreeUSDC,
  deskUSDC:z.required.deskUSDC,committedUSDC:z.required.guaranteeUSDC,executorWei:z.required.executorWei})
 a.deepEqual(complete.shortfalls,[]);a.equal(complete.deploymentAllowed,false);a.equal(complete.realizedCompensation,false)
 a.throws(()=>prepare({},{stepMaxFeeWei:{...p.stepMaxFeeWei,lp:'1'}}),/GAS_PRICE/)
 a.throws(()=>prepare({},{stepMaxFeeWei:{...p.stepMaxFeeWei,executor:'507000001'}}),/GAS_POLICY/)
 a.throws(()=>prepare({},{stepGasLimits:{...p.stepGasLimits,partial:'19'}}),/GAS_REHEARSAL/)
 a.throws(()=>prepare({},{stepGasLimits:{...p.stepGasLimits,buy:'1420001'}}),/GAS_POLICY/)
 for(const patch of [{rehearsal:null},{rehearsal:{...rehearsal,seedUSDC:'1'}},
  {rehearsal:{...rehearsal,pool:addr(999)}},{rehearsal:{...rehearsal,codeHash:word(3)}},{lp:p.executor},{shortWHYPE:'1'},{anchor:word(89)},{at:5100},{contingencyUSDC:undefined},
  {assumptions:{...funding.assumptions,returnUSDC:'0'}}])a.throws(()=>prepare(patch))
 a.throws(()=>prepare({},{operationsAccount:addr(91)}))
 const check=(b,rows,bytes)=>compare(E,legacy,b,creation,p,rows,20100,bytes)
 a.throws(()=>check(build,observations,undefined))
 a.throws(()=>check(build,observations,image(1)))
 for(const refs of [undefined,{}, {'11':[]},{'11':[{start:1,length:31}]},{'11':[{start:-1,length:32}]},{'11':[{start:36,length:32}]},{'11':[{start:1,length:32}],'12':immutableReferences['11']}])
  a.throws(()=>check({...build,immutableReferences:refs},observations,template))
 for(const delta of [{requiredFeeWei:undefined},{requiredFeeWei:'3'},{policy:{...result.policy,maxAge:10}},{runtime:undefined},{runtimeSha256:sha('0xff')},...[image(31,31,'0x01'),image(31,32),template,'0x6002'].map(runtime=>({runtime,runtimeSha256:sha(runtime)}))]){
  const rows=structuredClone(observations)
  for(const row of rows)Object.assign(row.result,delta)
  a.throws(()=>check(build,rows,template))
 }
 for(const key of ['paused','tradingEnabled','pendingNonce','balanceWei','observedAt','initSha256']){
  for(const v of observations)v.result[key]=({paused:false,tradingEnabled:true,pendingNonce:4,balanceWei:'179',observedAt:1,initSha256:sha('0xff')})[key]
  a.throws(run)
  for(const v of observations)v.result[key]=result[key]
 }
 observations[1].result.observedAt=20001
 a.deepEqual(run().observedAt,[20000,20001])
 for(const t of [5100,20101]){
  observations[1].result.observedAt=t;a.throws(run)
 }
 observations[1].result.observedAt=20001
 const before=p.minimumCostBps;p.minimumCostBps=39
 a.throws(run);p.minimumCostBps=before
 observations[1].result.anchor=word(64);a.throws(run)
})
