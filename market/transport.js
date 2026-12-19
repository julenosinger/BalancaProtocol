// Public, read-only market requests. Never cache RPC envelopes or account queries.
const MarketTransport=(()=>{
 function create(send,clock=Date.now,limit=5){
  const flights=new Map(),cache=new Map(),cool=new Map(),queue=[]
  let active=0
  function drain(){
   while(queue.length&&active<limit){
    active++
    queue.shift()().finally(()=>{active--;drain()})
   }
  }
  function read(url,body,signal){
   signal?.throwIfAborted()
   const key=['meta','l2Book','metaAndAssetCtxs','candleSnapshot'].includes(body.type)?url+JSON.stringify(body):null
   const hit=cache.get(key),now=clock()
   if(hit&&now>=hit.at&&now<hit.until)return Promise.resolve(structuredClone(hit.value))
   let job=flights.get(key)
   if(!job||job.controller.signal.aborted){
    const controller=new AbortController()
    job={controller,count:0}
    if(key)flights.set(key,job)
    job.result=new Promise((resolve,reject)=>{
     queue.push(async()=>{
      try{
       controller.signal.throwIfAborted()
       const at=clock(),delay=(cool.get(url)||0)-at
       if(delay>0)throw Object.assign(Error('Endpoint cooling down'),{cooldown:delay})
       const value=await send(url,body,controller.signal)
       controller.signal.throwIfAborted()
       if(key&&((body.type==='l2Book'&&value?.coin===body.coin&&Array.isArray(value.levels))||
        (body.type==='metaAndAssetCtxs'&&Array.isArray(value?.[1]))||
        (body.type==='candleSnapshot'&&Array.isArray(value))||Array.isArray(value?.universe))){
        if(cache.size>=32)cache.delete(cache.keys().next().value)
        cache.set(key,{value,at,until:at+(body.type==='meta'?10000:800)})
       }
       resolve(value)
      }catch(e){
       if(e.cooldown)cool.set(url,Math.max(cool.get(url)||0,clock()+e.cooldown))
       reject(e)
      }finally{if(flights.get(key)===job)flights.delete(key)}
     })
     drain()
    })
   }
   job.count++
   return new Promise((resolve,reject)=>{
    let done=false
    const leave=()=>{
     if(done)return
     done=true
     signal?.removeEventListener('abort',stop)
     if(!--job.count)job.controller.abort()
    }
    const stop=()=>{leave();reject(Error('Cancelled'))}
    signal?.addEventListener('abort',stop,{once:true})
    job.result.then(v=>{leave();resolve(structuredClone(v))},e=>{leave();reject(e)})
   })
  }
  return read
 }
 return {create}
})()
if(typeof module==='object')module.exports=MarketTransport
