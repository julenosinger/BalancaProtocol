// Session-bound independent reads. Never construct a global account total.
const UnifiedEngine=(()=>{
 const node=typeof module!=='undefined'
 const {config,check,post,validAddress}=node?require('./common.js'):BalanceData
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
   let session=null,run=null
   function cancel(){
     const prev=run
     run=null
     prev?.controller.abort()
     clearTimeout(prev?.timer)
   }
   function context(env,address,visible){
     const s=visible&&Object.hasOwn(config,env)?{env,address:validAddress(address)?address.toLowerCase():null}:null
     if(s&&s.env===session?.env&&s.address===session.address)return
     cancel()
     session=s
     emit({type:'clear',session})
   }
   function expire(job){
     if(run!==job)return
     cancel()
     emit({type:'expired',session})
   }
   function tick(){
     if(run&&(now()>=run.until||now()<run.start))expire(run)
   }
   async function refresh(){
     if(!session?.address||run?.busy)return
     cancel()
     const start=now(),controller=new AbortController(),s=session
     const job=run={start,until:start+30000,busy:true,controller}
     const current=()=>{tick();return run===job&&!controller.signal.aborted}
     job.timer=setTimeout(()=>expire(job),30000)
     job.timer.unref?.()
     emit({type:'loading',session:s})
     async function matches(){
       try{check(await identity(s),'Wallet changed');return current()}
       catch{
         if(current()){cancel();emit({type:'identity',session:s})}
         return false
       }
     }
     if(identity&&!await matches())return
     if(!current())return
     let ok=0,partial=false
     const entries=Object.entries(sources(s.env,s.address,controller.signal,request))
     await Promise.all(entries.map(async([key,load])=>{
       try{
         const value=await load()
         if(!current())return
         if(identity&&!await matches())return
         // A slow source may not extend the lifetime of a previously rendered block.
         if(value.time!==undefined)job.until=Math.min(job.until,value.time+30000)
         if(!current())return
         if(value.complete===false||value.positions===null)partial=true
         emit({type:'result',key,value})
         ok++
       }catch(e){
         if(current())emit({type:'error',key,message:e.message})
       }
     }))
     if(!current())return
     job.busy=false
     emit({type:'done',session:s,ok,partial,at:now(),until:job.until})
   }
   return {context,tick,refresh}
 }
 return {create,sources}
})()
if(typeof module!=='undefined')module.exports=UnifiedEngine
