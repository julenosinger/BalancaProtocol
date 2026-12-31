'use strict'
// Service-binding adapter. A reader receives exactly one named entrypoint.
// The adapter owns neither a lease nor any quota. Admission, renewal, pause
// and closing ACKs remain the responsibility of the unchanged ReadBudget.
const {profile}=require('../audit/seal.cjs')
const name='shipping/reader-scope.mjs'
const entrypoint=i=>'Meter'+String(i).padStart(2,'0')
function policy(i){
 const {chain,role}=profile(i-1)
 const test=chain===99801
 const sources=i===2?['DRPC','PUBLICNODE']:i===3?['PUBLICNODE','KINETIQ','DRPC']:i===6?['KINETIQ_TEST']:
  test?['HYPER_INFO_TEST','HYPER_EVM_TEST']:['HYPER_INFO','HYPER_EVM']
 return {i,sources,role:i>=7?role:null,rank:i>=7||i===2?0:i===1||i===4?2:1}
}
// This function is also emitted verbatim inside the isolated Worker's module.
async function scopeTicket(p,x){
 const check=ok=>{if(!ok)throw Error('SCOPE')}
 check(x&&typeof x==='object'&&!Array.isArray(x)&&p.sources.includes(x.source)&&
  typeof x.id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x.id))
 const info=x.source.startsWith('HYPER_INFO'),evm=x.source.startsWith('HYPER_EVM')
 check(p.role?x.lane===p.role:!Object.hasOwn(x,'lane'))
 const keys=['op','source','id','lane']
 if(x.op==='start'){
  keys.push('rank','weight','units','candle')
  const history=info&&x.units===120&&[1,4,5].includes(p.i)
  check(x.rank===(history?3:p.rank)&&Number.isSafeInteger(x.weight)&&x.weight>0&&x.weight<=8)
  check(x.candle===(info&&x.units===21))
  if(info)check(x.weight===1&&([2,20,21].includes(x.units)||history))
  else check(evm?x.units===x.weight:!Object.hasOwn(x,'units'))
  if(history&&Object.hasOwn(x,'deadline')){
   keys.push('deadline')
   const now=Date.now()
   check(Number.isSafeInteger(x.deadline)&&x.deadline>now&&x.deadline<=now+125000)
  }
 }else if(x.op==='release'){
  for(const k of ['limited','failed','partial','inconclusive']){
   keys.push(k)
   if(Object.hasOwn(x,k))check(typeof x[k]==='boolean')
  }
  keys.push('wait')
  if(Object.hasOwn(x,'wait'))check(Number.isSafeInteger(x.wait)&&x.wait>=0)
 }else check(x.op==='cancel')
 check(Object.keys(x).every(k=>keys.includes(k)))
 // Reusing a reader-local identifier in a different worker, lane or
 // network cannot cancel or release a different consumer's active lease.
 const data=JSON.stringify(['PROMMX2312A_METER',p.i,x.source,x.id])
 const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))
 const s=Array.from(new Uint8Array(raw,0,16),b=>b.toString(16).padStart(2,'0')).join('')
 return {...x,id:[s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20)].join('-')}
}
async function route(env,p,req){
 const url='https://capacity.invalid/read'
 if(req.url!==url||req.method!=='POST'||!req.body)return new Response(null,{status:403})
 let x
 try{
  let size=0,text=''
  const d=new TextDecoder('utf8',{fatal:true})
  for await(const part of req.body){
   size+=part.length
   if(size>1024)throw Error('SIZE')
   text+=d.decode(part,{stream:true})
  }
  x=await scopeTicket(p,JSON.parse(text+d.decode()))
 }catch{return new Response(null,{status:403})}
 return env.COMMON.fetch(url,{method:'POST',redirect:'manual',body:JSON.stringify(x),signal:req.signal})
}
function source(){
 const lines=["import {WorkerEntrypoint} from 'cloudflare:workers'",
  scopeTicket.toString(),route.toString(),'export default {fetch(){return new Response(null,{status:404})}}']
 for(let i=1;i<=14;i++)lines.push('export class '+entrypoint(i)+' extends WorkerEntrypoint{'+
  'fetch(req){return route(this.env,'+JSON.stringify(policy(i))+',req)}}')
 return lines.join('\n')+'\n'
}
module.exports={name,entrypoint,policy,scopeTicket,source}
