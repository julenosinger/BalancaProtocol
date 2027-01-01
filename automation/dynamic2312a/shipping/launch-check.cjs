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
 a.equal(r.settlementExecutor,p.executor);a.equal(r.runtimeBytes,build.templateBytes)
 const codeHash=verifyRuntime(E,build,template,r)
 a.deepEqual([r.supply,r.reserveWHYPE,r.reserveUSDC,r.valueWei],['0','0','0','0'])
 a.ok([r.gasUsed,p.gasLimit,p.maxFeeWei,r.balanceWei,r.requiredFeeWei].every(n=>typeof n==='string'&&/^[1-9][0-9]{0,76}$/.test(n)))
 const maxCostWei=BigInt(p.gasLimit)*BigInt(p.maxFeeWei)
 a.ok(BigInt(r.requiredFeeWei)<=BigInt(p.maxFeeWei))
 a.ok(BigInt(r.gasUsed)<=BigInt(p.gasLimit)&&maxCostWei<=BigInt(r.balanceWei))
 return {scope:'FORK_COMPARISON_ONLY',chain:99901,anchor:r.anchor,market,pool,lpToken:pool,
  initSha256,initBytes:length,codeHash,runtimeSha256:r.runtimeSha256,maxCostWei:String(maxCostWei),
  height:r.height,observedAt:times,expiresAt:Math.min(...times)+p.maxAge*1000,
  simulationGas:r.gasUsed,requiredFeeWei:r.requiredFeeWei,gasLimit:p.gasLimit,maxFeeWei:p.maxFeeWei,
  independentReviewRequired:true,approved:false,deploymentAllowed:false,transactions:[]}
}
module.exports={compare}
