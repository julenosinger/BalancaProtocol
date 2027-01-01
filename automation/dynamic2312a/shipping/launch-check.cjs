'use strict'
// Offline comparison of two independent, externally reviewed fork results.
// No RPC, signer, transaction data output or deployment capability.
const a=require('node:assert/strict')
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
const code=s=>a.ok(typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)&&!/^0+$/.test(s))
const pair=['0xbA876237B0F021A6c6D852d6c26E107997cC5E81','0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65']
// Two agreeing observers alone cannot identify the compiled contract.
// The reviewed template and its immutable ranges come from the sealed build.
function verifyRuntime(E,b,template,r){
 const size=b.templateBytes,refs=b.immutableReferences
 a.ok(E.isHexString(template,size)&&E.isHexString(r.runtime,size))
 const expected=E.getBytes(template),actual=E.getBytes(r.runtime)
 a.equal(sha(expected),b.templateSHA256)
 code(r.runtimeSha256);a.equal(sha(actual),r.runtimeSha256)
 a.notEqual(r.runtimeSha256,b.templateSHA256)
 a.ok(refs&&typeof refs==='object'&&!Array.isArray(refs)&&Object.keys(refs).length>0)
 const used=new Uint8Array(size),normalized=actual.slice()
 for(const [id,slots] of Object.entries(refs)){
  a.match(id,/^[1-9][0-9]*$/);a.ok(Array.isArray(slots)&&slots.length>0)
  let prior
  for(const {start,length} of slots){
   a.ok(Number.isSafeInteger(start)&&start>0&&length===32&&start+length<=size)
   const end=start+length
   a.equal(expected[start-1],0x7f)
   a.ok(expected.subarray(start,end).every(x=>x===0)&&used.subarray(start,end).every(x=>x===0))
   const word=E.hexlify(actual.subarray(start,end))
   if(prior!==undefined)a.equal(word,prior)
   prior=word;used.fill(1,start,end);normalized.fill(0,start,end)
  }
 }
 a.ok(normalized.every((v,i)=>v===expected[i]),'Runtime mismatch')
 return E.keccak256(actual)
}
function compare(E,legacy,build,creation,p,observations,now,template){
 const address=s=>{a.equal(E.getAddress(s),s);a.notEqual(s,E.ZeroAddress);return s}
 const hash=s=>{a.ok(E.isHexString(s,32)&&s!==E.ZeroHash);return s}
 const allowed=(v,lo,hi)=>a.ok(Number.isSafeInteger(v)&&v>=lo&&v<=hi)
 a.equal(p.chain,99901);a.equal(legacy.chain,99901)
 a.ok(legacy.expected.amm&&legacy.expected.mandate&&legacy.tokensHash.length===2)
 a.equal(build.chain,99901);a.equal(build.name,'SignedMainnetPropAMM')
 a.equal(build.activation.startsPaused,true)
 a.equal(build.activation.requiresSeparateTradingRelease,true)
 a.equal(build.activation.immutableExecutor,true)
 code(build.creationSHA256);code(build.templateSHA256)
 a.equal(sha(E.getBytes(creation)),build.creationSHA256)
 a.equal(E.dataLength(creation),build.creationBytes)
 allowed(build.templateBytes,1,24576)
 a.deepEqual(p.roles.slice(0,2),pair);a.equal(p.roles.length,8)
 allowed(p.minimumMarginBps,1,10000);allowed(p.minimumCostBps,1,38);allowed(p.maxAge,1,15)
 const protectedSet=[legacy.amm,legacy.mandate,legacy.router,legacy.executor,legacy.implementation,legacy.proofs].map(E.getAddress)
 a.ok(p.excluded.length>0&&p.excluded.every(address)&&new Set(p.excluded).size===p.excluded.length)
 const identities=[p.deployer,p.executor,...p.roles,p.coverageBeneficiary,p.operationsAccount].map(address)
 a.equal(new Set(identities).size,identities.length)
 a.ok(identities.every(x=>![...protectedSet,...p.excluded].includes(x)))
 allowed(now,1,Number.MAX_SAFE_INTEGER)
 allowed(p.nonce,0,Number.MAX_SAFE_INTEGER)
 const pool=E.getCreateAddress({from:p.deployer,nonce:p.nonce})
 a.ok(![...identities,...protectedSet,...p.excluded,E.ZeroAddress].includes(pool))
 const abi=E.AbiCoder.defaultAbiCoder()
 const market=E.keccak256(abi.encode(['uint256','address','address[8]','address[]'],[99901,pool,p.roles,p.excluded]))
 const args=abi.encode(['address[8]','address[]','bytes32','uint16','uint16','uint16','address'],
  [p.roles,p.excluded,hash(p.mandate),p.minimumMarginBps,p.minimumCostBps,p.maxAge,p.executor])
 const length=E.dataLength(creation)+E.dataLength(args)
 a.ok(length<=49152)
 const initSha256=sha(E.getBytes(E.concat([creation,args])))
 a.equal(observations.length,2)
 const [first,second]=observations
 a.ok(observations.every(x=>typeof x.origin==='string'&&/^[a-z0-9-]{2,64}$/.test(x.origin))&&first.origin!==second.origin)
 a.notEqual(hash(first.provenance).toLowerCase(),hash(second.provenance).toLowerCase())
 const times=observations.map(({result})=>result.observedAt)
 for(const t of times)allowed(t,Math.max(1,now-p.maxAge*1000+1),now)
 // Provider completion times are independent. Require the exact same
 // canonical state, constructor result, nonce, budget and runtime.
 const [{observedAt:t1,...r},{observedAt:t2,...other}]=observations.map(v=>v.result)
 a.deepEqual(r,other)
 a.equal(r.chain,99901);hash(r.anchor);allowed(r.height,1,Number.MAX_SAFE_INTEGER)
 a.ok(t1<=now&&t2<=now)
 a.equal(r.legacyAccount,p.excluded[0])
 a.equal(r.legacyAmmHash,legacy.expected.amm);a.equal(r.legacyMandateHash,legacy.expected.mandate)
 a.deepEqual(r.tokenCodeHashes,legacy.tokensHash)
 a.equal(r.from,p.deployer);a.equal(r.latestNonce,p.nonce);a.equal(r.pendingNonce,p.nonce)
 a.equal(r.predicted,pool);a.equal(r.market,market);a.equal(r.initSha256,initSha256)
 a.equal(r.vacant,true);a.equal(r.paused,true);a.equal(r.tradingEnabled,false)
 a.deepEqual(r.policy,{roles:p.roles,mandate:p.mandate,minimumMarginBps:p.minimumMarginBps,
  minimumCostBps:p.minimumCostBps,maxAge:p.maxAge})
 // These off-chain commitments are reviewed alongside both simulations,
 // never supplied as additional arguments to the immutable constructor.
 const operator={coverageBeneficiary:p.coverageBeneficiary,operationsAccount:p.operationsAccount,
  protectionCommitment:hash(p.protectionCommitment)}
 a.deepEqual(r.operator,operator)
 a.equal(r.settlementExecutor,p.executor);a.equal(r.runtimeBytes,build.templateBytes)
 const codeHash=verifyRuntime(E,build,template,r)
 a.deepEqual([r.supply,r.reserveWHYPE,r.reserveUSDC,r.valueWei],['0','0','0','0'])
 a.ok([r.gasUsed,p.gasLimit,p.maxFeeWei,r.balanceWei,r.requiredFeeWei].every(n=>typeof n==='string'&&/^[1-9][0-9]{0,76}$/.test(n)))
 const maxCostWei=BigInt(p.gasLimit)*BigInt(p.maxFeeWei)
 a.ok(BigInt(r.requiredFeeWei)<=BigInt(p.maxFeeWei))
 a.ok(BigInt(r.gasUsed)<=BigInt(p.gasLimit)&&maxCostWei<=BigInt(r.balanceWei))
 return {scope:'FORK_COMPARISON_ONLY',chain:99901,anchor:r.anchor,market,pool,lpToken:pool,operator,
  initSha256,initBytes:length,codeHash,runtimeSha256:r.runtimeSha256,maxCostWei:String(maxCostWei),
  height:r.height,observedAt:times,expiresAt:Math.min(...times)+p.maxAge*1000,
  simulationGas:r.gasUsed,requiredFeeWei:r.requiredFeeWei,gasLimit:p.gasLimit,maxFeeWei:p.maxFeeWei,
  independentReviewRequired:true,approved:false,deploymentAllowed:false,transactions:[]}
}
// Each fork must price the concrete steps for this pool and the same
// opening balances. Do not let a funded creator mask a shortfall in the
// guardian, LP or executor. These independent scenario caps are not txs.
const roles={
 guardian:['open','activate','pause','resume','contain'],
 lp:['approveWHYPE','approveUSDC','deposit','partial','full'],
 executor:['sell','buy','revert']
}
function operatingGas(launch,p,f,plan,integer){
 const frame=f.rehearsal
 a.ok(frame&&frame.chain===99901&&frame.anchor===launch.anchor&&frame.pool===launch.pool&&
  frame.codeHash===launch.codeHash&&frame.guardian===p.roles[2]&&frame.lp===f.lp&&frame.executor===p.executor)
 a.equal(integer(frame.seedWHYPE),plan.lpBaseWHYPE)
 a.equal(integer(frame.seedUSDC),plan.lpCashUSDC)
 a.equal(integer(frame.sellWHYPE),plan.sellRunWHYPE)
 a.equal(integer(frame.buyWHYPE),plan.buyRunWHYPE)
 const actions=Object.values(roles).flat().sort()
 for(const map of [frame.usedUnits,p.stepGasLimits])a.deepEqual(Object.keys(map).sort(),actions)
 a.deepEqual(Object.keys(p.stepMaxFeeWei).sort(),Object.keys(roles).sort())
 const byRole={},byAction={}
 const {settleCaps}=require('../../live2311/cost-policy.cjs')
 for(const [role,steps] of Object.entries(roles)){
  const price=integer(p.stepMaxFeeWei[role])
  a.ok(price>=integer(launch.requiredFeeWei),'GAS_PRICE')
  let cost=0n
  for(const key of steps){
   const used=integer(frame.usedUnits[key]),limit=integer(p.stepGasLimits[key])
   a.ok(used>0n&&used<=limit,'GAS_REHEARSAL')
   if(role==='executor')a.ok(limit<=settleCaps.capUnits&&price<=settleCaps.capPrice,'GAS_POLICY')
   const charge=limit*price
   cost+=charge
   byAction[key]={used:String(used),limit:String(limit),maxFeeWei:String(price),maxWei:String(charge)}
  }
  byRole[role]=String(cost)
 }
 const setup=['open','approveWHYPE','approveUSDC','deposit'].reduce((n,k)=>n+BigInt(byAction[k].maxWei),
  BigInt(launch.maxCostWei))
 return {scope:'FORK_ACTION_CEILINGS_ONLY',byAction,byRole,creatorWei:launch.maxCostWei,
  throughDepositWei:String(setup),throughActivationWei:String(setup+BigInt(byAction.activate.maxWei)),
  excludes:['user approvals','external operations','subsequent conversions'],authorization:false}
}
// Bind a costed inventory plan to the same immutable constructor, block
// and identities. The sources attest capital separately from the dry run.
// Do not turn a simulation, fee ceiling or forecast into a realized profit.
function prepare(E,legacy,build,creation,p,observations,now,template){
 const launch=compare(E,legacy,build,creation,p,observations,now,template)
 const f=observations[0].result.funding
 a.ok(f&&f.chain===99901&&f.anchor===launch.anchor&&f.pool===launch.pool&&f.market===launch.market&&
  f.mandate===p.mandate&&f.executor===p.executor&&f.hedge===p.roles[3]&&f.protection===p.protectionCommitment&&
  f.operationsAccount===p.operationsAccount&&f.shortWHYPE==='0'&&f.pendingOrders===0)
 a.equal(E.getAddress(f.lp),f.lp)
 a.ok(![...p.roles,p.deployer,p.executor,p.operationsAccount,p.coverageBeneficiary,launch.pool,
  ...p.excluded,legacy.amm,legacy.executor,legacy.router,legacy.implementation,legacy.proofs,legacy.mandate,
  E.ZeroAddress].map(E.getAddress).includes(f.lp))
 a.ok(Number.isSafeInteger(f.at)&&f.at>0&&f.at<=Math.min(...launch.observedAt)&&now-f.at<p.maxAge*1000)
 a.ok(Number.isSafeInteger(f.guaranteedUntil)&&f.guaranteedUntil>=launch.expiresAt)
 const integer=s=>{a.ok(typeof s==='string'&&/^(0|[1-9][0-9]{0,76})$/.test(s));return BigInt(s)}
 const names=('stepWHYPE minNotionalUSDC bidUSDC askUSDC inventoryWHYPE depthWHYPE volatilityBps costBps '+
  'marginBps takerPpm fundingPpm slippagePpm conversionUSDC operationsUSDC returnUSDC oracleUSDC buyRunWHYPE sellRunWHYPE').split(' ')
 a.deepEqual(Object.keys(f.assumptions).sort(),[...names].sort())
 const inputs=Object.fromEntries(names.map(k=>[k,integer(f.assumptions[k])]))
 a.ok(inputs.costBps>=BigInt(p.minimumCostBps)&&inputs.marginBps>=BigInt(p.minimumMarginBps))
 const {inventoryPlan}=require('./coverage-close.cjs')
 const plan=inventoryPlan({...inputs,seedCashUSDC:integer(f.lpUSDC)})
 a.ok(plan.depthSufficient&&plan.seedRepresentable&&plan.roundedBandFits,'BILATERAL_SCALE')
 const max=(x,y)=>x>y?x:y
 const protectedCash=max(plan.entryProtectedUSDC,plan.runningProtectedUSDC)
 const indemnity=max(plan.entryBackingUSDC,plan.residualBackingUSDC)
 const gas=operatingGas(launch,p,f,plan,integer)
 // Reserve principal separately from execution and operating expenses.
 // No netting against LP cash or a hoped-for offsetting order. A new fill
 // and reconciled capital event are still required before crediting spot.
 const up=(a,b)=>(a+b-1n)/b
 const stress=up(inputs.oracleUSDC*10050n,10000n)
 const replacement=up(plan.buyRunWHYPE*stress,10n**18n)
 const principal=max(replacement,integer(f.replenishmentReserveUSDC))
 const desk=plan.operatingBudgetUSDC+principal+integer(f.contingencyUSDC)
 // The replay peak already includes any settlements and reversions
 // it contains. Reserve the larger requirement, not the sum of both.
 const exec=plan.executorContinuityWei+max(integer(f.peakDebitWei),BigInt(gas.byRole.executor))
 a.ok(integer(f.peakDebitWei)>0n&&integer(f.contingencyUSDC)>0n&&integer(f.replenishmentReserveUSDC)>0n)
 const shortage=(target,value)=>String(max(0n,target-integer(value)))
 const gaps={lpWHYPE:shortage(plan.lpBaseWHYPE,f.lpWHYPE),lpUSDC:String(plan.seedShortfallUSDC),
  hedgeInfoUSDC:shortage(protectedCash,f.freeInfoUSDC),hedgeReadUSDC:shortage(protectedCash,f.freeReadUSDC),
  indemnityUSDC:shortage(indemnity,f.committedUSDC),deskUSDC:shortage(desk,f.deskUSDC),
  executorWei:shortage(exec,f.executorWei),guardianWei:shortage(BigInt(gas.byRole.guardian),f.guardianWei),
  lpWei:shortage(BigInt(gas.byRole.lp),f.lpWei)}
 // The two available-margin readings cannot be added. The indemnity
 // is an obligation against the dedicated capital, not a second asset.
 return {...launch,scope:'FORK_AND_FUNDING_ONLY',expiresAt:Math.min(launch.expiresAt,f.at+p.maxAge*1000),
  plan:JSON.parse(JSON.stringify(plan,(_,v)=>typeof v==='bigint'?String(v):v)),
  gas,required:{lp:f.lp,replacementMarkUSDC:String(replacement),replenishmentPrincipalUSDC:String(principal),
   guardianWei:gas.byRole.guardian,lpWei:gas.byRole.lp,hedgeFreeUSDC:String(protectedCash),guaranteeUSDC:String(indemnity),
   deskUSDC:String(desk),executorWei:String(exec)},gaps,
  shortfalls:Object.keys(gaps).filter(k=>gaps[k]!=='0'),
  fundingSha256:sha(JSON.stringify(f)),realizedCompensation:false,capitalTransferred:false,executable:false}
}
module.exports={compare,prepare}
