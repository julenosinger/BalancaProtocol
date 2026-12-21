'use strict'
// A transient read capability. Never transport a URL, a credential or signed bytes.
const {check,reason}=require('../config.cjs')
const C=require('../chain.cjs'),W=require('../policy.cjs')
const P=require('../../vault/positions.cjs')
const {profile}=require('../networks.cjs')
const quantity=x=>typeof x==='string'&&/^0x(0|[1-9a-f][0-9a-f]*)$/i.test(x)
const precompile=id=>'0x'+id.padStart(40,'0')
const prices=['806','807'].map(precompile)
function permit(side,role,p,method,args){
 check(Array.isArray(args)&&['witness','reconciler'].includes(role)&&['call','l1'].includes(side),'RPC_DENIED')
 const [q,tag]=args
 const ext=side==='l1'
 if(method==='eth_chainId'||!ext&&method==='eth_gasPrice')return !args.length
 if(method==='eth_getBlockByNumber')return args.length===2&&tag===false&&(q==='latest'||q==='finalized'||quantity(q))
 if(!ext&&method==='eth_getTransactionCount')return args.length===2&&q===p[role]&&['latest','pending'].includes(tag)
 if(!ext&&method==='eth_getBalance')return args.length===2&&C.roles.some(k=>p[k]===q)&&quantity(tag)
 if(!ext&&method==='eth_getCode')return args.length===2&&[p.base,p.usd,p.amm,p.mandate].includes(q)&&quantity(tag)
 if(!q||!/^0x[0-9a-f]{8,1024}$/i.test(q.data)||!['eth_call','eth_estimateGas'].includes(method))return false
 if(method==='eth_call'?args.length!==2||!quantity(tag):args.length!==1)return false
 if(Object.keys(q).sort().join(',')==='data,to'&&method==='eth_call'){
  if(ext)return ['800','80a','80f'].map(precompile).concat(prices).includes(q.to)
  if([p.base,p.usd].includes(q.to))return q.data==='0x313ce567'||q.data==='0x70a08231'+p.amm.slice(2).padStart(64,'0')
  const abi=q.to===p.amm?C.a:q.to===p.mandate?C.h:null
  const fn=abi?.getFunction(q.data.slice(0,10))
  return !!fn?.constant&&(!fn.inputs.length&&q.data.length===10||
   fn.name==='ledger'&&[p.base,p.usd].some(token=>abi.encodeFunctionData(fn,[token])===q.data))
 }
 if(ext||Object.keys(q).sort().join(',')!=='data,from,to,value'||q.to!==p.mandate||q.value!=='0x0'||
    q.from!==p[role]||!q.data.startsWith(W.selectors[role]))return false
 const fn=W.functions[role],parsed=C.h.decodeFunctionData(fn,q.data),obs=parsed.at(-1)
 return obs.user===p.account&&obs.market===p.market&&C.h.encodeFunctionData(fn,parsed)===q.data
}
async function batch(io,role,p,side,jobs){
 try{
  check(Array.isArray(jobs)&&jobs.length>0&&jobs.length<=64&&
   jobs.every(([m,a])=>permit(side,role,p,m,a)),'RPC_DENIED')
  return {values:await Promise.all(jobs.map(([m,a])=>io[side](m,a)))}
 }catch(e){return {error:reason(e)}}
}
// Preserve same-turn groups so the coordinator can aggregate zero-argument getters.
function client(port,side){
 let jobs=[]
 async function drain(){
  const q=jobs
  jobs=[]
  try{
   const r=await port.batch(side,q.map(x=>x.args))
   check(!r.error&&r.values?.length===q.length,r.error||'BAD_RPC_RESPONSE')
   q.forEach((x,i)=>x.resolve(r.values[i]))
  }catch(e){for(const x of q)x.reject(e)}
 }
 return (m,args=[])=>new Promise((resolve,reject)=>{
  if(!jobs.length)queueMicrotask(drain)
  jobs.push({args:[m,args],resolve,reject})
 })
}
async function pricesAt(io,native,p){
 return pricesForIndex(io,native,profile(p).index)
}
async function pricesForIndex(io,native,index){
 const word='0x'+index.toString(16).padStart(64,'0')
 const [mark,oracle]=await Promise.all(prices.map(async to=>{
  const raw=await io.l1('eth_call',[{to,data:word},native.height])
  check(/^0x[0-9a-f]{64}$/i.test(raw)&&BigInt(raw)>0n&&BigInt(raw)<2n**64n,'INVALID_PRICE')
  return BigInt(raw)
 }))
 await C.canonical(io.l1,{number:native.height,hash:native.hash,timestamp:'0x'+Math.floor(native.time/1000).toString(16)})
 check(P.fresh(native.time),'STALE_OBSERVATION')
 return {mark,oracle,block:native.height,index,divergent:100n*(mark>oracle?mark-oracle:oracle-mark)>oracle}
}
async function quotes(io,native,p){
 const data=await pricesAt(io,native,p)
 check(!data.divergent,'DIVERGENT_PRICE')
 return data
}
function ports(port,p,signal){
 const io=C.clients(signal,undefined,profile(p).network.env)
 return {...io,call:client(port,'call'),l1:client(port,'l1')}
}
module.exports={batch,client,ports,quotes,pricesAt,pricesForIndex,permit}
