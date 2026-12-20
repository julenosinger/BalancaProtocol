'use strict'
// Explicit, one-shot public RPC diagnostic. Never calls a hosted control route or writes D1.
const {vars,validate,reason}=require('./config.cjs')
const {clients}=require('./chain.cjs')
const {probe,stringify}=require('./cycle.cjs')
const {review}=require('./policy.cjs')
const {verifyHistory}=require('./receipts.cjs')
async function main(){
 if(process.argv[2]!=='--read-testnet')throw Error('Missing flag')
 validate(vars)
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),110000)
 const local=role=>({inspect:task=>review(vars,role,task)})
 try{
  const io=clients(controller.signal)
  const history=await verifyHistory(io.call)
  console.log(stringify({history}))
  const result=await probe({WITNESS:local('witness'),RECONCILER:local('reconciler')},io)
  console.log(stringify(result))
 }finally{clearTimeout(timer);controller.abort()}
}
main().catch(e=>{console.error(reason(e));process.exitCode=1})
