'use strict'
// Mainnet-only adapter for the isolated shipping graph. Never re-number a
// sealed reader, move capacity between origins or replace the shared meter.
const {profile}=require('../audit/seal.cjs')
const {policy,scopeTicket}=require('./isolated-scope.cjs')
const ids=Object.freeze([1,2,3,5,7,9,11,13])
const check=ok=>{if(!ok)throw Error('MAINNET_SCOPE')}
function matrix(){
 const rows=[]
 for(let i=1;i<=14;i++){
  const p=profile(i-1)
  check((p.chain===99901)===ids.includes(i))
  if(p.chain!==99901)continue
  const q=policy(i)
  check(q.sources.length&&q.sources.every(n=>!n.includes('TEST')))
  rows.push(Object.freeze({id:i,role:p.role,chain:p.chain,rank:q.rank,
   binding:'READER_'+String(i).padStart(2,'0'),archive:i===1||i===5,
   proof:i>=7,certified:false}))
 }
 return Object.freeze(rows)
}
// One instance per invocation, never shared across Workers requests.
// The underlying ReaderSet still validates independent witnesses, timestamps,
// code and roles. No cached result can survive the read that produced it.
function session(set){
 const active=new Map()
 function once(key,read){
  if(active.has(key))return active.get(key).then(structuredCloneResult)
  const job=Promise.resolve().then(read).finally(()=>{if(active.get(key)===job)active.delete(key)})
  active.set(key,job)
  return job.then(structuredCloneResult)
 }
 function structuredCloneResult(x){return structuredClone(x)}
 function read(i){
  check(ids.includes(i))
  // Proof reads are never shared. Each attestation keeps its own lifecycle.
  if(i>=7)return set.read(i)
  return once(i,()=>i===2?set.reviewCost():set.read(i))
 }
 return Object.freeze({read,reviewCost:()=>read(2),market:()=>read(1),state:()=>read(3),
  cohort:()=>set.cohort('mainnet')})
}
// Check reader scope before entering the existing COMMON controller.
// Heavy runs use its separate signed archive path. Missing capacity is a
// denial; never split a 120 unit ticket or borrow a critical reservation.
async function permit(i,request){
 check(ids.includes(i))
 const p=policy(i)
 const ticket=await scopeTicket(p,request)
 if(ticket.op==='start'&&ticket.units===120)
  check((i===1||i===5)&&ticket.rank===3&&ticket.source==='HYPER_INFO')
 return ticket
}
// Construct an isolated adapter from the original ids. No live discovery,
// no import of accounts into the public application and no service writes.
function attach(items,bindings){
 const selection=matrix()
 check(Array.isArray(items)&&Array.isArray(selection))
 const indexed=Array.from({length:14},()=>Object.freeze({chain:0,id:0}))
 const env=Object.create(null)
 for(const {id,role,chain,binding} of selection){
  const matches=items.filter(x=>x.id===id)
  const item=matches[0]
  check(matches.length===1&&item.chain===chain&&item.network==='mainnet'&&item.role===role&&item.binding===binding&&
   Object.hasOwn(bindings,binding)&&typeof bindings[binding]?.[id>=7?'observe':'inspect']==='function')
  indexed[id-1]=Object.freeze({...item})
  env[binding]=bindings[binding]
 }
 const {readerSet}=require('./readers-route.cjs')
 const Main=readerSet(class {constructor(){this.env=Object.freeze(env)}},indexed)
 return session(new Main())
}
module.exports={matrix,session,permit,attach}
