'use strict'
// This module has no wallet, journal or submission method. A read retry may
// replace an unsigned review, never a signed message.
const P=require('./preflight2312a.cjs')
const {check}=require('./intent239.cjs')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
function original(p,i){
 const t=Number(i.validAfter)*1000
 return Number.isSafeInteger(t)&&Number.isSafeInteger(p.frame?.at)&&
  t>=Math.floor(p.frame.at/1000)*1000&&t<p.until
}
function allows(p,live,i,now,lead){
 if(p.policy!==live.policy||live.executorFees[+i.buy]!==i.executorFee||
    live.until<=now+lead||now+lead>=p.feeExpiry)return false
 if(p.policy!=='2312A')return true
 if(!original(p,i)||p.until>p.frame.until||p.frame.until>p.frame.at+12000)return false
 if(original(live,i)){
  P.validFrame(live,i,now,lead)
  return true
 }
 // Only a new offer from a capable service can price an unchanged signature.
 // The private lane must independently verify issuance and bind at admission.
 return p.renewal===1&&live.renewal===1&&live.frame.at>p.frame.at&&
  live.feeExpiry-300000>=p.until&&live.until<=live.frame.until&&
  live.frame.until<=live.frame.at+12000&&Number(i.expires)-Number(i.validAfter)<=300
}
function same(q,next,i){
 return q.buy===next.buy&&['size','budget','minOut','maxPoolFee','slippageBps','poolFee','reference']
  .every(k=>q[k]===next[k])&&String(next.budget)===i.maxIn
}
async function obtain(io,force,lead){
 const sleep=io.sleep||delay,clock=io.clock||Date.now
 const current=()=>{check(io.valid(),'OBSOLETE')}
 current()
 let frame=force?null:io.cached()
 for(let n=0;n<2;n++){
  if(!frame)frame=await P.fees(io)
  current()
  check(io.cached()===frame&&frame.policy===io.policy,'QUOTE_STALE')
  const remaining=frame.until-clock()
  if(remaining>lead)return frame
  if(n||remaining>5000)break
  io.stage()
  // A "forced" GET still hits the same live Worker slot. Wait for expiry,
  // then join an independent renewal if one is already in flight.
  await sleep(Math.max(0,remaining)+40)
  current()
  frame=io.cached()
 }
 throw Error('QUOTE_STALE')
}
// The edge may publish its next slot while the reviewed offer is still
// open. Such a slot cannot replace that offer. Wait for one more issue,
// never re-send, and let the caller verify account, signature and state again.
async function independent(p,live,i,io){
 const now=io.clock||Date.now
 if(p.policy!=='2312A'||live.policy!==p.policy||p.renewal!==1||live.renewal!==1||
    !original(p,i)||original(live,i)||live.feeExpiry-300000>=p.until||
    live.executorFees[+i.buy]!==i.executorFee)return live
 const wait=live.until-now()+50
 check(io.valid()&&Number.isSafeInteger(wait)&&wait>0&&wait<=12050&&
   now()+wait+25000<Math.min(p.feeExpiry,Number(i.expires)*1000),'NEW_REVIEW')
 io.stage()
 await (io.sleep||delay)(wait)
 check(io.valid(),'OBSOLETE')
 return io.next()
}
async function align(source,s,snapshot,valid,sleep=delay){
 if(source.policy!=='2312A')return s
 if(s.timestamp<Math.floor(source.frame.at/1000)){
  await sleep(650)
  check(valid(),'ACCOUNT')
  const next=await snapshot()
  check(s.nonce===next.nonce&&s.marketNonce===next.marketNonce,'NONCE_CHANGED')
  s=next
 }
 check(s.timestamp>=Math.floor(source.frame.at/1000),'STALE_BLOCK')
 return s
}
module.exports={allows,same,obtain,align,independent}
