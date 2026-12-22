'use strict'
// Disposable Anvil only. Registered token locations receive mock code in RAM.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const R=require('../readiness.cjs')
const {context}=require('../fleet.cjs')
const {stringify}=require('../cycle.cjs')
const pin=require('../../vault/forge-build.json')
const provider=new E.JsonRpcProvider('http://127.0.0.1:18677',undefined,{cacheTimeout:-1,batchMaxCount:1})
provider.pollingInterval=15
const call=(m,p=[])=>provider.send(m,p)
async function run(){
 const key=process.argv[2],{c}=context(key)
 assert(['mainnet','testnet'].includes(key))
 assert.match(await call('web3_clientVersion'),/anvil/i)
 assert.equal(Number(await call('eth_chainId')),c.chain)
 assert.equal(await provider.getBlockNumber(),0)
 const token= require('../../vault/compile.cjs').Mock
 const signer=await provider.getSigner(0)
 for(const [a,d] of [[c.usdc,6],[c.wrapped,18]]){
  if(a===c.wrapped&&process.env.WRAP_LAB_DIR&&process.env.LIQUIDITY_LAB==='1'){
   const O=require('../../vault/operations.cjs')
   const fixture=require(require('node:path').resolve(process.env.WRAP_LAB_DIR,'runtime-'+key+'.json'))
   const {word,slot,proxyCode,code}=fixture
   assert.equal(fixture.chain,c.chain)
   assert.equal(fixture.token,c.wrapped)
   assert.equal(slot,O.slot)
   const impl=await O.verifyWrap({c,base:{token:a},raw:async(m,[addr])=>
    m==='eth_getStorageAt'?word:addr===a?proxyCode:code},'latest')
   await call('anvil_setCode',[a,proxyCode])
   await call('anvil_setCode',[impl,code])
   await call('anvil_setStorageAt',[a,slot,word])
   // The pinned WHYPE implementation stores decimals in slot 56. Keep balances empty.
   await call('anvil_setStorageAt',[a,E.toBeHex(56,32),E.toBeHex(18,32)])
   await call('anvil_setStorageAt',[a,E.toBeHex(BigInt(E.id('eip1967.proxy.admin'))-1n,32),E.toBeHex(0x100012n,32)])
   continue
  }
  const t=await new E.ContractFactory(token.abi,token.bytecode,signer).deploy(d)
  await t.waitForDeployment()
  await call('anvil_setCode',[a,await provider.getCode(t.target)])
 }
 const input=process.argv[3]?JSON.parse(require("node:fs").readFileSync(process.argv[3],"utf8")):Object.fromEntries(R.roles.map(k=>[k,E.Wallet.createRandom().address]))
 const keys=process.env.ORACLE_LAB==='1'?{reporter:E.Wallet.createRandom(),verifier:E.Wallet.createRandom()}:null
 if(keys){
  assert(!process.argv[3])
  for(const k of Object.keys(keys))input[k]=keys[k].address
 }
 const atomic=process.env.ATOMIC_LAB==='1'
 const observers=atomic?[E.Wallet.createRandom(),E.Wallet.createRandom()]:[]
 if(atomic){
  assert(!process.argv[3])
  input.witness=observers[0].address
  input.reconciler=observers[1].address
 }
 await call('anvil_setBalance',[input.treasury,E.toQuantity(10n**20n)])
 await call('anvil_impersonateAccount',[input.treasury])
 if(process.argv[3]){R.plan(key,input);await call('anvil_setNonce',[input.treasury,E.toQuantity(input.nonce)])}
 else Object.assign(input,{chain:c.chain,nonce:'0',target:'1000000000000000000',maxSize:'100000000000000000',minInventory:'0',
 maxInventory:'2000000000000000000',maxGrossExposure:'2000000000000000000',maxSkew:'1000000000000000000',
 dailyVolumeLimit:'10000000000000000000',maxPosition:'2000000000000000000',maxResidual:'200000000000000000',
 minMargin:'10000000',dailyLimit:'10000000000000000000'})
 const p=await R.prepare(key,input,call)
 const manifest={schema:'contractforge.deployment/v1',contracts:[]}
 const steps=[],gas=[]
 for(const action of p.actions){
  const tx={from:action.from,data:action.data,nonce:E.toQuantity(action.nonce)}
  if(action.to)tx.to=action.to
  tx.gas=await call('eth_estimateGas',[tx])
  gas.push({name:action.name,estimate:BigInt(tx.gas),dataHash:action.dataHash})
  const hash=await call('eth_sendTransaction',[tx])
  let rec
  for(let i=0;i<80&&!rec;i++){
   rec=await call('eth_getTransactionReceipt',[hash])
   if(!rec)await new Promise(r=>setTimeout(r,25))
  }
  assert(rec&&rec.transactionHash===hash,'LOCAL_RECEIPT_UNAVAILABLE')
  assert.equal(rec.status,'0x1')
  require('../activation21/events.cjs').verifyEvents(p,steps.length,rec)
  steps.push([action.name,Number(rec.gasUsed)])
  if(action.to)continue
  const name=action.name,contract=name+'.sol:'+name,a=pin.contracts[contract]
  const args=name==='BalancaAMM'?[c.wrapped,c.usdc,input.treasury,input.guardian,input.reporter,input.verifier,input.target,input.maxSize]:
   [p.amm,input.account,input.reconciler]
  const address=E.getAddress(rec.contractAddress)
  const intent={...pin.info,contract,constructorArguments:args,wallet:input.treasury,chainId:c.chain,
   creationBytecodeHash:E.keccak256(a.creation),initCodeHash:E.keccak256(action.data)}
  const deploymentId=E.sha256(E.toUtf8Bytes(JSON.stringify(Object.fromEntries(Object.entries(intent).sort(([a],[b])=>a<b?-1:1))))).slice(2)
  manifest.contracts.push({...intent,deploymentId,contractName:name,version:4,protocolRevision:pin.revision,
   ...(name==='HedgeMandate'?{positionMaxAge:300}:{}),network:c.family+' '+c.name,environment:c.env,address,
   abi:a.abi,runtimeBytecodeHash:E.keccak256(await provider.getCode(address)),transactionHash:hash,
   deploymentBlock:Number(rec.blockNumber),blockHash:rec.blockHash,explorerURL:c.explorer+'/address/'+address,verificationStatus:'receipt-and-runtime'})
 }
 const liquidity=process.env.LIQUIDITY_LAB==='1'
 await call('anvil_mine',['0x42',liquidity?'0x0':'0x1'])
 const result=await R.verify(key,input,manifest,call)
 assert.equal(result.profile.amm,p.amm)
 assert.equal(result.profile.operator,E.ZeroAddress)
 if(key==='mainnet')assert.deepEqual(R.hydrate(JSON.parse(stringify(result.profile))),result.profile)
 const estimate=gas.reduce((n,x)=>n+x.estimate,0n),used=steps.reduce((n,x)=>n+BigInt(x[1]),0n)
 assert(estimate>=used)
 const price=process.argv[4]?BigInt(process.argv[4]):null
 if(price!==null)assert(price>0n)
 console.log(stringify({labOnly:true,profile:result.profile,planHash:require('../audit/budget.cjs').fingerprint(p),chain:c.chain,steps,scope:result.scope,gas,estimate,used,
  indicativeWei:price===null?null:estimate*price,assumedGasPriceWei:price,maySign:false,
  ...(process.argv[3]?{labManifest:manifest}:{} )}))
 if(liquidity)await require('./liquidity-local.cjs')({input,c,provider,manifest,call,keys,p:result.profile,observers})
 if(atomic)await require('./atomic19.cjs')({provider,call,observers,p})
 await assert.rejects(R.verify(key,{...input,minMargin:String(BigInt(input.minMargin)+1n)},manifest,call),/STATE_MISMATCH/)
}
run().catch(e=>{console.error(e.message.slice(0,170),e.stack.split('\n').filter(x=>x.includes('automation/')).slice(-3));process.exitCode=1}).finally(()=>provider.destroy())
