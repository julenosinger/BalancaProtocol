'use strict'
// One intent, scoped to the foreground tab. Only the review handler may
// dispatch. A receipt may prepare a new review but cannot approve it.
const edges={
 READY:['PREPARING_SWAP'],
 PREPARING_SWAP:['APPROVAL_REQUIRED','SWAP_READY'],
 APPROVAL_REQUIRED:['WALLET_CONFIRMATION'],
 WALLET_CONFIRMATION:['APPROVAL_PENDING','SWAP_PENDING'],
 APPROVAL_PENDING:['APPROVAL_CONFIRMED'],
 APPROVAL_CONFIRMED:['PREPARING_SWAP'],
 SWAP_READY:['PREPARING_SWAP','WALLET_CONFIRMATION'],
 SWAP_PENDING:['SWAP_CONFIRMED'],
 SWAP_CONFIRMED:[],FAILED:[]
}
function create(render=()=>{},now=()=>performance.now()){
 let state='READY',start=now(),attempt=0
 const events=[]
 function note(stage,ms=0){
  events.push({attempt,stage,ms:Math.round(ms),elapsed:Math.round(now()-start)})
  if(events.length>80)events.shift()
 }
 function move(next){
  if(next!=='FAILED'&&next!=='READY'&&!edges[state].includes(next))throw Error('Invalid swap transition '+state+' → '+next)
  state=next;note(next);render(state)
 }
 function begin(){
  if(['APPROVAL_PENDING','SWAP_PENDING','WALLET_CONFIRMATION'].includes(state))throw Error('Check pending submission in Activity.')
  attempt++;start=now()
  if(state!=='APPROVAL_CONFIRMED')move('READY')
  move('PREPARING_SWAP')
 }
 const measure=async(stage,read)=>{
  const at=now()
  try{return await read()}finally{note(stage,now()-at)}
 }
 return {move,begin,measure,note,get state(){return state},diagnostics:()=>({state,events:events.map(e=>({...e}))})}
}
function resume(intent,receipt,session){
 if(!intent||!receipt?.included||receipt.reverted||!receipt.hash||receipt.kind!=='approve'||receipt.version!==5||
    intent.hash!==receipt.hash||intent.from!==receipt.tx.from||intent.chain!==receipt.chain||
    intent.amm!==receipt.amm||intent.token!==receipt.tx.to||intent.calldata!==receipt.tx.data||
    intent.session!==session||intent.reset)return false
 return true
}
function scope(c,owner,tab,direction,amount,generation){
 return JSON.stringify([c?.chain,owner,tab,direction,amount,generation])
}
// A new, isolated read lane for V5. Requests retain the allowlist, response
// validation, deduplication, throttling and small batches of RpcReads.
let pool
function registry(parent){
 pool??=require('../multi/reads.js').create(BalanceData.post,{capacity:2,spacing:180,timeout:3800})
 return {get:parent.get,block:parent.block,rpc:(c,signal)=>{
  if(parent.get(c.key)!==c||![99801,99901].includes(c.chain))throw Error('Wrong V5 RPC')
  return pool(c,signal,'index')
 }}
}
module.exports={create,resume,scope,registry}
