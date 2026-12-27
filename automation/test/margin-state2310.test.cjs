'use strict'
// Deterministic input to the same margin reader, evaluator and route guards as
// the live app. No signing, RPC, funding, secret, transport or grant is present.
const test=require('node:test'),assert=require('node:assert/strict')
const Margin=require('../activation21/margin236.cjs')
const Route=require('../activation21/route237.cjs')
const {profiles}=require('../networks.cjs')
const now=1798385957000
const amount=Route.quantity('10,00')
assert.equal(amount,Route.quantity('10.00'))
for(const network of ['mainnet','testnet']){
 const r=Route.scope(network),floor=BigInt(r.min)
 const {index}=profiles[network]
 const p={network,chain:r.chain,planHash:r.plan,roles:{account:r.user},source:{chain:r.source,asset:index}}
 const identity={chain:r.chain,hyper:r.source,account:r.user,plan:r.plan}
 const onChain={exists:true,balance:amount,native:1n,allowance:amount,block:{timestamp:now/1000}}
 const fixture=async({role='user',mode='default',free=floor,offline=false}={})=>{
  const universe=[]
  universe[index]={name:'HYPE',szDecimals:2,maxLeverage:5}
  const inputs={
   meta:{universe},userRole:{role},userAbstraction:mode,userFunding:[],spotClearinghouseState:{balances:[]},
   clearinghouseState:{time:now,assetPositions:[],crossMaintenanceMarginUsed:'0',
    marginSummary:{accountValue:String(free/1000000n)+'.'+String(free%1000000n).padStart(6,'0'),totalMarginUsed:'0'}}
  }
  const request=async (_,init)=>{
   const {type}=JSON.parse(init.body)
   if(offline&&type==='clearinghouseState')return new Response(null,{status:503})
   return Response.json(inputs[type])
  }
  const data=await Margin.read(p,request,now)
  return {...identity,...data,l1At:now,verified:true}
 }
 const evaluate=(a,free=a.free)=>Margin.evaluate(p,{
  ledger:{chain:r.chain,planHash:r.plan,verifiedDeployment:true,head:{timestamp:now/1000},
   vault:{account:r.user,inventory:'0',maxPosition:'0',minMargin:r.min,operator:r.operator,pending:'0'}},
  market:{dedicated:{at:now,position:'0',free,orders:0},
   prices:{hyperChain:r.source,index,asset:'HYPE',agree:true,time:now,infoAt:now,szDecimals:2,
    mark:'70000000000000000000',validSpread:true}}
 },a,now)
 const guard=(a,v=onChain)=>Route.intent(r,r.user,amount,a,v,false,now)
 const monitor=a=>Margin.replenish({p,clock:()=>now,db:{
  prepare:()=>({bind:()=>({first:async()=>null,run:async()=>assert.fail('No financial writes')})})
 },observe:async()=>({...a,floor:r.min})})
 test(network+' · registered does not imply permission or supported account mode',async()=>{
  const active=await fixture()
  assert.equal(active.registered,true)
  assert.equal(guard(active).kind,'deposit')
  assert.throws(()=>Route.intent(r,r.treasury,amount,active,onChain,false,now),/VERIFY_ACCOUNT_CONTROL/)
  const disabled=await fixture({mode:'disabled'})
  assert.equal(disabled.registered,true)
  assert.throws(()=>guard(disabled),/ACCOUNT_NOT_READY/)
 })
 test(network+' · no registration, neither source can override the other',async()=>{
  const missing=await fixture({role:'missing',free:0n})
  assert.equal(missing.registered,false)
  assert(evaluate(missing).flags.includes('ACCOUNT_UNCONFIRMED'))
  assert.throws(()=>guard(missing),/ACCOUNT_NOT_READY/)
  const active=await fixture()
  assert.throws(()=>guard(active,{...onChain,exists:false}),/ACCOUNT_NOT_READY/)
 })
 test(network+' · one micro-USDC below the floor stops automatic funding',async()=>{
  const a=await fixture({free:floor-1n}),x=evaluate(a)
  assert.equal(x.free,String(floor-1n))
  assert.equal(x.deficit,'1')
  assert(x.flags.includes('INSUFFICIENT_MARGIN'))
  assert(x.flags.includes('NO_AUTHORIZED_CAPITAL'))
  assert.equal(x.financialWrites,0)
  assert.equal(await monitor(a),'NO_AUTHORIZED_CAPITAL')
 })
 test(network+' · exact or surplus margin requires no replenishment',async()=>{
  for(const free of [floor,floor+1n]){
   const a=await fixture({free}),x=evaluate(a)
   assert.equal(x.deficit,'0')
   assert(!x.flags.includes('INSUFFICIENT_MARGIN'))
   assert(!x.flags.includes('NO_AUTHORIZED_CAPITAL'))
   assert.equal(x.financialWrites,0)
   assert.equal(await monitor(a),'SUFFICIENT')
  }
 })
 test(network+' · disagreeing observation or network identity is rejected',async()=>{
  const a=await fixture()
  assert.throws(()=>evaluate(a,String(floor+1n)),/POSITION_DISAGREEMENT/)
  assert.throws(()=>evaluate({...a,perp:'1'}),/POSITION_DISAGREEMENT/)
  assert.throws(()=>guard({...a,verified:false}),/UNVERIFIED_MARGIN/)
  assert.throws(()=>guard({...a,chain:network==='mainnet'?99801:99901}),/UNVERIFIED_MARGIN/)
 })
 test(network+' · unavailable feed and expired data fail closed, fresh data recovers',async()=>{
  await assert.rejects(fixture({offline:true}),/STALE_ACCOUNT/)
  const a=await fixture()
  assert.throws(()=>guard({...a,l1At:now-15000}),/STALE_SOURCE/)
  assert.throws(()=>evaluate({...a,at:now-15000}),/UNVERIFIED_OBSERVATION/)
  assert.equal(evaluate(a).free,String(floor))
  assert.equal(guard(a).kind,'deposit')
 })
}
