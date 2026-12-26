// Read-only Preview observation. No quotes, private requests, leases or
// signatures. Per-isolate status is diagnostic only, never a source of proofs.
import L from '../automation/live.cjs'
import Registry from '../multi/registry.js'
const emit=event=>console.log(JSON.stringify({event:'watch238',at:Date.now(),...event}))
const latest=new Map()
const minute=t=>Math.floor(t/60000)
export async function source(key){
 const at=Date.now(),previous=latest.get(key)
 if(previous?.ok&&minute(previous.end)===minute(at))return previous
 const attempts=[]
 let result
 try{
  const value=await L.candles(key,fetch,undefined,e=>attempts.push(e))
  result={ok:true,end:value.end,count:value.count}
 }catch{
  result={ok:false,reason:attempts.at(-1)?.status||'NO_SAMPLE'}
 }
 emit({key,task:'candles',ms:Date.now()-at,attempts,...result})
 latest.set(key,result)
 return result
}
async function watch(key,task,read){
 const elapsed=Date.now()
 try{
  const stats=await read()
  emit({key,task,ms:Date.now()-elapsed,...stats})
 }catch(e){
  emit({key,task,ok:false,ms:Date.now()-elapsed,
   reason:e.name==='TimeoutError'?'TIMEOUT':e.status===429?'THROTTLED':'UNAVAILABLE'})
 }
}
async function balance(key,plan){
 const c=Registry.get(key),call=Registry.rpc(c,AbortSignal.timeout(6200),undefined,'index')
 const b=await Registry.block(c,call)
 const owner=plan.roles.treasury
 const [base,quote,gas]=await Promise.all([...[c.wrapped,c.usdc].map(to=>call('eth_call',[
  {to,data:'0x70a08231'+owner.slice(2).padStart(64,'0')},b.tag])),call('eth_getBalance',[owner,b.tag])])
 const end=await call('eth_getBlockByNumber',[b.tag,false])
 return {ok:end?.hash===b.hash&&[base,quote].every(x=>/^0x[0-9a-f]{64}$/i.test(x))&&/^0x[0-9a-f]+$/i.test(gas)}
}
export async function observe(event,env,pack){
 if(env.PROMMX_SCOPE!=='PUBLIC_PROOFS_ONLY'||event.cron!=='* * * * *')return
 const n=minute(event.scheduledTime)
 await Promise.all(['mainnet','testnet'].map(async key=>{
  const prefix=key==='mainnet'?'V5_MAINNET':'V5_TESTNET'
  const tasks=[source(key)]
  if(n%5===0){
   tasks.push(watch(key,'balance',()=>balance(key,pack.plans[key])))
   tasks.push(watch(key,'quorum',async()=>{
    const r=await env[prefix].health()
    return {ok:r.ready===true,policy:r.marketPolicy?.enabled===true}
   }))
  }
  if(n%15===(key==='mainnet'?3:8)){
   for(const role of ['WITNESS','RECONCILER','REPORTER','VERIFIER']){
    const binding=(key==='mainnet'?prefix:'V5')+'_'+role
    tasks.push(watch(key,role,async()=>{
     // Existing unsigned read method. No begin, seal or quote.
     const x=await env[binding].sample()
     const p=pack.plans[key]
     const verified=x.role===role.toLowerCase()&&x.chain===p.chain&&x.planHash===p.planHash&&
      x.maySign===false&&x.writes===0&&!x.error&&x.identity==='MATCH'
     const elapsed=x.observedAt-x.started
     const candles=Array.isArray(x.issues)&&!x.issues.includes('STALE_CANDLES')&&!!x.prices
     return {ok:verified&&candles&&x.authorizedOnChain===true,candles,verified,
      observationMs:Number.isSafeInteger(elapsed)&&elapsed>=0?elapsed:null}
    }))
   }
  }
  await Promise.all(tasks)
 }))
}
