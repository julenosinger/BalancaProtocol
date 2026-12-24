// Read-only single flight. Cloudflare I/O is owned by one invocation.
// Do not await another invocation's promises, streams or AbortSignals.
// Only a serialized, fully validated result may be shared while reads overlap.
export function lane({clock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const leases=new Map()
 return async function read(key,ttl,ctx,load){
  const existing=leases.get(key)
  if(existing&&clock()<existing.until){
   while(existing.pending&&clock()<existing.until)await sleep(125)
   if(!existing.pending&&existing.value!=null)return existing.value
   throw Object.assign(Error('READ_INTERRUPTED'),{temporary:true})
  }
  const state={pending:true,until:clock()+ttl}
  leases.set(key,state)
  const own=async()=>{
   try{
    const value=await load()
    if(typeof value!=='string'||clock()>=state.until||leases.get(key)!==state)
     throw Object.assign(Error('READ_EXPIRED'),{temporary:true})
    state.value=value
    return value
   }finally{
    state.pending=false
    if(leases.get(key)===state)leases.delete(key)
   }
  }
  const flight=own()
  ctx?.waitUntil?.(flight.then(()=>{},()=>{}))
  return flight
 }
}
