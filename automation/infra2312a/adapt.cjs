'use strict'
// Offline only. Authenticate the base and the three installed inputs independently.
// No private module is read by CI or copied into this repository.
const {createHash}=require('node:crypto')
const stage=require('../live2312a/stage.cjs')
const old=require('../live2311/stage-executor.cjs')
const digest=s=>createHash('sha256').update(s).digest('hex')
const policyHash=require('../../reports/prommx-2312a/expiration/measurements.json').artifacts['policy2312a.mjs'].active
const imports=[
 "import {env as envBudget2312a} from 'cloudflare:workers'",
 "import {guarded as guard2312a} from './guarded.mjs'",
 "const read2312a=guard2312a(()=>envBudget2312a.RPC_CAPACITY,'executor',undefined,undefined,true,'mainnet')"
].join('\n')+'\n'
function changes(){
 const rpc="    await governor.start(pause)\n    try{res=await fetch(url,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json'},"
 const quote=old.changes[1][0]
 const info="const r=await fetch('https://api.hyperliquid.xyz/info',"
 return [[rpc,rpc.replace('start(pause)','start(pause,batch)').replace('await fetch(','await read2312a(')],
  [info,info.replace('await fetch(','await read2312a(')],
  [quote,quote+"\n  if(mode2312())books.rememberHead(b,t.frame)"]]
}
function prepare(originalCore,originalGate,installedCore,installedGate,installedPolicy){
 const base=stage.patch(originalCore,originalGate)
 if(base.core!==installedCore||base.gate!==installedGate||digest(installedPolicy)!==policyHash)throw Error('INSTALLED_SOURCE_DRIFT')
 const core=imports+stage.edits(base.core,changes())
 return {core,gate:base.gate,coreSha256:digest(core),gateSha256:digest(base.gate)}
}
module.exports={prepare,changes,imports}
