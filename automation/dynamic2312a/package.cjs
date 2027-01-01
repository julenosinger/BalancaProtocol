'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const E=require('../../vault/node_modules/ethers')
const dir=process.argv[2]
const write=(file,value)=>fs.writeFileSync(path.join(dir,file),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n')
const hash=value=>crypto.createHash('sha256').update(value).digest('hex')
const build=JSON.parse(fs.readFileSync('out/MainnetPropAMM.sol/MainnetPropAMM.json'))
const bytecode=build.bytecode.object
const runtime=build.deployedBytecode.object
if(E.dataLength(runtime)>24576||E.dataLength(bytecode)>49152)throw Error('size')
const files=['SignedMainnetPropAMM','MainnetPropAMM','DynamicMarket','Inventory','Evidence','ShareVault']
for(const n of files){
 const d=JSON.parse(fs.readFileSync('out/'+n+'.sol/'+n+'.json'))
 write(n+'.abi.json',d.abi)
 write(n+'.sol',fs.readFileSync('src/'+n+'.sol','utf8'))
}
write('ElysiumGate.abi.json',JSON.parse(fs.readFileSync('out/MainnetPropAMM.sol/ElysiumGate.json')).abi)
for(const file of ['evidence-read.cjs','startup.cjs','signed-source.cjs','test/Signed.t.sol','mainnet.cjs','recover.cjs','runtime.cjs','test/Mainnet.t.sol','probe.cjs','observation.cjs','client.cjs','adapter.cjs','panel.cjs','foundry.toml','README.md','client.test.cjs','test/Fixture.sol','test/Dynamic.t.sol','test/Accounting.t.sol','local.cjs','browser.cjs','build.sh','package.cjs'])
 if(fs.existsSync(file))write(path.basename(file),fs.readFileSync(file,'utf8'))
write('creation.hex',bytecode)
write('runtime-template.hex',runtime)
const manifest={status:'DEVELOPMENT_ONLY',commit:process.env.GITHUB_SHA,network:'Mainnet 99901 only, blocked. No deployment approval.',
 compiler:'0.8.30 viaIR Paris 200 runs',openzeppelin:'5.4.0',creationBytes:E.dataLength(bytecode),
 creationSHA256:hash(E.getBytes(bytecode)),creationKeccak256:E.keccak256(bytecode),
 templateSHA256:hash(E.getBytes(runtime)),immutableReferences:build.deployedBytecode.immutableReferences,
 constructor:build.abi.find(x=>x.type==='constructor'),
 order:['WHYPE','USDC','guardian','isolated hedge account','witness','reconciler','reporter','verifier'],
 excluded:'First entry is the active protected mandate account. Include every other historical or reserved hedge account.',
 blockers:['Mainnet EL1Read and EL1Write not verified. No authorized hedge, native private capacity or proof integration','Independent security audit and operational authorization pending',
 'Confirm accounts, roles, chain and nonce before computing initcode, predicted address, live runtime hash, gas and total cost.',
 'New market has no reserves until voluntary new deposits. No automatic migrations or hedge orders.'],
 transactions:[],authorized:false}
const alt=JSON.parse(fs.readFileSync('out/SignedMainnetPropAMM.sol/SignedMainnetPropAMM.json'))
const creation=alt.bytecode.object,template=alt.deployedBytecode.object
if(E.dataLength(template)>24576||E.dataLength(creation)>49152)throw Error('Signed size')
write('signed-creation.hex',creation)
write('signed-runtime-template.hex',template)
manifest.signedAlternative={name:'SignedMainnetPropAMM',chain:99901,authorized:false,nativeFallback:false,
 constructor:alt.abi.find(x=>x.type==='constructor'),creationSHA256:hash(E.getBytes(creation)),
 creationBytes:E.dataLength(creation),templateSHA256:hash(E.getBytes(template)),templateBytes:E.dataLength(template),
 immutableReferences:alt.deployedBytecode.immutableReferences,
 pending:['Dedicated hedge, four independent proofs, risk policy and cold-start fee review','Audit, authorization, installation and real receipts']}
manifest.signedAlternative.activation={startsPaused:true,requiresGuardianRelease:true,requiresSeparateTradingRelease:true,immutableExecutor:true,enabled:false,proofs:4,queueIntegrated:false,readBudgetIntegrated:false,
 verifiedHedge:false,initialCompensationApproved:false,releaseAudit:null,requires:'signedAdmission plus authoritative private review and settlement checks'}
manifest.network='Elysium Mainnet 99901. No active route. No deployment approval.'
manifest.native={name:'MainnetPropAMM',requires:['EL1Read LIVE','EL1Write and hedge verified separately'],fallback:false}
manifest.release={chain:99901,selected:null,approved:false,deployer:null,nonce:null,predictedAddress:null,
 settlementExecutor:null,roleAddresses:null,hedgeAccount:null,policy:null,constructorArguments:null,initcode:null,runtimeHash:null,
 gasEstimate:null,maxCost:null,receipt:null,sharedChanges:[],financialWrites:[],
 approvals:[
  {scope:'executor',target:'prommx-239-executor-mainnet',enabled:false},
  {scope:'creation',target:'SignedMainnetPropAMM',startsPaused:true,enabled:false},
  {scope:'liquidity',target:'PMX-LP',sameContract:true,tradingEnabled:false,enabled:false},
  {scope:'hedge',requiresIndependentCapital:true,enabled:false},
  {scope:'bilateral',requiresCurrentRevision:true,enabled:false}],
 gates:['Independent security and economic reviews','Verified sources, candles and live hedge segregation',
 'Full private capacity rehearsal and authorization','Pin roles, deployer, nonce, initcode and both RPC budgets',
 'Owner authorization before installation','No source change during review, settlement or recovery'],
 recovery:['Stop new admission only on affected market under approval','Preserve withdrawal, orders, queue, proofs, nonces and receipts',
  'Reconcile original hashes before any further action','Restore only approved software. Finalized transfers are irreversible.']}
write('deployment-readiness.json',manifest)
write('build-only.json',manifest)
console.log('PACKAGE_SIGNED',manifest.signedAlternative.creationSHA256,E.dataLength(creation),manifest.signedAlternative.templateSHA256,E.dataLength(template))
console.log('PACKAGE_CREATION',manifest.creationSHA256,manifest.creationBytes)
console.log('PACKAGE_TEMPLATE',manifest.templateSHA256,E.dataLength(runtime))
// Keep both signed Anvil sizes in the evidence seal, including all of
// the second cycle's receipts. Only accept regular files and directories.
function inventory(prefix=''){
 const names=[]
 for(const item of fs.readdirSync(path.join(dir,prefix),{withFileTypes:true})){
  if(/[\\\r\n]/.test(item.name))throw Error('EVIDENCE_NAME')
  const n=prefix+item.name
  if(item.isDirectory())names.push(...inventory(n+'/'))
  else if(item.isFile())names.push(n)
  else throw Error('EVIDENCE_TYPE')
 }
 return names
}
// Only the local test records and the public price sample. Include the
// projection under the same checksum as all other build artifacts.
const loadEvidence=f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'))
const samples=[loadEvidence('local-signed-99901.json'),loadEvidence('signed-002/local-signed-99901.json')]
const gasProjection=require('./shipping/mainnet-rehearsal.cjs').summarize(samples,loadEvidence('mainnet-read.json').fees)
write('local-gas.json',gasProjection)
const budget=require('./shipping/mainnet-rehearsal.cjs').budget(gasProjection)
write('launch-budget.json',budget)
console.log('LAUNCH_BUDGET_2312A '+JSON.stringify(budget))
console.log('PUBLIC_GAS_2312A '+JSON.stringify(gasProjection))
// Public local constructor. The mock run does not populate release
// parameters or confer any authority to instantiate a market.
const proof=require('./shipping/candidate-identity.cjs').inspect(E,alt,fs.readFileSync(path.join(dir,'foundry.txt'),'utf8'))
write('signed-rehearsal.json',proof)
write('InstallRehearsal.t.sol',fs.readFileSync('test/InstallRehearsal.t.sol','utf8'))
write('candidate-identity.cjs',fs.readFileSync('shipping/candidate-identity.cjs','utf8'))
write('mainnet-rehearsal.cjs',fs.readFileSync('shipping/mainnet-rehearsal.cjs','utf8'))
console.log('PUBLIC_CONSTRUCTOR_2312A '+JSON.stringify(proof))
for(const name of ['launch-check.cjs','liquidity-mainnet.md','lp-ledger.cjs'])
 write(name,fs.readFileSync('shipping/'+name,'utf8'))
const sealedFiles=inventory().sort()
for(const name of ['signed-coverage.json','signed-002/signed-coverage.json'])
 if(!sealedFiles.includes(name))throw Error('MISSING_CYCLE')
write('SHA256SUMS',sealedFiles.map(n=>hash(fs.readFileSync(path.join(dir,n)))+'  '+n+'\n').join(''))
