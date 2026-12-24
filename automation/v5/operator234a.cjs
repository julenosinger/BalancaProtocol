'use strict'
// No credential or execution API. Prepare the existing Operator adapter and
// encode a bounded mandate only from explicit terms for separate wallet review.
const {check}=require('./finality.cjs')
const {Interface,ZeroAddress}=require('../readonly-ethers.mjs')
const {pinned}=require('./releases234.cjs')
const method=new Interface(['function configure(address agent,uint64 until,uint128 cap)'])
function configuration(p){
 pinned(p.chain,p)
 return {chain:p.chain,planHash:p.planHash,network:p.network,mandate:p.mandate,account:p.roles.account,
  operator:p.roles.operator,treasury:p.roles.treasury,name:'balanca-operator-'+p.network,entrypoint:'V5Operator',
  secretName:'OPERATOR_PRIVATE_KEY',requiredServices:['V5_EXECUTOR','V5_FINALITY'],journal:['v5_execution','v5_hedge_origin'],
  vars:{V5_PLAN:p.planHash,CHAIN_ID:String(p.chain),ENVIRONMENT:p.network,V5_ROLE:'operator',
   AUTOMATION_ENABLED:'false',DRY_RUN:'true',AUTO_HEDGE_ENABLED:'false',MAX_DAILY_WRITES:'0'},
  limits:{maxPosition:p.limits.maxPosition,dailyLimit:p.limits.dailyLimit,minMargin:p.limits.minMargin},
  needsOwner:['orderCapWei','expiresAtSeconds','gasCeiling','writesPerDay','IOC price and gas budget'],
  granted:false,maySign:false,maySend:false}
}
function prepare(p,s,{orderCapWei:cap,expiresAtSeconds:until,szDecimals},now=Date.now()){
 const config=configuration(p)
 check(s.verified&&s.chain===p.chain&&s.planHash===p.planHash&&s.amm===p.amm&&s.mandate===p.mandate&&s.account===p.roles.account&&
  s.treasury===p.roles.treasury&&s.operator===ZeroAddress&&s.epoch===s.roleEpoch&&s.active===('0x'+'0'.repeat(64))&&
  BigInt(s.pending)===0n,'CHANGED_MANDATE')
 require('./finality.cjs').fresh(s.block,now)
 check(Number.isSafeInteger(until)&&until>Math.max(now/1000,+s.block.timestamp)&&
  szDecimals===2&&typeof cap==='string'&&/^[1-9][0-9]{0,38}$/.test(cap)&&
  BigInt(cap)<=BigInt(s.maxPosition)&&BigInt(cap)<=BigInt(s.dailyLimit)&&BigInt(cap)%10n**BigInt(18-szDecimals)===0n,'OPERATOR_BOUNDS')
 return {config,reviewOnly:true,tx:{from:p.roles.treasury,to:p.mandate,value:'0x0',
  data:method.encodeFunctionData('configure',[p.roles.operator,until,cap])}}
}
// A separate wallet review can always revoke future proposals. It cannot
// cancel an IOC already at the exchange or clear unsettled accounting.
function revoke(p,s,now=Date.now()){
 const config=configuration(p)
 check(s.verified&&s.chain===p.chain&&s.planHash===p.planHash&&s.amm===p.amm&&s.mandate===p.mandate&&
  s.account===p.roles.account&&s.treasury===p.roles.treasury&&s.operator===p.roles.operator,'CHANGED_MANDATE')
 require('./finality.cjs').fresh(s.block,now)
 return {config,reviewOnly:true,pendingRecovery:BigInt(s.pending)!==0n||BigInt(s.active)!==0n,
  tx:{from:p.roles.treasury,to:p.mandate,value:'0x0',data:method.encodeFunctionData('configure',[ZeroAddress,0,0])}}
}
if(require.main===module){
 const p=require('./runtime234.cjs').plans()[process.argv[2]]
 check(p,'NETWORK_REQUIRED')
 process.stdout.write(JSON.stringify(configuration(p),null,2)+'\n')
}
module.exports={configuration,prepare,revoke}
