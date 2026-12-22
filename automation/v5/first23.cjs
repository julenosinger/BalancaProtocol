'use strict'
// Diagnostic of the wallet review's public leg. A single source is never sufficient for signing.
const {budget}=require('./batch23.cjs'),{decode,review}=require('./treasury23.cjs')
const {post}=require('../../balances/common')
async function run(){
 const p=decode(require('node:fs').readFileSync(__dirname+'/manifest23.json','utf8'))
 const send=budget(rows=>post(p.rpc,rows,undefined,14000)),memo=new Map()
 function once(q){
  const key=JSON.stringify(q)
  if(!memo.has(key))memo.set(key,send(q))
  return memo.get(key)
 }
 const start=Date.now()
 const x=await review(p,[],[once,q=>once(q)])
 console.log(JSON.stringify({scope:'SINGLE_SOURCE_ETH_CALL_ONLY',maySign:false,sent:0,started:start,elapsedMs:Date.now()-start,
  planHash:p.planHash,gas:x.estimate,priceWei:x.price,block:x.views[0].block.number,hash:x.views[0].block.hash}))
}
run().catch(e=>{console.error(e.message.slice(0,72));process.exitCode=1})
