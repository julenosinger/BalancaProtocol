'use strict'
// One-step review only. A plan fingerprint prevents accidental substitution.
// It does not authorize a signature. No private RPC URL or wallet is accepted by the CLI.
const R=require('../readiness.cjs'),L=require('../audit/launch19.cjs')
const {check,hash}=require('./finality.cjs')
const {plan,next}=require('./plan.cjs')
const {stringify}=require('../cycle.cjs')
function guard(p,review,read,peer){
 const {reviewedPlan,uncertain,hashes,maxStepWei}=review
 check(reviewedPlan===p.planHash&&hash(reviewedPlan)&&uncertain===false,'REVIEW_OR_RECOVERY_REQUIRED')
 check(Array.isArray(hashes)&&hashes.length<=8&&hashes.every(hash)&&new Set(hashes).size===hashes.length,'INVALID_HISTORY')
 if(hashes.length)check(typeof peer==='function'&&peer!==read,'SECOND_PROVIDER_REQUIRED')
 check(typeof maxStepWei==='string'&&/^[1-9][0-9]{0,76}$/.test(maxStepWei),'BUDGET_REQUIRED')
 return BigInt(maxStepWei)
}
async function reviewStep(key,input,review,read,peer){
 const p=plan(key,input),budget=guard(p,review,read,peer)
 const {assets,implementation}=await L.run(key,'inspect',null,null,read)
 const result=await next(key,input,review.hashes,read,Date.now,peer)
 check(result.planHash===review.reviewedPlan,'PLAN_CHANGED')
 if(result.step)check(result.estimatedWei<=budget,'STEP_COST_EXCEEDS_REVIEW')
 return {...result,assets,implementation,requiresSeparateOwnerConfirmation:!!result.step}
}
if(require.main===module)(async()=>{
 const [key,roles,file]=process.argv.slice(2)
 const load=f=>JSON.parse(require('node:fs').readFileSync(f,'utf8'))
 console.log(stringify(await reviewStep(key,load(roles),load(file),R.deploymentReads(key,AbortSignal.timeout(150000)))))
})().catch(e=>{
 const code=/^[A-Z_]{3,48}$/.test(e.message)?e.message:'REVIEW_FAILED'
 console.error(code)
 process.exitCode=1
})
module.exports={guard,reviewStep}
