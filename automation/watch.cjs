'use strict'
// Read-only observation loop. Use a single-writer KV (e.g. Durable Object storage.kv)
// per installation. Every key below is scoped by environment, chain and market.
const {context,inspect}=require('./fleet.cjs')
const {acquire,finish,stringify}=require('./cycle.cjs')
const {check,reason}=require('./config.cjs')
const {setTimeout:wait}=require('node:timers/promises')
function watcher(storage,key,read=inspect,now=Date.now){
 const {namespace}=context(key)
 const kv={
  get:k=>storage.get(namespace+'/'+k),
  put:(k,v)=>storage.put(namespace+'/'+k,v)
 }
 let active
 function stop(){
  kv.put('control',{stopped:true,generation:(kv.get('control')?.generation||0)+1})
  active?.abort()
 }
 function start(){
  // Explicit local start of observation only. Never edits the D1 write gate.
  const old=kv.get('control')
  if(old?.stopped===false)return
  kv.put('control',{stopped:false,generation:(old?.generation||0)+1})
 }
 async function tick(){
  const control=kv.get('control')
  check(control?.stopped===false,'EMERGENCY_STOP')
  const time=now(),slot=Math.floor(time/30000),ticket=acquire(kv,slot,time)
  if(!ticket)return {status:'DEFERRED',namespace,writes:0,next:kv.get('cycle').next}
  const controller=active=new AbortController()
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(60000)])
  let event
  try{
   const sample=await read(key,signal)
   check(!signal.aborted,'TIMEOUT')
   check(sample.namespace===namespace&&sample.key===key&&sample.writes===0&&sample.signing===false,'WRONG_TARGET')
   const failure=sample.network.unavailable||sample.protocol?.unavailable||sample.market?.unavailable
   event={status:failure?'ERROR':'OBSERVED',reason:failure||null,sample,
    decision:{nextSeconds:sample.protocol?.nextSeconds??120}}
  }catch(err){event={status:'ERROR',reason:reason(err)}}
  const live=kv.get('control')
  check(live?.stopped===false&&live.generation===control.generation,'EMERGENCY_STOP')
  const outcome={...event,namespace,stage:'OBSERVATION',writes:0,maySign:false}
  const state=finish(kv,ticket,outcome,now())
  return {...outcome,breaker:state.breaker,next:state.next}
 }
 return {tick,start,stop,last:()=>kv.get('cycle')?.outbox}
}
if(require.main===module)(async()=>{
 const key=process.argv[2],loop=process.argv[3]==='--watch'
 check(process.argv.length===(loop?4:3),'NETWORK_REQUIRED')
 const storage=new Map(),w=watcher({get:k=>storage.get(k),put:(k,v)=>storage.set(k,v)},key)
 const ctrl=new AbortController()
 process.once('SIGINT',()=>{w.stop();ctrl.abort()})
 w.start()
 try{
  do{
   const result=await w.tick()
   console.log(stringify(result))
   if(loop)await wait(Math.max(1000,result.next-Date.now()),null,{signal:ctrl.signal})
  }while(loop&&!ctrl.signal.aborted)
 }catch(err){if(!ctrl.signal.aborted)throw err}
 finally{w.stop()}
})().catch(err=>{console.error(reason(err));process.exitCode=1})
module.exports={watcher}
