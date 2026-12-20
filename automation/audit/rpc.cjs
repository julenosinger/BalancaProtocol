'use strict'
const C=require('../chain.cjs'),{check,reason}=require('../config.cjs')
const {profiles}=require('../networks.cjs')
const {alchemy,audit,probe,single}=require('./providers.cjs')
async function main(){
 const [mode,env='testnet']=process.argv.slice(2)
 check(process.argv.length<=4&&Object.hasOwn(profiles,env)&&['--public-only','--compare'].includes(mode),'MODE_REQUIRED')
 const signal=AbortSignal.timeout(90000)
 const io=C.clients(signal,undefined,env)
 const backup=io.call
 if(mode==='--public-only')return {result:'PUBLIC_ONLY',env,snapshot:await single(backup,env)}
 check(!process.stdin.isTTY,'PIPE_REQUIRED')
 check(!process.env.NODE_DEBUG&&!process.env.NODE_DEBUG_NATIVE&&!process.env.NODE_TLS_REJECT_UNAUTHORIZED,'UNSAFE_ENVIRONMENT')
 const key=require('node:fs').readFileSync(0,'utf8').trim()
 const started=Date.now()
 const primary=alchemy(key,signal,fetch,env)
 const checkBoth=(a,b)=>audit(a,b,env)
 const result=await probe(primary,backup,checkBoth,call=>single(call,env))
 const output={...result,env,elapsedMs:Date.now()-started,maySign:false}
 // A rehearsal never switches providers halfway through a proof.
 if(result.source==='Alchemy'&&profiles[env].deployment){
  try{
   const W=require('../policy.cjs'),read={...io,call:primary}
   const state=await C.snapshot(primary),role=C.plan(state).action
   const {info,native}=await W.sources(read)
   if(role==='observe')output.rehearsal={role}
   else{
    const s=await W.simulate(read,role,state,info,native)
    output.rehearsal={role,block:s.simulationBlock,method:s.method,gas:String(s.gas),blocked:s.blocked}
   }
  }catch(error){output.rehearsal={blocked:reason(error)}}
 }
 return output
}
if(require.main===module)main().then(r=>console.log(JSON.stringify(r))).catch(e=>{
 console.error(JSON.stringify({result:'BLOCKED',reason:reason(e),writes:0}))
 process.exitCode=1
})
module.exports={alchemy,audit,probe,single}
