const test=require('node:test'),assert=require('node:assert/strict')
const {run,acquire,finish,control,cycle}=require('../cycle.cjs')
const {vars}=require('../config.cjs')
const fixture=()=>{
 const rows=new Map(),states=new Map()
 const kv={get:k=>structuredClone(states.get(k)),put:(k,v)=>states.set(k,structuredClone(v))}
 const db={prepare:()=>({bind:(...values)=>({run:async()=>{
  if(db.offline)throw Error('D1 unavailable')
  if(!rows.has(values[1]))rows.set(values[1],values)
  return {success:true}
 },first:async()=>db.control})})}
 return {kv,rows,env:{...vars,DB:db},db}
}
const ok=()=>({status:'SIMULATED',decision:{nextSeconds:30}})
test('alarms and scheduled tasks share one lease through expiry and restart',async()=>{
 const {kv,rows,env}=fixture()
 let count=0
 const calls=await Promise.all(Array.from({length:10},()=>run(kv,env,5,()=>100,async()=>{count++;return ok()})))
 assert.equal(count,1);assert.equal(calls.filter(x=>x==='DEFERRED').length,9)
 assert.equal(await run(kv,env,5,()=>40000,ok),'DEFERRED')
 assert.equal(await run(kv,env,6,()=>200,ok),'DEFERRED')
 assert.equal((await run(kv,env,6,()=>40000,ok)).status,'SIMULATED')
 assert.equal(rows.size,2)
})
test('late response cannot overwrite a recovered lease',()=>{
 const {kv}=fixture(),old=acquire(kv,1,0)
 const current=acquire(kv,9,121000)
 assert.throws(()=>finish(kv,old,ok(),121000),/LEASE_LOST/)
 assert.equal(finish(kv,current,ok(),121001).failures,0)
})
test('unavailable D1 preserves a completed audit record through restart',async()=>{
 const {kv,db,rows,env}=fixture()
 db.offline=true;await assert.rejects(run(kv,env,1,()=>0,ok),/unavailable/)
 assert.equal(kv.get('cycle').outbox.slot,1)
 db.offline=false;await run(kv,env,5,()=>60000,ok)
 assert.deepEqual([...rows.keys()],[1,5])
 assert.equal(kv.get('cycle').outbox,undefined)
})
test('cooldown doubles, redacts upstream text and closes only after success',async()=>{
 const {kv,env,rows}=fixture(),fail=async()=>{throw Error('sensitive upstream payload')}
 await run(kv,env,1,()=>0,fail)
 assert.equal(kv.get('cycle').next,60000)
 await run(kv,env,2,()=>60000,fail)
 assert.equal(kv.get('cycle').next,180000)
 assert.equal(kv.get('cycle').breaker,'OPEN')
 assert.equal(await run(kv,env,3,()=>100000,ok),'DEFERRED')
 await run(kv,env,4,()=>180000,ok)
 assert.equal(kv.get('cycle').breaker,'CLOSED')
 assert.doesNotMatch(JSON.stringify([...rows]),/sensitive/)
})
test('absence of controls, enabled writes, emergency and generation changes block preflight',async()=>{
 const {db,env}=fixture()
 for(const row of [null,{stopped:0,emergency_stop:0,generation:1},{stopped:1,emergency_stop:1,generation:1}]){
  db.control=row
  await assert.rejects(cycle(env,true),/EMERGENCY_STOP/)
 }
 db.control={stopped:1,emergency_stop:0,generation:1}
 assert.equal(await control(db),1);await assert.rejects(control(db,2),/CONTROL_CHANGED/)
})
