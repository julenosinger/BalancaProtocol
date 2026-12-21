'use strict'
// Compose the existing preflight, Anvil budget and finalized verifier. No signer or send method.
const R=require('../readiness.cjs'),B=require('./budget.cjs')
const {context}=require('../fleet.cjs')
const {inspect}=require('./assets.cjs')
const {check,reason}=require('../config.cjs')
const {stringify}=require('../cycle.cjs')
const O=require('../../vault/operations.cjs')
const C=require('../chain.cjs')
const usdcCode='0x487e3e7ba0f6ef76ccd39c373954f0edcdfe15c8817bdca4ef73f6df3963e694'
const wrapCode='0x5706be52f64875fee65a2cec0d80e47a23d8793cbe85d214b48445e2d05f5353'
function topology(key){
 const {c,scope}=context(key)
 check(c.family==='Elysium','WRONG_CHAIN')
 const name=role=>'balanca-'+role+'-'+key
 return {chain:c.chain,namespace:scope.namespace,provisionedByThisTool:false,
  coordinator:name('automation'),database:name('automation')+'-db',durableObject:'MarketCycle',
  privateServices:{WITNESS:name('witness'),RECONCILER:name('reconciler')},privatePublicRoutes:[],
  coordinatorRpcBinding:key==='mainnet'?'ALCHEMY_MAINNET_API_KEY':'ALCHEMY_API_KEY',
  signerSecretsOnCoordinator:false,initialOperator:'revoked',initialMarket:'paused'}
}
function bind(key,profile){
 const {network}=require('../networks.cjs').profile(profile)
 check(network.env===key&&profile.writesPerDay===0,'WRONG_ENVIRONMENT')
 return {CHAIN_ID:String(profile.chain),AMM_ADDRESS:profile.amm,HEDGE_MANDATE_ADDRESS:profile.mandate,
  MARKET_ID:profile.market,DEDICATED_ACCOUNT:profile.account,ENVIRONMENT:'elysium-'+key+'-dry-run',
  GAS_CEILING:String(profile.gasCeiling),AUTOMATION_ENABLED:'false',DRY_RUN:'true',AUTO_HEDGE_ENABLED:'false',MAX_DAILY_WRITES:'0'}
}
function match(key,assets,hashes){
 const {c}=context(key),{USDC,WHYPE}=assets.tokens
 check(assets.chain===c.chain&&USDC.address===c.usdc&&WHYPE.address===c.wrapped&&
  USDC.decimals===6&&WHYPE.decimals===18&&USDC.hash===usdcCode&&WHYPE.hash===wrapCode&&
  hashes.usdc===usdcCode&&hashes.wrapped===wrapCode,'TOKEN_MISMATCH')
}
function cost(key,input,lab,plan){
 const {gas,price,balance}=plan.firstCreation
 const comparison=B.compare(key,input,lab,String(price))
 check(comparison.planHash===B.fingerprint(plan),'INTENT_MISMATCH')
 // The first CREATE has a direct estimate. Never reduce the local allowance on a cheaper reading.
 const extra=gas>comparison.steps[0].estimate?gas-comparison.steps[0].estimate:0n
 const scenarioWei=(comparison.estimate+extra)*price
 check(balance>=scenarioWei,'INSUFFICIENT_SCENARIO_GAS')
 return {comparison,scenarioWei,remainingWei:balance-scenarioWei,publicTotal:null}
}
async function run(key,mode,input,proof,read){
 check(['testnet','mainnet'].includes(key)&&['inspect','plan','verify'].includes(mode),'WRONG_ENVIRONMENT')
 const {c}=context(key)
 const call=(method,params=[])=>{
  check(/^eth_(?:chainId|call|getCode|getStorageAt|getBalance|getBlockByNumber|getTransactionByHash|getTransactionReceipt|getTransactionCount|gasPrice|estimateGas)$/.test(method),'READ_ONLY')
  return read(method,params)
 }
 const assets=await inspect(key,call)
 const wrapper=async b=>{
  const impl=await O.verifyWrap({c,base:{token:c.wrapped},raw:call},b.number)
  await C.canonical(call,b)
  return impl
 }
 const implementation=await wrapper(assets.block)
 match(key,assets,{wrapped:assets.tokens.WHYPE.hash,usdc:assets.tokens.USDC.hash})
 const report={assets,implementation,proposed:topology(key),writes:0,maySign:false}
 if(mode==='inspect')return report
 if(mode==='plan'){
  const plan=await R.prepare(key,input,call)
  match(key,assets,plan.codes)
  check(await wrapper(plan.block)===implementation,'TOKEN_MISMATCH')
  return {...report,plan,cost:cost(key,input,proof,plan)}
 }
 const result=await R.verify(key,input,proof,call)
 match(key,assets,{wrapped:result.profile.code.base,usdc:result.profile.code.usd})
 check(await wrapper(result.block)===implementation,'TOKEN_MISMATCH')
 return {...report,result,vars:bind(key,result.profile)}
}
if(require.main===module)(async()=>{
 const [key,mode='inspect',file,artifact]=process.argv.slice(2)
 const load=f=>f&&JSON.parse(require('node:fs').readFileSync(f,'utf8'))
 const registry=require('../../multi/registry.js')
 const call=registry.rpc(registry.get(key),AbortSignal.timeout(150000),undefined,'verify')
 console.log(stringify(await run(key,mode,load(file),load(artifact),call)))
})().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={run,topology,bind,match,cost}
