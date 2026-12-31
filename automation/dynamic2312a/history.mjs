// Read-only application adapter. Quota belongs to the physical upstream, never
// to the URL or chain. Only a separately verified service can take overflow.
// No service binding, dedicated egress or independent quota is assumed here.
import {pipeline} from '../infra2312a/pipeline.mjs'

const feeds=['userFunding','userNonFundingLedgerUpdates','userFillsByTime']
const uint=n=>Number.isSafeInteger(n)&&n>=0
const check=(ok,code='HISTORY_SCOPE')=>{if(!ok)throw Error(code)}
const bounded=async(r,q,signal)=>{
 if(r.status!==200||r.redirected||r.headers.has('retry-after'))return r
 const stop=()=>{signal.throwIfAborted()}
 const decoder=new TextDecoder('utf-8',{fatal:true})
 let text='',size=0
 for await(const part of r.body){
  stop()
  size+=part.byteLength
  check(size<=2097152,'HISTORY_SIZE')
  text+=decoder.decode(part,{stream:true})
 }
 stop()
 text+=decoder.decode()
 const rows=JSON.parse(text)
 const fills=q.type==='userFillsByTime'
 check(Array.isArray(rows)&&rows.length<=(fills?2000:10000),'HISTORY_BOUNDS')
 for(const row of rows){
  check(uint(row?.time)&&row.time>=q.startTime&&row.time<=q.endTime,'HISTORY_RANGE')
  if(fills)check(uint(row.tid)&&typeof row.coin==='string','HISTORY_FILL')
  else check(/^0x[0-9a-f]{64}$/i.test(row.hash)&&typeof row.delta?.type==='string'&&
   row.delta.type.length>0&&(row.delta.type==='funding')===(q.type==='userFunding'),'HISTORY_ROW')
 }
 // Preserve the upstream bytes and all records. A full page, possibly many
 // records in the last block, must not be credited as an entire interval.
 return new Response(text,{headers:{'content-type':'application/json','cache-control':'no-store',
  'x-history-page':rows.length>=(fills?2000:500)?'boundary':'page'}})
}

function bind(channel){
 check(typeof channel?.capacity?.fetch==='function'&&typeof channel.send==='function')
 return Object.freeze({capacity:channel.capacity,send:channel.send})
}

// authorizeIsolation is an operator-supplied verifier of independent upstream
// contracts/egress through the ORIGINAL deadline. Different object identities,
// hostnames, SQLite stores, provider aliases and labels alone prove nothing.
// If that verifier is unavailable, leave archive unbound. All requests then
// stay on the shared meter, including waits for a compatible rolling window.
export function historyReader({network,user,shared,archive,authorizeIsolation,emit}){
 check(['mainnet','testnet'].includes(network)&&typeof user==='string'&&
  /^0x[0-9a-f]{40}$/i.test(user)&&!/^0x0+$/i.test(user))
 const main=bind(shared),secondary=archive&&bind(archive)
 if(secondary)check(main.capacity!==secondary.capacity&&main.send!==secondary.send&&
  typeof authorizeIsolation==='function','HISTORY_ISOLATION')
 const url=network==='mainnet'?'https://api.hyperliquid.xyz/info':'https://api.hyperliquid-testnet.xyz/info'
 let busy=false
 return async function read({type,startTime,endTime,deadline,signal}){
  const started=Date.now()
  check(feeds.includes(type)&&uint(startTime)&&uint(endTime)&&startTime<=endTime&&endTime<=started&&
   uint(deadline)&&deadline>started&&deadline-started<=125000&&signal instanceof AbortSignal)
  check(!busy,'HISTORY_BUSY')
  busy=true
  try{
   const abort=AbortSignal.any([signal,AbortSignal.timeout(deadline-started)])
   const fresh=()=>{
    abort.throwIfAborted()
    const now=Date.now()
    check(now>=started&&now<deadline,'HISTORY_EXPIRED')
   }
   const q={type,user,startTime,endTime},body=JSON.stringify(q)
   let sent=false
   async function attempt(channel){
    fresh()
    let denied,closed=false,granted=false
    const fallback=channel!==main
    const capacity={async fetch(u,init){
     const x=JSON.parse(init.body)
     const result=await channel.capacity.fetch(u,init)
     if(result.ok){
      const reply=await result.clone().json()
      if(x.op==='start'){
       if(reply.admit===true)granted=true
       else if(reply.why==='NO_HEADROOM'&&x.units===520&&x.rank===3)denied=x.id
      }else if(denied&&x.id===denied&&x.op==='cancel'&&reply.closed===true)closed=true
     }
     return result
    }}
    const send=async(u,init)=>{
     fresh()
     check(!sent&&granted&&u===url&&init.body===body&&init.redirect==='manual','HISTORY_DISPATCH')
     sent=true
     return bounded(await channel.send(u,init),q,init.signal)
    }
    const pipe=pipeline({network,role:'public',capacity,send,historyDeadline:deadline,
     emit:x=>emit?.({...x,channel:fallback?'archive':'shared'})})
    let response
    try{
     response=await pipe.read(url,{method:'POST',credentials:'omit',redirect:'manual',
      headers:{'content-type':'application/json'},body,signal:abort})
    }catch(e){
     fresh()
     // Never retry a transport, lost grant, expired ticket, busy controller,
     // provider circuit, HTTP rejection, failed release or missing cancel ACK.
     if(!fallback&&!granted&&!sent&&closed&&e.localBudget&&e.message==='BUSY'){
      check(secondary,'HISTORY_NO_HEADROOM')
      const verified=await authorizeIsolation({main,secondary,network,deadline,signal:abort})
      fresh()
      check(verified===true,'HISTORY_ISOLATION')
      return attempt(secondary)
     }
     throw e
    }
    fresh()
    if(response.status!==200||response.headers.has('retry-after')||!response.headers.has('x-history-page')){
     await response.body?.cancel()
     throw Object.assign(Error('HISTORY_UPSTREAM'),{status:response.status,retryAfter:response.headers.get('retry-after')})
    }
    return response
   }
   return await attempt(main)
  }finally{busy=false}
 }
}
