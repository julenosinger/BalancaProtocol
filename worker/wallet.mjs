import C from '../multi/registry.js'
import data from '../balances/common.js'
import engine from '../balances/engine.js'
import {indexCall} from './protocol.mjs'
import {walletCalls} from './aggregate.mjs'
const {check,validAddress,fresh}=data
const sources=['elysium','hyper','arc','core','gateway']
const recent=new Map()
const headers={'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const encode=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?{integer:String(v)}:v)
// No account database or general RPC proxy. All methods, assets and origins are chosen here.
async function load(key,source,address,signal){
 if(source==='core'||source==='gateway'||source==='hyper'){
  const post=async(url,body)=>{
   const r=await fetch(url,{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json'},redirect:'manual',signal})
   check(r.ok&&!r.redirected,'Unavailable')
   return r.json()
  }
  return engine.sources(key,address,signal,post)[source]()
 }
 const c=C.get((source==='arc'?'arc-':'')+key)
 const call=indexCall(c,signal),b=await C.block(c,call)
 const read=c.family==='Elysium'?await walletCalls(call,b,c,address):call
 const [native,usdc,wrap]=await Promise.all([Promise.resolve(read('eth_getBalance',[address,b.tag])).then(x=>data.uint(x)),
  C.asset(c,read,address,b),c.wrapped?C.asset(c,read,address,b,c.wrapped):null])
 const head=await call('eth_getBlockByNumber',[b.tag,false])
 check(head?.hash===b.hash&&head.number===b.tag&&fresh(b.time,Date.now()),'Stale or changed block')
 if(source==='arc'){
  check(native/10n**12n===usdc,'Inconsistent Arc USDC')
  return {...b,native,usdc}
 }
 return {height:BigInt(b.height),time:b.time,native,values:wrap==null?[usdc]:[usdc,wrap]}
}
export async function wallet(req){
 const fail=status=>new Response('{"error":"Wallet read unavailable"}',{status,headers})
 if(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin||
    req.headers.get('content-type')!=='application/json'||new URL(req.url).search)return fail(403)
 try{
  if(!(Number(req.headers.get('content-length'))>0&&Number(req.headers.get('content-length'))<=180))return fail(400)
  const body=await req.json(),{network,source,address}=body
  if(Object.keys(body).length!==3||!['testnet','mainnet'].includes(network)||!sources.includes(source)||!validAddress(address))return fail(400)
  // Bound calls per isolate and client, independently of address. No forwarding to a metered provider.
  const ip=req.headers.get('cf-connecting-ip')||'local',now=Date.now()
  const limit=recent.get(ip)
  if(!limit||limit.until<=now){
   if(recent.size>=512)recent.delete(recent.keys().next().value)
   recent.set(ip,{until:now+15000,n:1})
  }else if(++limit.n>15)return fail(429)
  const value=await load(network,source,address,AbortSignal.timeout(14500))
  return new Response(encode({network,source,value}),{headers})
 }catch{return fail(503)}
}
