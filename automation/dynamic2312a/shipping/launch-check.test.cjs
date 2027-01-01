'use strict'
const {test}=require('node:test'),a=require('node:assert/strict')
const E=require('../../../vault/node_modules/ethers')
const legacy=require('../../live239/release.json')
const {compare}=require('./launch-check.cjs')
const sha=x=>require('node:crypto').createHash('sha256').update(E.getBytes(x)).digest('hex')
test('offline fork comparison pins launch identity and rejects a moving nonce or activated market',()=>{
 const addr=n=>E.getAddress(E.toBeHex(n,20)),word=n=>E.toBeHex(n,32)
 const creation='0x6000'
 const build={name:'SignedMainnetPropAMM',chain:99901,creationSHA256:sha(creation),templateSHA256:sha('0x6001'),
  creationBytes:2,templateBytes:2,activation:{startsPaused:true,requiresSeparateTradingRelease:true,immutableExecutor:true}}
 const p={chain:99901,nonce:3,deployer:addr(30),executor:addr(31),coverageBeneficiary:addr(32),operationsAccount:addr(33),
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
  runtimeBytes:2,runtimeSha256:sha('0x6002'),supply:'0',reserveWHYPE:'0',reserveUSDC:'0',valueWei:'0',
  gasUsed:'80',balanceWei:'180'}
 const observations=['one','two'].map((origin,i)=>({origin,provenance:word(i+51),result:structuredClone(result)}))
 const run=()=>compare(E,legacy,build,creation,p,observations,20100)
 a.equal(run().pool,predicted);a.equal(run().deploymentAllowed,false)
 for(const key of ['paused','tradingEnabled','pendingNonce','balanceWei','observedAt','initSha256']){
  for(const v of observations)v.result[key]=({paused:false,tradingEnabled:true,pendingNonce:4,balanceWei:'179',observedAt:1,initSha256:sha('0xff')})[key]
  a.throws(run)
  for(const v of observations)v.result[key]=result[key]
 }
 observations[1].result.anchor=word(64);a.throws(run)
})
