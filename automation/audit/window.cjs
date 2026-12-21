'use strict'
// Read-only screening. A matching sample is never an execution grant.
const {postRotation:p,reason,check}=require('../config.cjs')
const C=require('../chain.cjs'),P=require('../../vault/positions.cjs')
const {pricesAt}=require('../controlled/bridge.cjs')
const prices=require('../controlled/prices.cjs')
const {stringify}=require('../cycle.cjs')
const {price}=require('../controlled/activation.cjs')
const {profile}=require('../networks.cjs')
const header=b=>({number:b.number,timestamp:b.timestamp,hash:b.hash})
async function sample(target=p){
 const start=Date.now(),spec=profile(target),io=C.clients(AbortSignal.timeout(24000),undefined,spec.network.env)
 const out={start,chain:target.chain,hyper:target.hyper,writes:0,signing:false}
 const jobs=[
  (async()=>{
   const f=await io.call('eth_getBlockByNumber',['finalized',false])
   const [head,id,g]=await Promise.all([io.call('eth_getBlockByNumber',['latest',false]),io.call('eth_chainId'),io.call('eth_gasPrice')])
   check(C.quantity(id)===BigInt(target.chain)&&C.hash(head.hash)&&C.hash(f.hash)&&C.quantity(f.number)<=C.quantity(head.number),'WRONG_CHAIN')
   out.head=header(head);out.finalized=header(f);out.lag=Number(C.quantity(head.timestamp)-C.quantity(f.timestamp))
   out.gasPrice=C.quantity(g)
  })(),
  (async()=>{
   const [b,id]=await Promise.all([io.l1('eth_getBlockByNumber',['latest',false]),io.l1('eth_chainId',[])])
   check(C.quantity(id)===BigInt(target.hyper)&&C.hash(b.hash),'WRONG_NETWORK')
   const q=await pricesAt(io,{height:b.number,time:Number(C.quantity(b.timestamp))*1000,hash:b.hash},target)
   out.external={...q,anchor:header(b)}
  })(),
  (async()=>{
   out.info=await prices.context(target,io.signal)
  })()]
 const settled=await Promise.allSettled(jobs)
 out.errors=settled.filter(r=>r.status==='rejected').map(r=>reason(r.reason))
 out.elapsedMs=Date.now()-start
 out.fresh=[out.head,out.external?.anchor].every(b=>b&&P.fresh(Number(BigInt(b.timestamp))*1000))
 out.blocked=decision(out)
 out.screen=!out.blocked
 return out
}
function decision(out,seconds=300){
 try{
  check(out.errors.length===0,out.errors[0])
  check(out.fresh&&[out.head,out.external.anchor].every(b=>P.fresh(Number(BigInt(b.timestamp))*1000)),'STALE_OBSERVATION')
  prices.agree(out.info,out.external)
  check(out.gasPrice>0n&&out.gasPrice<=price,'SESSION_BUDGET')
  check(Number.isSafeInteger(seconds)&&seconds<=300&&Number.isSafeInteger(out.lag)&&out.lag>=0&&out.lag+90<seconds,'FINALITY_WINDOW')
  return null
 }catch(e){return reason(e)}
}
if(require.main===module)(async()=>{
 const end=Number(process.argv[2])
 check(Number.isSafeInteger(end)&&end>0&&end<=Date.now()/1000+3600,'INVALID_DEADLINE')
 let failures=0
 while(Date.now()<end*1000){
  const x=await sample()
  if(x.screen){
   x.blocked=decision(x,Math.min(300,end-Math.floor(Date.now()/1000)))
   x.screen=!x.blocked
  }
  console.log(stringify(x))
  if(x.screen)break
  failures=x.errors.includes('RPC_THROTTLED')?Math.min(3,failures+1):0
  const delay=Math.min(42000*2**failures,end*1000-Date.now())
  if(delay>0)await new Promise(r=>setTimeout(r,delay))
 }
})().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={sample,decision}
