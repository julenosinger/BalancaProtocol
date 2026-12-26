// One browser pool per provider. Worker I/O must stay within its invocation.
const RpcReads=(()=>{
 const allowed=new Set('eth_chainId eth_blockNumber eth_getBlockByNumber eth_getTransactionByHash eth_getTransactionReceipt eth_call eth_getCode eth_getBalance eth_getLogs eth_estimateGas eth_gasPrice eth_getTransactionCount eth_getStorageAt'.split(' '))
 const priority={position:-1,swap:0,verify:0,interactive:1,index:2}
 const transient=e=>[408,429,502,503,504,-32005,-32002,-32016,-32017].includes(e.status)||/rate limit|too many requests|timed? ?out|network or cors/i.test(e.message)
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 function create(send,{now=Date.now,sleep=wait,random=Math.random,timeout=14000,capacity=2,spacing=650}={}){
  const lanes=new Map()
  let serial=0
  return function connect(c,signal,category='interactive'){
   const key=c.chain+'|'+c.rpcURL
   if(!lanes.has(key))lanes.set(key,{queue:[],active:0,pending:new Map(),until:0,breaker:{},batch:c.family==='Elysium'})
   const lane=lanes.get(key)
   const unavailable=(e,method)=>Object.assign(Error(new URL(c.rpcURL).host+' · '+method+' · '+e.message),{temporary:true,status:e.status})
   function drain(){
    if(lane.active>=(lane.batch&&lane.verifying?1:capacity)||!lane.queue.length)return
    lane.queue.sort((a,b)=>priority[a.category]-priority[b.category])
    if(lane.active&&lane.batch&&priority[lane.queue[0].category]<=0)return
    // A six-to-ten request preflight previously put eth_call in the
    // first envelope, imposing a cooldown even on simple header reads.
    // Keep five per POST, stable IDs and the original call-rate limits.
    if(lane.batch&&lane.queue[0].category==='swap'){
     const jobs=lane.queue.filter(j=>j.category==='swap')
     if(jobs.length>5&&jobs.length<=10){
      const small=jobs.filter(j=>j.body.method!=='eth_call')
      const take=Math.min(5,small.length,jobs.length-2)
      if(jobs.length-take<=5){
       const front=new Set(small.slice(0,take))
       lane.queue.sort((a,b)=>Number(front.has(b))-Number(front.has(a)))
       lane.queue[0].packet=take
      }
     }
    }
    const first=lane.queue.shift()
    if(!first.listeners.size){queueMicrotask(drain);return}
    first.run(first)
    queueMicrotask(drain)
   }
   function finish(job,error,value){
    if(lane.pending.get(job.key)===job)lane.pending.delete(job.key)
    for(const listener of job.listeners)listener(error,value)
    job.listeners.clear()
   }
   async function run(first){
    let jobs=[first],controller=new AbortController()
    if(priority[category]<=0)lane.verifying=true
    if(lane.batch&&category!=='interactive'){
     while(jobs.length<(first.packet||5)&&lane.queue[0]?.category===category){
      const next=lane.queue.shift()
      if(next.listeners.size)jobs.push(next)
     }
    }
    lane.active++
    const needed=()=>jobs.some(j=>j.listeners.size)
    for(const j of jobs)j.cancel=()=>{if(!needed())controller.abort()}
    const methods=[...new Set(jobs.map(j=>j.body.method))].join('/')
    try{
     for(let attempt=0;needed();attempt++){
      const remaining=Math.max(lane.until,lane.breaker[category]||0)-now()
      if(lane.breaker[category]>now()||remaining>6000)throw unavailable(Error('Cooldown · retry in '+Math.ceil(remaining/1000)+'s'),methods)
      if(remaining>0){await sleep(remaining);attempt--;continue}
      try{
       const batch=jobs.length>1
       if(batch&&jobs.some(j=>j.body.method==='eth_call'))lane.until=now()+(lane.slowUntil>now()?Math.max(1100,spacing):category==='swap'?Math.min(350,spacing):spacing)
       const response=await send(c.rpcURL,batch?jobs.map(j=>j.body):jobs[0].body,controller.signal,timeout)
       if(batch&&[-32600,-32601].includes(response?.error?.code))throw Object.assign(Error('Unsupported batch'),{status:400})
       const rows=batch?response:[response]
       if(!Array.isArray(rows)||rows.length!==jobs.length||new Set(rows.map(r=>r?.id)).size!==jobs.length)
        throw Object.assign(Error('Invalid RPC envelope'),{status:response?.error?.code})
       const results=jobs.map(({body})=>{
        const row=rows.find(r=>r?.id===body.id)
        if(row?.jsonrpc!=='2.0'||Object.hasOwn(row,'result')===Object.hasOwn(row,'error'))throw Error('Invalid RPC identity')
        if(row.error!==undefined&&(!row.error||!Number.isInteger(row.error.code)))throw Error('Invalid RPC error')
        return row
       })
       const failed=[]
       let retryError
       results.forEach((row,i)=>{
        if(row.error&&transient({status:row.error.code,message:row.error.message})){
         failed.push(jobs[i])
         retryError=Object.assign(Error('RPC rate limit or timeout '+row.error.code),{status:row.error.code})
        }else{
         const error=row.error?unavailable(Error('RPC rejected '+row.error.code),jobs[i].body.method):null
         if(error){
          error.rpcCode=row.error.code
          const raw=row.error.data,bytes=typeof raw==='string'?raw:raw?.data
          if(typeof bytes==='string'&&bytes.length<=2058&&/^0x([0-9a-f]{2}){4,}$/i.test(bytes)){
           error.revertData=bytes
           error.temporary=false
          }
         }
         finish(jobs[i],error,row.result)
        }
       })
       if(failed.length){jobs=failed;throw retryError}
       return
      }catch(e){
       if(jobs.length>1&&e.status===400){
        lane.batch=false;lane.queue.unshift(...jobs);return
       }
       if(!needed())return
       if(!transient(e))throw unavailable(e,methods)
       if([429,-32017,-32005].includes(e.status))lane.slowUntil=now()+60000
       const header=e.retryAfter
       const retry=header?(/^\d+$/.test(header)?Number(header)*1000:Date.parse(header)-now()):0
       const delay=Math.max(retry||0,500*2**attempt)+Math.floor(random()*300)
       lane.until=Math.max(lane.until,now()+delay)
       if(attempt>=2||delay>6000){
        lane.breaker[category]=Math.max(lane.until,now()+5000)
        throw unavailable(Error(e.message+' · retry in '+Math.ceil((lane.breaker[category]-now())/1000)+'s'),methods)
       }
      }
     }
    }catch(e){for(const j of jobs)finish(j,e)}
    finally{if(priority[category]<=0)lane.verifying=false;lane.active--;queueMicrotask(drain)}
   }
   return (method,params=[])=>new Promise((resolve,reject)=>{
    if(!allowed.has(method))return reject(Error('Read-only RPC'))
    if(signal?.aborted)return reject(Error('Cancelled'))
    const k=JSON.stringify([category,method,params])
    let job=lane.pending.get(k)
    if(!job){
     job={key:k,body:{method,params:structuredClone(params),id:++serial,jsonrpc:'2.0'},category,listeners:new Set(),run}
     lane.pending.set(k,job);lane.queue.push(job);queueMicrotask(drain)
    }
    const cancel=()=>{
     job.listeners.delete(listener)
     if(!job.listeners.size){lane.pending.delete(k);job.cancel?.()}
     reject(Error('Cancelled'))
    }
    const listener=(err,value)=>{
     signal?.removeEventListener('abort',cancel)
     if(err)reject(err)
     else resolve(structuredClone(value))
    }
    signal?.addEventListener('abort',cancel,{once:true})
    job.listeners.add(listener)
   })
  }
 }
 return {create}
})()
if(typeof module!=='undefined')module.exports=RpcReads
