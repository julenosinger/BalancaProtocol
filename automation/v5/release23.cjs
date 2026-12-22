'use strict'
// Reproduce the immutable unsigned wallet package after forge build and Anvil rehearsal.
const fs=require('node:fs'),E=require('../../vault/node_modules/ethers')
const {check}=require('./finality.cjs'),{plan,artifact}=require('./plan.cjs')
const {expected}=require('../activation21/events.cjs'),{config}=require('../../balances/common')
const {pins}=require('../config.cjs')
function release(input,key,run,ceilings){
 const p=plan(key,input),c=config[key]
 check(run.scope==='ANVIL_ONLY'&&run.planHash===p.planHash&&ceilings.gas.length===8&&
  ceilings.gas.every((n,i)=>Number.isSafeInteger(n)&&n>run.gas[i]),'REHEARSAL_REQUIRED')
 const iface=n=>new E.Interface(artifact(n).abi)
 const a=iface('AtomicAMM'),h=iface('AtomicMandate'),genesis=expected(p)
 const actions=p.actions.map((step,i)=>{
  const abi=step.to===p.amm||!i?a:h
  const logs=genesis[i].map(([name,values])=>abi.encodeEventLog(abi.getEvent(name),values))
  const args=i===0?[c.eWrap,c.eUsdc,input.treasury,input.guardian,input.reporter,input.verifier,input.target,input.maxSize]:
   i===1?[p.amm,input.account,input.reconciler]:Array.from(abi.decodeFunctionData(step.name,step.data))
  return {...step,gas:ceilings.gas[i],args,logs}
 })
 check(![p.amm,p.mandate,p.proofs].some(x=>[pins.amm,pins.mandate,c.eWrap,c.eUsdc].includes(x)),'FORBIDDEN_TARGET')
 return {...p,flag:'EXPERIMENTAL_UNDEPLOYED',actions,priceCapWei:ceilings.price,estimates:run.gas,
  expectedRuntime:run.hashes,genesis:run.genesis,tokens:[c.eWrap,c.eUsdc],rpc:c.elysium,
  source:key==='testnet'?{chain:998,asset:135}:{chain:999,asset:159}}
}
function standard(){
 const sources={}
 let settings
 for(const name of ['AtomicAMM','AtomicMandate','AtomicProofs']){
  const m=artifact(name).metadata
  settings={...m.settings,outputSelection:{'*':{'*':['abi','evm.bytecode','evm.deployedBytecode']}}}
  delete settings.compilationTarget
  for(const [key,entry] of Object.entries(m.sources)){
   const content=fs.readFileSync(__dirname+'/'+key,'utf8')
   check(E.id(content)===entry.keccak256,'SOURCE_DRIFT')
   sources[key]={content}
  }
 }
 return {language:'Solidity',settings,sources}
}
if(require.main===module){
 const [arg]=process.argv.slice(2)
 const data=arg==='standard'?standard():release(require('./testnet23.json'),'testnet',JSON.parse(fs.readFileSync(arg,'utf8')),
  {gas:[10200000,5000000,200000,200000,200000,200000,200000,200000],price:'120000000'})
 console.log(JSON.stringify(data,(_,x)=>typeof x==='bigint'?String(x):x,2))
}
module.exports={release,standard}
