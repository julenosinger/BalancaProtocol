// Preview only. No submitted user hash, RPC URL or arbitrary RPC method.
// Prefer the released deployment receipt to an unrelated finality sample.
import F from '../automation/v5/finality.cjs'
import P from '../automation/v5/pool.cjs'
import B from '../balances/common.js'
import C from '../automation/chain.cjs'
import {checkpoint} from './activation.mjs'

import release from '../automation/v5/testnet-history233.json' with {type:'json'}
const examples={
 testnet:release.hashes[7],
 mainnet:'0x49a711bac2f3eba1ac592c2c2b7949bb322b2c3833a2c97fdd9be3758c7f8705'
}
const contexts=new Map()
function context(key){
 if(!contexts.has(key)){
  const {chain,elysium}=B.config[key]
  contexts.set(key,{pool:P.createPool({chain,spacing:30000,capacity:16,timeout:19000}),
   direct:{name:'Elysium',batch:P.rpcTransport(elysium,(url,body,signal)=>C.send(url,body,signal,8000,key))},
   journal:F.start(chain,examples[key],null,'Elysium')})
 }
 return contexts.get(key)
}
export async function atomic(req,env){
 const reply=(status,obj)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}})
 const key=/^\?network=(testnet|mainnet)$/.exec(new URL(req.url).search)?.[1]
 if(req.method!=='GET'||!key)return reply(400,{error:'INVALID_REQUEST'})
 const s=context(key),chain=B.config[key].chain
 const base={network:key,chain,version:'2.3.3',writes:0,maySign:false,profile:key==='testnet'?'V5_CONFIGURATION':'NETWORK_FINALITY',
  sample:key==='testnet'?'CONFIGURE':'UNRELATED_NETWORK_TRANSACTION',hash:examples[key],priceWindow:30,positionWindow:300}
 const response=await s.pool.run('sample',[s.direct,{name:'Alchemy'}],async(send,name,signal)=>{
  if(name==='Alchemy'){
   const view=await checkpoint(env.LIVE,key,chain)
   F.check(view,'UNAVAILABLE')
   // This binding can corroborate headers only. Never infer a receipt from it.
   const header=b=>({number:F.header(b).number,hash:b.hash,timestamp:b.timestamp})
   const snapshot={chain,at:Date.now(),head:header(view.block),finalized:header(view.finalized),receipt:null,scope:'HEADERS_ONLY'}
   if(!s.last||Number(snapshot.head.number)>Number(s.last.head.number))s.last={...snapshot,provider:name}
   F.fresh(snapshot.head,Date.now())
   return snapshot
  }
  // Respect the same provider pacing as the coordinator, including the tag recheck.
  const origin=B.config[key].elysium
  const paced=C.paced((_,rows)=>send(rows.map(({method,params})=>[method,params])),
   signal,Date.now,undefined,null,origin)
  // A batch of multiple full headers can exhaust the public quota on its own.
  // Read the mutable head last, then recheck numbered blocks. Cancel the entire poll on failure.
  const v=await F.readView(s.journal,async rows=>{
   const indexed=rows.map(([method,params],index)=>({method,params,index}))
   const group=indexed.filter(x=>x.method!=='eth_getBlockByNumber')
   const headers=indexed.filter(x=>x.method==='eth_getBlockByNumber')
    .sort((a,b)=>Number(a.params[0]==='latest')-Number(b.params[0]==='latest'))
   const result=[]
   for(const batch of [...(group.length?[group]:[]),...headers.map(h=>[h])]){
    const answers=await paced(origin,batch,signal)
    batch.forEach((x,i)=>{result[x.index]=answers[i]})
   }
   return result
  })
  const at=Date.now(),j=F.advance(s.journal,v,at)
  const header=h=>h&&({number:h.number,hash:h.hash,timestamp:h.timestamp})
  s.journal=j
  return {chain,at,head:header(v.latest),safe:header(v.safe),finalized:header(v.finalized),
   scope:'SINGLE_RPC_SAMPLE',receipt:{status:j.status,state:j.state,canonical:j.canonical,confirmations:j.confirmations,
    inclusion:j.inclusion,quarantine:!!j.quarantine}}
 })
 if(response.value && (!s.last||response.provider==='Elysium'||Number(response.value.head.number)>=Number(s.last.head.number)))
  s.last={...response.value,provider:response.provider}
 if(!s.last)return reply(503,{...base,attempts:response.attempts,unavailable:true})
 const ageMs=Date.now()-Number(s.last.head.timestamp)*1000
 return reply(200,{...base,attempts:response.attempts,observation:s.last,ageMs,
  historical:!response.value||response.value.at!==s.last.at||ageMs>=15000||ageMs< -1500})
}
