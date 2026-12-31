'use strict'
// Runs inside the existing per-provider storage transaction. Never owns a
// transport, signature, result, financial queue or quota of its own.
function protect(decide,compat){
 const info=s=>s==='HYPER_INFO'||s==='HYPER_INFO_TEST'
 const id=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s)
 const safe=n=>Number.isSafeInteger(n)&&n>=0
 function admission(s,x,now,limits){
  if(compat&&['HYPER_EVM','HYPER_EVM_TEST'].includes(x.source)&&x.op==='start'){
   if(!safe(x.weight)||x.units!==x.weight||!x.units||!safe(limits.unitsPerMinute)||
      limits.unitsPerMinute>100)return {why:'CONFIG',wait:1000}
   const live=(s.charges||[]).filter(r=>r.time>now-60000)
   const used=rank=>live.reduce((n,c)=>n+((c.rank??3)===rank?c.units:0),0)
   const total=Math.max(used(0),x.rank>0?40:0)+Math.max(used(1),x.rank>1?20:0)+used(2)+used(3)
   if(x.rank>0&&total+x.units>limits.unitsPerMinute)return {why:'RESERVED',wait:Math.max(1,(live[0]?.time??now)+60000-now)}
  }
  const fail=(why,wait=1000)=>({why,wait})
  if(!info(x.source))return decide(s,x,now,limits)
  if(!id(x.id))return fail('SCOPE')
  // Only the original caller can resume a deferred read. Store metadata,
  // never the request body. Expire rather than auto-dispatch stale work.
  const pending=s.deferred=(s.deferred||[]).filter(t=>t.end>now)
  const drop=()=>{s.deferred=pending.filter(t=>t.key!==x.id||t.origin!==x.source)}
  if(x.op==='cancel')drop()
  if(x.op!=='start')return decide(s,x,now,limits)
  const heavy=x.units===520||x.units===120,rank=heavy?3:x.rank
  if(![0,1,2,3].includes(x.rank)||!safe(x.units)||!x.units||x.units>520||
     x.weight!==1||heavy&&x.candle)return fail('SCOPE')
  const ceiling=limits.unitsPerMinute
  const critical=Math.max(472,limits.critical??688),review=Math.max(130,limits.review??0)
  if(![ceiling,critical,review].every(safe)||ceiling>1200||critical+review>ceiling)return fail('CONFIG')
  if(!safe(now)||now<(s.checkedAt??0))return fail('CLOCK')
  s.checkedAt=now
  // Never park an intrinsically oversized history at the head of the FIFO.
  // Both chains can need 4*(65+21) at the same rollover. A smaller
  // reservation requires a separately measured and enforced traffic envelope.
  if(heavy&&critical+review+x.units>ceiling){drop();return fail('NO_HEADROOM',60000)}
  const live=(s.charges||[]).filter(r=>r.time>now-60000)
  // Missing rank in a pre-upgrade debit can never be counted as protection.
  const weights=[0,0,0,0]
  for(const r of live){
   if(!safe(r.time)||r.time>now||!safe(r.units))return fail('CONFIG')
   weights[[0,1,2,3].includes(r.rank)?r.rank:3]+=r.units
  }
  const waiting=pending.find(t=>t.key===x.id)
  if(waiting&&(!heavy||waiting.origin!==x.source||waiting.units!==x.units))return fail('SCOPE')
  if(x.deadline!==undefined&&(!safe(x.deadline)||x.deadline<=now)){drop();return fail('EXPIRED')}
  if(s.until>now)return fail('OPEN',s.until-now)
  if(s.busy.some(t=>t.id===x.id&&t.end>now))return fail('DUPLICATE')
  const defer=ms=>{
   s.q=s.q.filter(t=>t.id!==x.id)
   if(heavy&&x.deadline!==undefined&&!waiting){
    if(pending.length>=16)return fail('QUEUE_FULL')
    pending.push({key:x.id,origin:x.source,units:x.units,end:Math.min(x.deadline,now+125000)})
   }
   return fail('RESERVED',Math.max(1,Math.ceil(ms)))
  }
  // R0 and R1 may always preempt deferred reads within the global ceiling.
  // Protect the first resumable history against repeated small background work.
  if(rank>=2&&pending.length&&pending[0]!==waiting){
   if(heavy)return defer(Math.min(1000,pending[0].end-now))
   if(Math.max(weights[0],critical)+Math.max(weights[1],review)+weights[2]+weights[3]+(pending[0].units??520)+x.units>ceiling)
    return defer(Math.min(1000,pending[0].end-now))
  }
  const exceeds=()=>x.units+(rank>0?Math.max(weights[0],critical):weights[0])+
   (rank>1?Math.max(weights[1],review):weights[1])+weights[2]+weights[3]>ceiling
  if(rank>0&&exceeds()){
   for(const r of live){
    weights[[0,1,2,3].includes(r.rank)?r.rank:3]-=r.units
    if(!exceeds())return defer(r.time+60000-now)
   }
   return defer(60000)
  }
  const result=decide(s,{...x,rank:compat&&rank===3?2:rank},now,limits)
  if(result.admit){
   if(compat)s.charges.at(-1).rank=rank
   drop()
  }
  return result
 }
 return function owned(s,x,now,limits={}){
  // Internal timeout cancellation has no origin on the older controller.
  if(!x.source&&x.op==='cancel')return decide(s,x,now,limits)
  if(!info(x.source)&&!['HYPER_EVM','HYPER_EVM_TEST'].includes(x.source))return decide(s,x,now,limits)
  const active=()=>[...s.busy,...s.q].filter(t=>t.end>now)
  const owner=active().find(t=>t.id===x.id)
  const lane=x.lane??'other'
  if(!['witness','reconciler','reporter','verifier','other'].includes(lane))return {why:'SCOPE',wait:1000}
  if(owner&&(owner.meterOrigin!==x.source||owner.meterLane!==lane))return {why:'SCOPE',wait:1000}
  // Persist partial-candle state per origin. A shared rate limit still
  // applies across networks, but missing minutes are network-specific.
  const local=s.windows??={}
  const row=local[x.source+'@'+lane]??={gaps:s.initialGaps??s.gaps??0,until:s.initialPause??s.candleUntil??0}
  s.initialGaps??=s.gaps??0
  s.initialPause??=s.candleUntil??0
  s.gaps=row.gaps
  s.candleUntil=row.until
  const out=admission(s,x,now,limits)
  row.gaps=s.gaps??0
  row.until=s.candleUntil??0
  for(const t of active())if(t.id===x.id){t.meterOrigin=x.source;t.meterLane=lane}
  return out
 }
}
module.exports={protect}
