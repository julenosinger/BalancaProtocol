'use strict'
// Produce an unsigned review. It cannot arm D1, start alarms, sign or broadcast.
const C=require('../chain.cjs'),A=require('../rotation.cjs'),G=require('../controlled/activation.cjs')
const {check,reason,postRotation:p}=require('../config.cjs')
const review=require('../evidence/rotation16.json')
const {stringify}=require('../cycle.cjs')
const {sample,decision}=require('./window.cjs')
async function proposal(io,deadline,clock=Date.now){
 const now=()=>Math.floor(clock()/1000)
 check(Number.isSafeInteger(deadline)&&deadline>now()+90&&deadline<=now()+3600,'INVALID_DEADLINE')
 const proof=await A.verify(io,review,G.rotation)
 const tx=await io.call('eth_getTransactionByHash',[G.rotation])
 check(C.quantity(tx.chainId)===99801n&&tx.blockHash===G.blockHash&&tx.blockNumber===proof.block,'ROTATION_RECEIPT')
 const state=await require('./post-state.cjs').inspect(io)
 const issuedAt=now(),expires=Math.min(issuedAt+300,deadline)
 const grant=require('../controlled/seal.cjs').seal(proof,p,tx.blockHash,expires,2,{witness:G.ceiling,reconciler:G.ceiling},G.price)
 let lag,anchorError
 try{lag=await G.anchor(io.call,grant,p,now(),true)}catch(e){anchorError=reason(e)}
 const market=await sample()
 const blocked=state.error||anchorError||decision(market,expires-now())
 return {issuedAt,deadline,grant,blocked,screen:blocked===null,lag,state,market,maySign:false,writes:0}
}
if(require.main===module)proposal(C.clients(AbortSignal.timeout(140000)),Number(process.argv[2]))
 .then(r=>console.log(stringify(r))).catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={proposal}
