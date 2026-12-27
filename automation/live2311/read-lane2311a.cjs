'use strict'
// Offline, source-checked migration for the existing Worker only. No account
// bindings, storage, signatures, timers, outbound calls or deployment here.
const {createHash}=require('node:crypto')
const expected="d9b60d3878e9f29084bc05c8a8da4bd2a8e3cd6129afbce9d01a1ddfc2369c67"
const before=`if(this.active>=5)return response({error:'BUSY'},429)
  this.active++
  try{
   if(m==='GET'&&path==='/intent/fees'){
    if(!this.core.active())return response({error:'DISABLED'},503)
    const revision=this.core.revision()
    if(!this.cached||this.cachedRevision!==revision||this.cached.until<Date.now()+1500){
     this.pending??=this.core.offer().then(value=>({revision,value})).finally(()=>{this.pending=null})
     const offer=await this.pending
     if(offer.revision!==this.core.revision())return response({error:'STATE_CHANGED'},409)
     this.cached=offer.value
     this.cachedRevision=offer.revision
    }
    return response(this.cached)
   }
`
const admission="if(this.active>=5)return response({error:'BUSY'},429)\n  this.active++\n  try{\n"
async function discover2311a(lane,response,safeCode){
 const busy=()=>response({error:'BUSY'},429)
 if(!lane.core.active())return response({error:'DISABLED'},503)
 const revision=lane.core.revision()
 if(lane.cached&&lane.cachedRevision===revision&&lane.cached.until>=Date.now()+1500)
  return response(lane.cached)
 if((lane.feeReaders||0)>=32)return busy()
 if(!lane.pending){
  // Charge one actual upstream job, never each waiter. Retain the existing
  // total limit and count on POST without spending a slot for cached data.
  if(lane.active>=5||Date.now()<(lane.feePause||0))return busy()
  lane.active++
  lane.pending=Promise.resolve().then(()=>lane.core.offer()).then(value=>({revision,value}))
   .catch(e=>{
    const code=safeCode(e)
    if(/BUSY|THROTTLE|RATE_LIMIT/.test(code))lane.feePause=Date.now()+2200
    throw e
   }).finally(()=>{lane.active--;lane.pending=null})
 }
 lane.feeReaders=(lane.feeReaders||0)+1
 try{
  const offer=await lane.pending
  if(!lane.core.active())return response({error:'DISABLED'},503)
  if(offer.revision!==lane.core.revision()||offer.revision!==revision)return response({error:'STATE_CHANGED'},409)
  if(!Number.isSafeInteger(offer.value.until)||offer.value.until<=Date.now()+500)
   return response({error:'STALE_READING'},409)
  lane.cached=offer.value
  lane.cachedRevision=revision
  return response(lane.cached)
 }catch(e){return response({error:safeCode(e)},409)}
 finally{lane.feeReaders--}
}
function stage(source){
 const digest=createHash('sha256').update(before).digest('hex')
 if(digest!==expected||source.split(before).length!==2||source.includes('discover2311a')||
    !source.includes("if(m!=='POST'||path!=='/intent'")||!source.includes("finally{this.active--}")||
    !source.includes('svc.safeCode(e)'))throw Error('UNRECOGNIZED_LIVE_LANE')
 return source.replace(before,"if(m==='GET'&&path==='/intent/fees')return discover2311a(this,response,svc.safeCode)\n  "+admission)+
   '\n'+discover2311a.toString()+'\n'
}
module.exports={stage,before,discover2311a}
