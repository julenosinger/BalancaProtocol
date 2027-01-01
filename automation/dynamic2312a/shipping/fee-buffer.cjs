'use strict'
// Per pinned session. Never retain a fee, amount, proof, order or signature.
const check=(ok,reason)=>{if(!ok)throw Error(reason)}
const transient=new Set(['BUSY','STATE_CHANGED','TIMEOUT','RPC_THROTTLED','RPC_UNAVAILABLE','STALE_BLOCK'])
function buffer(readSet,checkSession,clock,capPrice){
 let last=0,high,slot,flight,hold=0,reason,terminal
 function time(){
  const at=clock()
  if(!Number.isSafeInteger(at)||at<last){
   terminal='CLOCK';slot=null
  }
  check(!terminal,terminal)
  return last=at
 }
 async function valid(){
  try{await checkSession()}catch{terminal='Session changed';slot=null}
  return time()
 }
 async function loadHeader(){
  const at=await valid()
  check(typeof readSet?.gasHeader==='function','METER_REQUIRED')
  if(hold>at)throw Error(reason)
  if(slot&&at-slot.at<10000)return slot
  if(flight)return flight
  flight=(async()=>{
   let delay=0
   try{
    const r=await Promise.resolve().then(()=>readSet.gasHeader())
    const done=await valid()
    if(r?.error){
     check(Number.isSafeInteger(r.retryMs)&&r.retryMs>=0,'ENVELOPE')
     delay=r.retryMs
     if(!transient.has(r.error))terminal='GAS_UNVERIFIED'
     throw Error(terminal||r.error)
    }
    const v=r?.value
    check(r?.scope==='GAS_ONLY_02'&&r.chain===99901&&r.executable===false&&r.writes===0&&
     r.maySign===false&&r.certified===0&&r.deploymentAllowed===false&&v?.chain===99901&&
     Array.isArray(v.sources)&&v.sources.length===2&&v.sources[0]==='PUBLICNODE'&&v.sources[1]==='DRPC'&&
     typeof v.block==='bigint'&&v.block>=4n&&typeof v.hash==='string'&&/^0x[0-9a-f]{64}$/i.test(v.hash)&&
     BigInt(v.hash)!==0n&&typeof v.maxFee==='bigint'&&v.maxFee>0n&&typeof capPrice==='bigint','ENVELOPE')
    check(v.maxFee<=capPrice,'GAS_REVIEW')
    check(Number.isSafeInteger(v.at)&&v.at>0&&v.at<=done&&done-v.at<10000,'STALE_BLOCK')
    check(!high||v.block>high.block||v.block===high.block&&v.hash===high.hash,'STATE_CHANGED')
    high={block:v.block,hash:v.hash}
    slot=Object.freeze({...high,chain:99901,sources:Object.freeze([...v.sources]),at:v.at,maxFee:v.maxFee})
    return slot
   }catch(e){
    slot=null
    if(e?.message==='ENVELOPE')terminal='GAS_UNVERIFIED'
    reason=terminal||(transient.has(e?.message)||e?.message==='GAS_REVIEW'?e.message:'RPC_UNAVAILABLE')
    hold=Math.min(Number.MAX_SAFE_INTEGER,last+Math.max(delay,reason==='GAS_REVIEW'?10000:1000))
    throw Error(reason)
   }finally{flight=null}
  })()
  return flight
 }
 async function prepare(){
  try{
   const v=await loadHeader()
   return Math.max(500,v.at+10000-time())
  }catch{
   // A hidden tab, a missing binding or terminal integrity failure cannot
   // schedule blind retries. Foreground reads enforce the same cooldown.
   return terminal||!readSet?.gasHeader?0:Math.max(1000,hold-last)
  }
 }
 return Object.freeze({read:loadHeader,prepare})
}
module.exports={buffer}
