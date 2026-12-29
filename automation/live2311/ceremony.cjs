'use strict'
// Offline unsigned material only. Does not create a provider, sign or broadcast.
// Build the V5 sources with forge before running. See ceremony.test.cjs.
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const crypto=require('node:crypto')
const E=require('../../vault/node_modules/ethers')
const {config}=require('../../balances/common.js')
const {derive}=require('../v5/derive.cjs')
const root=path.resolve(__dirname,'../v5')
const owners=['deployer','guardian','witness','reconciler','reporter','verifier','independentAccount']
const digest=x=>crypto.createHash('sha256').update(x).digest('hex')
const excluded=[
 '0x66dEef80Fd98f52A44B3c25e4360ca31a3EC6633','0x363E6ca5e9df57E9CD34F8A28BB2E60DB59A2797',
 '0xC80648b76312C2F0D8867811e0a4488F6CA001F6','0xfb7DC6135B771FFA2F3A1825A6d5d377D7dDDE66',
 '0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC'
].map(x=>x.toLowerCase())
const contracts=['PublicLiquidity2311','AtomicAMM','AtomicMandate','AtomicProofs','NoRotation2311']
function build(revised){
 for(const [name,body] of Object.entries(derive()))
  assert.equal(fs.readFileSync(path.join(root,'src/generated',name+'.sol'),'utf8'),body,'source drift')
 const hashes={},artifacts={},sources={}
 for(const name of revised?['PublicLiquidity2311A',...contracts.slice(1),'OpeningReview2311A']:contracts){
  const file=name==='NoRotation2311'?'PublicLiquidity2311':name==='OpeningReview2311A'?'PublicLiquidity2311A':name
  const raw=fs.readFileSync(path.join(root,'out',file+'.sol',name+'.json'))
  const artifact=JSON.parse(raw.toString('utf8')),m=artifact.metadata,s=m.settings
  assert.equal(m.compiler.version,'0.8.30+commit.73712a01')
  assert(s.viaIR===true&&s.evmVersion==='paris'&&s.optimizer.enabled&&s.optimizer.runs===200)
  assert.equal(s.metadata.bytecodeHash,'none')
  assert.equal(s.compilationTarget['src/'+file+'.sol'],name)
  for(const [relative,input] of Object.entries(m.sources)){
   const source=path.resolve(root,relative)
   const srcDir=path.resolve(root,'src'),vaultDir=path.resolve(root,'../../vault')
   assert([srcDir,vaultDir].some(dir=>source===dir||source.startsWith(dir+path.sep)))
   assert(source.endsWith('.sol'))
   const content=fs.readFileSync(source)
   assert.equal(E.keccak256(content),input.keccak256,'stale source '+relative)
   sources[relative]=digest(content)
  }
  const init=artifact.bytecode.object,runtime=artifact.deployedBytecode.object
  assert(E.isHexString(init)&&E.isHexString(runtime))
  const len=E.dataLength(runtime)
  assert(len>0&&len<=24576&&E.dataLength(init)<=49152,'code limit')
  artifacts[name]={init,iface:new E.Interface(artifact.abi)}
  hashes[name]={artifactSha256:digest(raw),abiSha256:digest(JSON.stringify(artifact.abi)),
   initKeccak:E.keccak256(init),runtimeTemplateKeccak:E.keccak256(runtime),runtimeBytes:len}
 }
 return {hashes,sources,artifacts}
}
function plan(input,revised){
 const priceKey=revised?'priceCeiling':'bootstrapPrice'
 const price=input[priceKey]
 assert.deepEqual(Object.keys(input).sort(),[...owners,'chain','nonce',priceKey].sort(),'unexpected input')
 assert(input.chain===99901||input.chain===99801,'chain')
 assert(Number.isSafeInteger(input.nonce)&&input.nonce>=0&&input.nonce<=Number.MAX_SAFE_INTEGER-4,'nonce')
 assert(typeof price==='string'&&/^[1-9][0-9]{0,38}$/.test(price)&&BigInt(price)<2n**128n,'micro-USDC price')
 if(revised)assert(BigInt(price)<=200000000n,'opening ceiling')
 const chain=input.chain,c=config[chain===99901?'mainnet':'testnet']
 const roles=Object.fromEntries(owners.map(k=>{
  assert(/^0x[0-9a-fA-F]{40}$/.test(input[k]),'address')
  const value=E.getAddress(input[k])
  assert(BigInt(value)>65535n&&!excluded.includes(value.toLowerCase()),'reserved address')
  return [k,value]
 }))
 const {deployer,guardian,witness,reconciler,reporter,verifier,independentAccount}=roles
 if(revised){
  const protectedRoles=require('../v5/releases234.cjs').record(chain).input
  assert(!Object.values(roles).includes(E.getAddress(protectedRoles.account)),'shared V5 risk account')
 }
 const [controller,market,mandate]=[0,1,2].map(i=>E.getCreateAddress({from:deployer,nonce:input.nonce+i}))
 const proofs=E.getCreateAddress({from:market,nonce:1})
 const review=revised?E.getCreateAddress({from:controller,nonce:1}):null
 const inert=E.getCreateAddress({from:controller,nonce:revised?2:1})
 const predicted=[controller,market,mandate,proofs,inert,...(review?[review]:[])]
 const addresses=[...Object.values(roles),c.eWrap,c.eUsdc,...predicted].map(x=>x.toLowerCase())
 assert(new Set(addresses).size===addresses.length&&!addresses.some(a=>excluded.includes(a)),'collision')
 const {artifacts,hashes,sources}=build(revised)
 const controllerName=revised?'PublicLiquidity2311A':'PublicLiquidity2311'
 const actions=[]
 function create(name,args,expected){
  const {init,iface}=artifacts[name]
  const data=E.concat([init,iface.encodeDeploy(args)])
  assert(E.dataLength(data)<=49152,'creation size')
  actions.push({name,chain,from:deployer,to:null,expected,nonce:input.nonce+actions.length,
    args,value:'0',bytes:E.dataLength(data),dataHash:E.keccak256(data),data})
 }
 create(controllerName,[c.eWrap,c.eUsdc,guardian,witness,reconciler,reporter,verifier,independentAccount,price],controller)
 create('AtomicAMM',[c.eWrap,c.eUsdc,controller,guardian,reporter,verifier,'40000000000000000','5000000000000000'],market)
 create('AtomicMandate',[market,independentAccount,reconciler],mandate)
 const args=[market,mandate],data=artifacts[controllerName].iface.encodeFunctionData('activate',args)
 actions.push({name:'activate',chain,from:deployer,to:controller,nonce:input.nonce+3,args,value:'0',dataHash:E.keccak256(data),data})
 const abi=E.AbiCoder.defaultAbiCoder()
 const marketId=E.keccak256(abi.encode(['string','uint256','address','address','address'],
  ['Balanca.Position.v1',chain,market,c.eWrap,c.eUsdc]))
 const profile={market,controller,mandate,proofs,inert,marketId,
  roleDomain:{name:'Balanca.Atomic',version:'5',chainId:chain,verifyingContract:proofs},
  witnesses:{'Witness.Info':witness,'Reconciler.L1Read':reconciler,'Reporter.Info':reporter,'Verifier.L1Read':verifier},
  account:independentAccount,operator:E.ZeroAddress,externalChain:c.hyperChain,asset:chain===99901?159:135,
  arbSys:E.getAddress('0x'+(100).toString(16).padStart(40,'0')),anchorLimit:256,
  firstObservation:'reconcileAtomic with two independent fresh position attestations, flat position and at least 10 USDC external free margin',
  subsequentTrades:'swapAtomic with all four proofs bound to the new domain'}
 if(revised)Object.assign(profile,{
  review,priceCeiling:price,maxInventory:'50000000000000000',maxGrossExposure:'50000000000000000',
  maxResidual:'50000000000000000',maxSkew:'40000000000000000',maxSize:'5000000000000000',
  dailyVolumeLimit:'20000000000000000',minMargin:'10000000',holdSeconds:0,providerMarginRequired:false,permissionlessExit:true,hedgeExecution:false,
  firstObservation:'prime on controller with all four proofs, trader=controller, <=15 s from first source until join',
  subsequentTrades:'wallet-paid swapAtomic on this market only, never the original settlement'
 })
 const manifestHash=E.keccak256(abi.encode(['string','uint256','address','uint256',revised?'address[6]':'address[5]','bytes32[4]'],
   [revised?'PROMMX.2311A.unsigned':'PROMMX.2311.unsigned',chain,deployer,input.nonce,predicted,actions.map(x=>x.dataHash)]))
 return {state:'UNSIGNED_OFFLINE_ONLY',chain,roles,profile,actions,manifestHash,
  compiler:{version:'0.8.30+commit.73712a01',optimizerRuns:200,viaIR:true,evmVersion:'paris',bytecodeHash:'none'},
  hashes,sources,authorization:null,gasBudget:null,
  requirements:['Verify addresses, live token implementations, free account, deployer nonce and empty CREATE targets on two RPCs.',
   'Check exact reviewed artifacts, constructor-dependent immutables and each final receipt before the next step.',
   'Require separate economic and administrative approval. No transfer, approval, deposit or swap is part of this plan.',
   'Disable LP writes until pinned runtime hashes and new proof profiles are verified. Existing V5 and 239 cannot serve this domain.']}
}
function ceremony(input){return plan(input,false)}
function ceremony2311a(input){return plan(input,true)}
function fixture(chain=99901){
 return {chain,nonce:0,bootstrapPrice:'70000000',...Object.fromEntries(owners.map((role,i)=>
  [role,E.getAddress('0x'+(1000000+i).toString(16).padStart(40,'0'))]))}
}
if(require.main===module){
 const file=process.argv[2]
 assert(file,'Pass a public JSON input path or --local-fixture')
 const example=file==='--local-fixture'
 const p=ceremony(example?fixture():JSON.parse(fs.readFileSync(file,'utf8')))
 if(example)p.state='SYNTHETIC_ADDRESSES_TEST_ONLY_DO_NOT_SUBMIT'
 process.stdout.write(JSON.stringify(p,null,2)+'\n')
}
module.exports={ceremony,fixture,ceremony2311a}
