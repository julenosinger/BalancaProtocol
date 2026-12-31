// Internal Testnet supplemental risk channel. Independent raw source checks
// are performed inside each pricing reader. No fake bar reaches observe().
import {Observation2312A as Original} from 'sealed-reader'
export {default} from 'sealed-reader'
import {pipeline,validatePage} from '../../infra2312a/pipeline.mjs'
import H from '../../v5/hyper235.cjs'
import risk from '../index-risk.cjs'
const info='https://api.hyperliquid-testnet.xyz/info',evm='https://rpc.hyperliquid-testnet.xyz/evm'
const check=(v,k='INDEX_INVALID')=>{if(!v)throw Error(k)}
const plan={roles:{account:INDEX_ACCOUNT},source:{chain:998,asset:135}}
async function sample(env,page){
 check(env.RPC_CAPACITY&&Object.keys(env).length===1,'SCOPE')
 const now=Date.now(),end=Math.floor(now/60000)*60000+(page?0:60000),expires=end+(page?15000:0)
 check(now>=expires-15000&&now<expires,'INDEX_WINDOW')
 const deadline=AbortSignal.timeout(expires-now),packets=[]
 let seq=0,starts=0,ack=0,until=0
 const last={}
 const pipe=pipeline({network:'testnet',role:INDEX_ROLE,capacity:env.RPC_CAPACITY,
  emit:e=>{
   if(e.event==='read'&&e.wait>0)until=Math.max(until,Date.now()+e.wait)
   if(e.event==='lease'&&e.cause==='GRANTED')starts++
   if(e.event==='lease'&&e.cause==='CLOSED')ack++
  },
  send:async(u,o)=>{
   check(u===info||u===evm)
   const r=await globalThis.fetch(u,o)
   if(r.status!==200||r.headers.has('retry-after'))return r
   const bytes=await r.arrayBuffer()
   check(bytes.byteLength>0&&bytes.byteLength<=(u===evm?524288:2097152))
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
   packets.push([JSON.parse(o.body),data,Date.now()])
   return new Response(bytes,{headers:{'content-type':'application/json'}})
  }})
 const read=async(url,q)=>{
  const delay=(last[url]||0)+(url===evm?140:115)-Date.now()
  if(delay>0)await new Promise(r=>setTimeout(r,delay))
  deadline.throwIfAborted()
  check(Date.now()>=until,'RPC_THROTTLED')
  last[url]=Date.now()
  const r=await pipe.read(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(q),signal:deadline})
  if(r.status!==200||r.headers.has('retry-after')){
   await r.body?.cancel()
   throw Error(r.status===429?'RPC_THROTTLED':'SOURCE')
  }
  return r.json()
 }
 let tail=Promise.resolve()
 const rpc=(method,params)=>tail=tail.then(async()=>{
  const id=++seq,x=await read(evm,{method,params,jsonrpc:'2.0',id})
  check(x?.id===id&&x.jsonrpc==='2.0'&&!x.error&&x.result!=null)
  return x.result
 })
 const ready=n=>check(!deadline.aborted&&Date.now()<expires&&starts===n&&ack===n&&packets.length===n,'INDEX_INCOMPLETE')
 if(page){
  const q={type:'candleSnapshot',req:{coin:'HYPE',interval:'1m',startTime:end-360000,endTime:end-1}}
  let partial=false
  try{await read(info,q)}catch(e){
   if(e.message!=='INCOMPLETE_CANDLES')throw e
   partial=true
  }
  ready(1)
  const [,raw,received]=packets[0]
  const clean=validatePage(raw,end)
  check(partial===(clean.length<6))
  // Pass only price/volume fields to the independently validating calculator.
  const rows=raw.filter(r=>r.t>=q.req.startTime&&r.t<end)
   .map(({t,T,s,i,o,h,l,c,v,n})=>({t,T,s,i,o,h,l,c,v,n}))
  return {role:INDEX_ROLE,end,raw:rows,received}
 }
 const user=INDEX_ACCOUNT
 const feed=async()=>{
  for(const q of [{type:'metaAndAssetCtxs'},{type:'l2Book',coin:'HYPE'},
   {type:'clearinghouseState',user},{type:'openOrders',user}])await read(info,q)
 }
 const tasks=await Promise.allSettled([feed(),H.snapshot(rpc,plan)])
 for(const task of tasks)if(task.status==='rejected')throw task.reason
 ready(8)
 const result=risk.observe(packets,INDEX_ROLE,user,end,Date.now())
 return JSON.parse(JSON.stringify(result,(_,v)=>typeof v==='bigint'?String(v):v))
}
export class Observation2312A extends Original{
 async observe(...args){check(args.length===0,'SCOPE');return super.observe()}
 async point(...args){check(args.length===0,'SCOPE');return super.point()}
 async verify(...args){check(args.length===1,'SCOPE');return super.verify(...args)}
 async index(...args){check(!args.length,'SCOPE');return sample(this.env,false)}
 async pages(...args){check(!args.length,'SCOPE');return sample(this.env,true)}
}
