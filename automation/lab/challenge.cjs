'use strict'
// Instrument a pinned copy of the historical read-only runner in memory.
// One named unsigned lane per run. No common proof across different runs.
// Coordinator and verifier use separate state reads and canonical challenges.
const {readFileSync}=require('node:fs')
const {createHash}=require('node:crypto')
const {spawnSync}=require('node:child_process')
const {setTimeout:pause}=require('node:timers/promises')
const roles=['witness','reconciler','reporter','verifier']
const check=x=>{if(!x)throw Error('LAB_PIN')}
function build(){
 let src=readFileSync(require.resolve('./r0-public.cjs'),'utf8')
 check(createHash('sha256').update(src).digest('hex')==='d70f233927cd8d71ccb40b330ef662256caaadb73b194411c030b383c9e703e8')
 function change(before,after){
    check(src.split(before).length===2)
    src=src.replace(before,()=>after)
 }
 change('async function collect(network){',`async function collect(network){
 const lane=process.argv[3]
 check(Q.roles.includes(lane))
 log('CHALLENGE',network,lane,'V5_ONLY')
 `)
 change("if([401,403,429,503].includes(r.status)||r.headers.has('retry-after'))closed.add(host)",
   "if([401,403,429,503].includes(r.status)||r.headers.has('retry-after')){closed.add(host);log('HALT_ORIGIN',host)}")
 change('const riskFlags=risk(s,samples)',`const riskFlags=risk(s,samples)
   const refPos=BigInt(samples.witness.t.account.position)
   const gross=BigInt(s.economicExposure),bound=BigInt(s.maxResidual)
   const agrees=Q.roles.every(k=>[samples[k].t.external,samples[k].t.account].every(o=>BigInt(o.position)===refPos))
   log('OBSERVED_HEDGE',network,'ALIGNED='+agrees,'FLAT='+(refPos===0n),
      'SHORT='+(refPos<0n),'SPOT_ABOVE_RESIDUAL_LIMIT='+(gross>bound),'NET_LONG_OVER='+(gross+refPos>bound))
   check(agrees)
   // One fresh second snapshot and one independent second anchor per lane.
   // Both directions challenge precisely the same read set; no fallback
   // to the coordinator's snapshot if either read fails.
   const second=M.state(p,cp,trader)
   const freshAnchor=anchor().then(()=>true)
   const done=await Promise.allSettled([second,freshAnchor])
   for(const row of done)if(row.status==='rejected')throw row.reason
   check(!breach)
   log('RECHECK',network,lane,'STATE_AND_ANCHOR')
   `)
 change('const d=O.derive(p,v,s,samples,block,Date.now())',`const {d,s:verified}=await O.verifyLane({p,v,role:lane,g,block,samples,
         readState:who=>{check(who===trader);return second},
         canonical:(b,ss,gg)=>{check(b===block&&ss===samples&&gg===g);return freshAnchor}})
       check(verified!==s&&verified.marketId===s.marketId&&verified.planHash===s.planHash&&
          BigInt(verified.economicExposure)===gross&&BigInt(verified.maxResidual)===bound&&
          d.until>Date.now()+1800&&Q.roles.every(k=>samples[k].c.end===Math.floor(Date.now()/60000)*60000))
       const local=O.derive(p,v,s,samples,block,Date.now())
       check(Q.roles.every(k=>local.typed[k].digest===d.typed[k].digest))
       log('UNSIGNED_COMPARE',network,lane,buy?'BUY':'SELL','SAME_ALGORITHM')`)
 change("D.failure(e,'coordinator',phase).error","D.failure(e,lane,phase).error")
 return src
}
async function main(){
 const net=process.argv[2],lane=process.argv[3]
 check(['testnet','mainnet'].includes(net))
 if(lane){
   check(roles.includes(lane))
   // The runner uses module-relative imports in this directory.
   new Function('require','module',build())(require,module)
   return
 }
 let passed=0,attempted=0
 for(const role of roles){
   if(attempted)await pause(61500)
   const child=spawnSync(process.execPath,[__filename,net,role],{encoding:'utf8',timeout:42000,maxBuffer:65536})
   attempted++
   const out=child.stdout||''
   for(const line of out.split('\n'))if(/^(CHALLENGE|CANDLE|CLOSED_MINUTES|REFERENCE_CHECK|REFERENCE_STOP|MISSING|POSITION_CHECK|OBSERVED_HEDGE|RECHECK|UNSIGNED_COMPARE|DERIVE|STOP_R0|READ_SET|READ_UNITS|PUBLIC_ONLY|HALT_ORIGIN) [a-zA-Z0-9_ =]+$/.test(line))console.log(line)
   if(child.status===0&&['BUY','SELL'].every(d=>out.includes(['UNSIGNED_COMPARE',net,role,d,'SAME_ALGORITHM'].join(' ')+'\n'))&&
      out.includes('SIDES=2 SCOPE_BREACH=false CERTIFIED=0'))passed++
   if(!out.includes('PUBLIC_ONLY')||/HALT_ORIGIN|SCOPE_BREACH=true|LAB_LIMIT|HTTP_\d+|TRANSPORT|ABORTED/.test(out))break
   // Four separate source reads already failed. More lane work cannot
   // turn a sparse or contradictory window into a valid observation.
   if(/MISSING |REFERENCE_(?:STOP|CAPTURE_ERROR)|STOP_R0 /.test(out))break
 }
 console.log('LAB_LANES',net,'ATTEMPTED='+attempted,'BOTH_UNSIGNED='+passed,'HANDLERS_CERTIFIED=0')
 if(passed!==4)process.exitCode=1
}
if(require.main===module)main().catch(()=>{process.exitCode=1})
module.exports={build}
