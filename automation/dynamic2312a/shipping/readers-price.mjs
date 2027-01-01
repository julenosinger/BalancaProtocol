// Service binding only. The history is compiled and sealed, never selected
// by the request. Each invocation owns its two independent RPC streams.
const origins={PUBLICNODE:'https://elysium-rpc.publicnode.com/',DRPC:'https://elysium.drpc.org/'}
const reject=()=>new Response(null,{status:404})
export class Review2312A extends WorkerEntrypoint {
 fetch(){return reject()}
 async inspect(...args){
  if(args.length||!this.env.RPC_CAPACITY||Object.keys(this.env).length!==1)throw Error('SCOPE')
  let id=0,reason='UNVERIFIED',until=0,transport
  const lanes=new Map()
  const pipe=pipeline({network:'mainnet',role:'executor',capacity:this.env.RPC_CAPACITY,
   send:(url,opt)=>globalThis.fetch(url,opt),
   emit:e=>{
    if(e.event!=='read')return
    if(Number.isSafeInteger(e.wait)&&e.wait>0)until=Math.max(until,Date.now()+e.wait)
    // Keep the original refusal across concurrent lanes and their cancellation.
    if(e.http===429||e.reason==='LIMIT'&&e.http===200)transport='RPC_THROTTLED'
    else if(e.http===503||e.reason==='TRANSPORT')transport??='RPC_UNAVAILABLE'
    else if(e.reason==='TIMEOUT')transport??='TIMEOUT'
   }})
  const lane=origin=>feeQueue(async(body,signal)=>{
   if(until>Date.now())throw Error('RPC_THROTTLED')
   const response=await pipe.read(origins[origin],{method:'POST',body:JSON.stringify(body),signal,
    headers:{'content-type':'application/json'},credentials:'omit',redirect:'manual'})
   if(response.status!==200||response.redirected||response.headers.has('retry-after')){
    await response.body?.cancel()
    throw Error(response.status===429||response.headers.has('retry-after')?'RPC_THROTTLED':'STATE_CHANGED')
   }
   return response.json()
  })
  const read=async(origin,method,params,signal)=>{
   if(!Object.hasOwn(origins,origin)||until>Date.now())throw Error('RPC_THROTTLED')
   if(!lanes.has(origin))lanes.set(origin,lane(origin))
   return lanes.get(origin)({method,params,jsonrpc:'2.0',id:++id},signal)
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
  if(!r.ok&&transport&&['UNVERIFIED','STATE_CHANGED','BUSY'].includes(reason))reason=transport
  pipe.finish(r.status,r.ok?'OK':reason)
  if(!r.ok)return {error:reason,retryMs:Math.max(0,until-Date.now())}
  if(value.scope!=='READ_ONLY_02'||value.maySign!==false||value.executable!==false||value.chain!==99901||
    value.writes!==0||value.certified!==0||value.deploymentAllowed!==false)throw Error('ENVELOPE')
  return {scope:'UNSIGNED',id:2,chain:99901,maySign:false,writes:0,certified:0,executable:false,value}
 }
}
export default {fetch:reject}
