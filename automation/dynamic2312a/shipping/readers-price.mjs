// Service binding only. The history is compiled and sealed, never selected
// by the request. Each invocation owns its two independent RPC streams.
const origins={PUBLICNODE:'https://elysium-rpc.publicnode.com/',DRPC:'https://elysium.drpc.org/'}
const reject=()=>new Response(null,{status:404})
export class Review2312A extends WorkerEntrypoint {
 fetch(){return reject()}
 inspect(...args){return run02(this.env,args,false)}
 gasHeader(...args){return run02(this.env,args,true)}
}
async function run02(env,args,gasOnly){
  if(args.length||!env.RPC_CAPACITY||Object.keys(env).length!==1)throw Error('SCOPE')
  let id=0,reason='UNVERIFIED',until=0,transport
  const lanes=new Map()
  const pipe=pipeline({network:'mainnet',role:'executor',capacity:env.RPC_CAPACITY,
   send:(url,opt)=>globalThis.fetch(url,opt),
   emit:e=>{
    if(e.event!=='read')return
    if(Number.isSafeInteger(e.wait)&&e.wait>0)until=Math.max(until,Date.now()+e.wait)
    // Keep the original refusal across concurrent lanes and their cancellation.
    if(e.reason==='LEASE_EXPIRY')transport='LEASE_UNCONFIRMED'
    else if(transport==='LEASE_UNCONFIRMED')return
    else if(e.http===429||e.reason==='LIMIT'&&e.http===200)transport='RPC_THROTTLED'
    else if(e.http===408||e.reason==='TIMEOUT')transport??='TIMEOUT'
    else if(e.http>=500||['TRANSPORT','CAPACITY_DOWN'].includes(e.reason))transport??='RPC_UNAVAILABLE'
    else if(e.http===409)transport??='STATE_CHANGED'
    else if(e.http===401||e.http===403)transport??='DENIED'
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
  if(gasOnly){
   // No fee issuance, history import, order, wallet or user supplied parameters.
   const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),4800)
   try{
    const providers=Object.keys(origins).map(origin=>({origin,rpc:{
     send:(method,params)=>tracked(origin,method,params,abort.signal)}}))
    const value=await pairedGas(providers)
    abort.signal.throwIfAborted()
    if(transport)throw Error(transport)
    pipe.finish(200,'OK')
    return {scope:'GAS_ONLY_02',chain:99901,executable:false,maySign:false,
     writes:0,certified:0,deploymentAllowed:false,value}
   }catch(e){
    const expired=abort.signal.aborted
    abort.abort()
    while(pending.size)await Promise.allSettled([...pending])
    const error=transport||(expired?'TIMEOUT':e.message==='Gas stale'?'STALE_BLOCK':'STATE_CHANGED')
    pipe.finish(error==='RPC_THROTTLED'?429:error==='STATE_CHANGED'?409:503,error)
    return {error,retryMs:Math.max(0,until-Date.now())}
   }finally{clearTimeout(timer)}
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
export default {fetch:reject}
