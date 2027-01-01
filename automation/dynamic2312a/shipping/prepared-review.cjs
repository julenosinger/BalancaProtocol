'use strict'
// The handoff is internal to the reviewed service. The browser never receives
// an observation packet, an order to sign, or any of the four proofs.
const {isDeepStrictEqual:same}=require('node:util')
const check=(x,k)=>{if(!x)throw Error(k)}
// Start a single paired gas observation as soon as input and session are
// accepted. The planner and admission path use the same immutable header.
async function planWithFees(plan,kind,buy,size,cash,fees){
 if(kind!=='swap')return {draft:await plan(kind,buy,size,cash)}
 const flight=fees()
 const copy=()=>flight.then(v=>structuredClone(v))
 // Observe rejection immediately if the planner fails or finishes late.
 // prepare() still awaits the original promise alongside the frame.
 flight.catch(()=>{})
 const draft=await plan(kind,buy,size,cash,copy)
 return {draft,header:flight}
}
async function prepare({service,inputs,clock,draft,proofs,checkSession,kind,buy,size,cash,fees}){
 const start=clock()
 const p=structuredClone(draft)
 check(p?.kind===kind&&p.action&&['swap','join'].includes(kind),'REQUEST')
 if(kind==='swap')check(p.order?.buy===buy&&BigInt(p.order.size)===size&&p.action.buy===buy&&p.action.size===size,'REQUEST')
 else check(BigInt(p.a)===size&&BigInt(p.b)===cash&&p.action.size===0n,'REQUEST')
 await checkSession()
 const [prepared,header]=await Promise.all([
  service.prepareAdmission(p.action,inputs,clock),kind==='swap'?fees():null
 ])
 const {frame}=prepared
 const live=()=>check(clock()>=start&&BigInt(clock()+500)<frame.validUntil*1000n,'Expired evidence')
 live()
 if(proofs){
  // A request must use either a sealed existing plan or fresh proof retrieval.
  check(p.f===undefined&&p.sig===undefined,'Ambiguous evidence')
  await checkSession()
  live()
  const evidence=structuredClone(await proofs(structuredClone({frame,action:p.action,order:p.order})))
  check(same(evidence?.frame,frame),'Evidence changed')
  p.f=frame
  p.sig=evidence.sig
 }
 check(p.f&&Array.isArray(p.sig)&&p.sig.length===4,'UNVERIFIED')
 await checkSession()
 live()
 let used=false
 return {plan:p,async consume(){
  check(!used,'Consumed review')
  used=true
  live()
  const review=await prepared.review(p)
  await checkSession()
  live()
  return {review,header,start}
 }}
}
module.exports={prepare,planWithFees}
