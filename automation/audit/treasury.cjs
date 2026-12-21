'use strict'
// Fresh read-only review. Never load a signing provider, write an approval or reuse an old nonce.
const fs=require('node:fs')
const A=require('../rotation.cjs'),C=require('../chain.cjs')
const {pins,nominated,check,reason}=require('../config.cjs')
const {stringify}=require('../cycle.cjs')
function match(review,draft){
 check(review.method==='rotateObserver'&&review.chain===pins.chain&&review.witness===nominated,'BAD_REVIEW')
 A.checkReview(review,review.before,nominated)
 const fields=['chainId','from','to','value','data']
 check(draft&&Object.keys(draft).length===fields.length&&fields.every(k=>Object.hasOwn(draft,k)),'BAD_DRAFT')
 const expected={chainId:pins.chain,...review.transaction}
 check(fields.every(k=>draft[k]===expected[k]),'DRAFT_MISMATCH')
 return {scope:'INTENT_ONLY',calldataHash:review.calldataHash,maySign:false}
}
if(require.main===module)(async()=>{
 const [path,draftPath]=process.argv.slice(2)
 check(path&&process.argv.length<=4&&!fs.existsSync(path),'NEW_REVIEW_PATH_REQUIRED')
 const draft=draftPath&&JSON.parse(fs.readFileSync(draftPath,'utf8'))
 const review=await A.simulate(C.clients(AbortSignal.timeout(90000)),nominated)
 const intent={chainId:review.chain,...review.transaction}
 match(review,draftPath?draft:intent)
 fs.writeFileSync(path,stringify(review)+'\n',{flag:'wx',mode:0o600})
 console.log(stringify({intent,method:review.method,arguments:review.decoded,nonce:review.nonce,
  gas:review.gas,costWei:review.cost,block:review.before.block,openOrders:review.openOrders,
  paused:review.before.paused,operatorWillBeRevoked:true,expected:A.afterRotation,
  reviewedDraft:!!draftPath,signed:false,writes:0}))
})().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={match}
