'use strict'
// Offline assembler for installed revisions. Original bytes and the expected digest
// manifest stay with the operator. The function does not access Cloudflare or write files.
const {createHash}=require('node:crypto')
const {edits}=require('../live2312a/stage.cjs')
const {wrap}=require('./compose.cjs')
const digest=s=>createHash('sha256').update(s).digest('hex')
const header="import {env as envBudget2312a} from 'cloudflare:workers'\nimport {guarded as guard2312a,readControl} from './guarded.mjs'\nconst read2312a=guard2312a(()=>envBudget2312a.RPC_CAPACITY,'executor',undefined,undefined,true,'mainnet')\n"
const changes=[
 [
  "    await governor.start(pause)\n    try{res=await fetch(url,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json'},",
  "    await governor.start(pause,batch)\n    try{res=await read2312a(url,{method:'POST',redirect:'error',signal,headers:{'content-type':'application/json'},"
 ],
 [
  "const r=await fetch('https://api.hyperliquid.xyz/info',",
  "const r=await read2312a('https://api.hyperliquid.xyz/info',"
 ],
 [
  "const governor=policy2312a.control(source)",
  "const governor=readControl(source)"
 ],
 [
  "governor.signal(batch,e.message,httpA,rpcA,hintA,Date.now()-start,active)",
  "governor.signal(batch,e.localBudget?'BUSY':e.message,httpA,rpcA,hintA,Date.now()-start,active)"
 ],
 [
  "if(governor.active())e.wait2312=governor.active()",
  "if(governor.active())e.wait2312=Math.max(e.wait2312||0,governor.active())"
 ]
]
function prepare(service,source,expected){
 if(!/^[0-9a-f]{64}$/.test(expected)||digest(source)!==expected)throw Error('SOURCE_DRIFT')
 if(/RPC_CAPACITY|globalThis\.fetch|\b(?:function|const|var|let) fetch\b/.test(source))throw Error('READ_SCOPE')
 if(service==='prommx-239-executor-mainnet')return header+edits(source,changes)
 if(service==='prommx-237-preview')return wrap('public',null)+source
 const m=/^balanca-(automation|oracle|reporter|witness|verifier|reconciler)-(mainnet|testnet)$/.exec(service)
 if(!m||/eth_send|eth_sign|wallet_send|signTransaction|signMessage/.test(source))throw Error('SERVICE_SCOPE')
 return wrap(['automation','oracle'].includes(m[1])?'coordinator':m[1],m[2])+source
}
module.exports={prepare,changes,header}
