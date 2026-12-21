// Session-bound independent reads. Never construct a global account total.
const UnifiedEngine=(()=>{
 const node=typeof module!=='undefined'
 const {config,check,post,validAddress,scoped}=node?require('./common.js'):BalanceData
 const adapters={
   elysium:node?require('./elysium.js'):ElysiumBalances,
   hyper:node?require('./hyperevm.js'):HyperEVMBalances,
   core:node?require('./hypercore.js'):HyperCoreBalances,
   gateway:node?require('./gateway.js'):CircleBalances
 }
 function sources(env,address,signal,request=post){
   check(Object.hasOwn(config,env)&&validAddress(address),'Invalid environment or account')
   const ctx={c:config[env],address,signal,request}
   return Object.fromEntries(Object.entries(adapters).map(([key,adapter])=>[key,()=>adapter.read(ctx)]))
 }
 function create(emit,{request=post,now=Date.now,identity}={}){
   const keys=Object.keys(adapters),jobs=new Map()
   let session=null
   function report(type,details={}){
     const entries=[...jobs.values()]
     const ok=entries.filter(j=>j.state==='Complete'||j.state==='Partial data').length
     const some=state=>entries.some(j=>j.state===state)
     const busy=some('Loading'),partial=ok<keys.length||some('Partial data')
     const status=!session?.address?'Disconnected':busy?'Loading':ok?(partial?'Partial data':'Complete'):
       some('Stale data')?'Stale data':entries.length?'Unavailable':'Ready to read'
     const loading=entries.filter(j=>j.state==='Loading').map(j=>j.key)
     emit({type,session,ok,busy,status,partial,loading,...details})
   }
   function cancel(key){
     const job=jobs.get(key)
     if(!job)return
     jobs.delete(key)
     clearTimeout(job.timer)
     job.controller.abort()
   }
   function context(env,address,visible,mode='wallet'){
     const s=visible&&Object.hasOwn(config,env)?{env,mode,address:validAddress(address)?address.toLowerCase():null}:null
     if(s&&s.env===session?.env&&s.address===session.address&&s.mode===session.mode)return
     keys.forEach(cancel)
     session=s
     report('clear')
   }
   function expire(key,job,stale=job.at!==undefined){
     if(jobs.get(key)!==job)return
     clearTimeout(job.timer)
     job.state=stale?'Stale data':'Unavailable'
     job.controller.abort()
     if(stale)report('expired',{key,at:job.at})
     else report('error',{key,message:'Request timed out'})
   }
   function tick(){
     const t=now()
     for(const [key,j] of jobs){
       if(!j.controller.signal.aborted&&(t>=j.until||t<j.start))expire(key,j)
     }
   }
   async function refresh(key){
     tick()
     const s=session
     if(!s?.address||key!==undefined&&!keys.includes(key))return
     const selected=key===undefined?keys:[key]
     if(selected.some(k=>jobs.get(k)?.state==='Loading'))return
     const start=now()
     const batch=selected.map(k=>{
       cancel(k)
       const job={key:k,start,until:start+30000,state:'Loading',controller:new AbortController()}
       jobs.set(k,job)
       job.timer=setTimeout(()=>expire(k,job),30000)
       job.timer.unref?.()
       return job
     })
     report('loading',{key})
     const current=j=>session===s&&jobs.get(j.key)===j&&!j.controller.signal.aborted
     async function matches(group){
       let valid=false
       try{valid=await identity(s)}catch{}
       tick()
       if(!group.some(current))return false
       if(!valid){
         keys.forEach(cancel)
         report('identity',{status:'Disconnected'})
         return false
       }
       return true
     }
     if(identity&&!await matches(batch))return
     await Promise.all(batch.map(async job=>{
       if(!current(job))return
       const {key,controller}=job
       let value,error
       try{value=await scoped(s.env,key,s.address,controller.signal,sources(s.env,s.address,controller.signal,request)[key])}
       catch(e){error=e instanceof Error?e.message:'Read failed'}
       tick()
       if(!current(job)||identity&&!await matches([job])||!current(job))return
       clearTimeout(job.timer)
       if(!value){
         if(['Stale HyperCore data','Stale RPC block','RPC block expired'].includes(error))return expire(key,job,true)
         job.state='Unavailable'
         controller.abort()
         report('error',{key,message:error})
         return
       }
       // A delayed response cannot extend the life of its block or request.
       job.at=value.time??now()
       job.until=Math.min(job.until,job.at+30000)
       tick()
       if(!current(job))return
       job.timer=setTimeout(()=>expire(key,job),job.until-now())
       job.timer.unref?.()
       job.state=value.complete===false||value.positions===null?'Partial data':'Complete'
       report('result',{key,value,at:job.at})
     }))
     if(batch.some(j=>jobs.get(j.key)===j))report('done',{key})
   }
   return {context,tick,refresh}
 }
 return {create,sources}
})()
if(typeof module!=='undefined')module.exports=UnifiedEngine
