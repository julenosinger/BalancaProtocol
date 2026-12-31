// Service binding only. The history is compiled and sealed, never selected
// by the request. Each invocation owns its two independent RPC streams.
const origins={PUBLICNODE:'https://elysium-rpc.publicnode.com/',DRPC:'https://elysium.drpc.org/'}
const reject=()=>new Response(null,{status:404})
export class Review2312A extends WorkerEntrypoint {
 fetch(){return reject()}
 async inspect(...args){
  if(args.length||!this.env.RPC_CAPACITY||Object.keys(this.env).length!==1)throw Error('SCOPE')
  let id=0,reason='UNVERIFIED',until=0
  const last={}
  const pipe=pipeline({network:'mainnet',role:'executor',capacity:this.env.RPC_CAPACITY,
   send:(url,opt)=>globalThis.fetch(url,opt),
   emit:e=>{if(e.event==='read'&&Number.isSafeInteger(e.wait)&&e.wait>0)until=Math.max(until,Date.now()+e.wait)}})
  const read=async(origin,method,params,signal)=>{
   if(!Object.hasOwn(origins,origin)||until>Date.now())throw Error('RPC_THROTTLED')
   const starts=last[origin]??=[]
   for(;;){
    if(signal.aborted||until>Date.now())throw Error('BUSY')
    const delay=pacing(starts,Date.now())
    if(!delay)break
    await new Promise(resolve=>setTimeout(resolve,delay))
   }
   starts.push(Date.now())
   const q={method,params,jsonrpc:'2.0',id:++id}
   const response=await pipe.read(origins[origin],{method:'POST',body:JSON.stringify(q),signal,
    headers:{'content-type':'application/json'}})
   if(response.status!==200||response.headers.has('retry-after')){
    await response.body?.cancel()
    throw Error(response.status===429||response.headers.has('retry-after')?'RPC_THROTTLED':'STATE_CHANGED')
   }
   const r=await response.json()
   if(r?.jsonrpc!=='2.0'||r.id!==q.id||r.error||r.result==null)throw Error('STATE_CHANGED')
   return r.result
  }
  const pending=new Set()
  const tracked=(...args)=>{
   const job=read(...args)
   pending.add(job)
   const done=()=>pending.delete(job)
   job.then(done,done)
   return job
  }
  const entry=binder(records,seal,tracked,x=>{reason=x.code})
  const r=await entry(new Request('https://private.invalid/intent/fees',{credentials:'omit'}))
  await Promise.allSettled([...pending])
  const value=await r.json()
  pipe.finish(r.status,r.ok?'OK':reason)
  if(!r.ok)return {error:reason,retryMs:Math.max(0,until-Date.now())}
  if(value.scope!=='READ_ONLY_02'||value.maySign!==false||value.executable!==false||value.chain!==99901||
    value.writes!==0||value.certified!==0||value.deploymentAllowed!==false)throw Error('ENVELOPE')
  return {scope:'UNSIGNED',id:2,chain:99901,maySign:false,writes:0,certified:0,executable:false,value}
 }
}
export default {fetch:reject}
