// Each user requests independent proofs only for their own execution address.
import {getAddress} from '../automation/readonly-ethers.mjs'
import {source} from './observe238.mjs'
import D from '../automation/v5/failure235.cjs'
// Deployments without the private service binding are read-only by construction.
import testnet from '../automation/v5/testnet-history233.json' with {type:'json'}
const pools=new WeakMap()
const pick=(obj,names)=>Object.fromEntries(names.split(' ').map(name=>{
 const field=obj[name]
 if(typeof field!=='boolean'&&!(typeof field==='number'&&Number.isSafeInteger(field))&&
  !(typeof field==='string'&&/^(?:0x(?:[a-f0-9]{1,64})|-?[0-9]{1,78})$/i.test(field)))throw Error()
 return [name,field]
}))
function publicProof(response){
 const {order,pair,prices,signatures,block}=response,position=response.method==='reconcileAtomic'
 if(!Array.isArray(signatures)||signatures.length!==(position?2:4)||!signatures.every(x=>typeof x==='string'&&/^0x[0-9a-f]{130}$/i.test(x)))throw Error()
 const obs=x=>pick(x,'user market next size freeMargin observedAt evidence')
 return {...pick(response,'chain planHash expires'),method:response.method,signatures,
  order:pick(order,'trader buy size maxIn minOut deadline nonce version sequence height anchor'),
  pair:{info:obs(pair.info),read:obs(pair.read),...pick(pair,'firstHeight nextHeight firstBlock nextBlock sourceChain asset')},
  prices:position?null:{...pick(prices,'price time book sourceBlock'),feed:pick(prices.feed,'oracle mark depth time spread volatility slippage funding')},
  block:pick(block,'number hash parentHash timestamp')}
}
export async function quote(req,env,pack){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
 if(req.method!=='POST'||req.headers.get('Origin')!==new URL(req.url).origin||
  req.headers.get('Content-Type')!=='application/json'||Number(req.headers.get('Content-Length'))>600)
  return reply({error:'REQUEST_DENIED'},403)
 try{
  const raw=await req.text()
  if(raw.length>600)throw Error()
  const position=new URL(req.url).pathname==='/api/v5/reconcile'
  const q=JSON.parse(raw),{chain,planHash,trader,buy,size}=q
  if(Object.keys(q).sort().join()!=='buy,chain,planHash,size,trader'||![99801,99901].includes(chain)||
   !/^0x[0-9a-f]{64}$/.test(planHash)||!/^0x[0-9a-f]{40}$/i.test(trader)||typeof buy!=='boolean'||
   typeof size!=='string'||!/^\d{1,39}$/.test(size)||(position?(buy||size!=='0'):BigInt(size)<=0n)||BigInt(size)>=1n<<128n)throw Error()
  if(pack&&pack.plans[chain===99801?'testnet':'mainnet'].planHash!==planHash)return reply({error:'WRONG_RELEASE'},409)
  const service=chain===99801?env.V5_TESTNET:env.V5_MAINNET
  if(!service)return reply({error:'NO_AUTHORIZED_QUORUM'},409)
  if(chain===99801&&planHash!==testnet.planHash)return reply({error:'WRONG_RELEASE'},409)
  const address=getAddress(trader)
  const intent={purpose:position?'RECONCILE_ATOMIC':'SWAP_ATOMIC',trader:address,buy,size},key=JSON.stringify([chain,planHash,intent])
  // Never coalesce calls across versions of a private service binding.
  if(!pools.has(service))pools.set(service,new Map())
  const active=pools.get(service)
  // No cross-request I/O promises. D1 independently serializes across isolates.
  if(active.size>=8||active.has(key))return reply({error:'BUSY'},429)
  active.set(key,true)
  let response,lease,publicGrant
  try{
   if(typeof service.health==='function'){
    lease=await service.health()
    if(lease?.error==='EMERGENCY_STOP')return reply({error:'EMERGENCY_STOP'},409)
    if(!position&&lease?.mode==='CONTINUOUS_PUBLIC'){
     if(!lease.marketPolicy?.continuous)return reply({error:'WRONG_RELEASE'},409)
     if(!lease.marketPolicy.enabled)return reply({error:'STOPPED'},409)
     if(!lease.ready)return reply({error:'SIGNER_UNAVAILABLE'},409)
     if(BigInt(size)>BigInt(lease.marketPolicy.maxSize))return reply({error:'SIZE_LIMIT'},409)
    }
    if(!position&&lease?.marketPolicy?.enabled){
     publicGrant=lease.marketPolicy.id
     if(!/^0x[a-f0-9]{64}$/.test(publicGrant)||lease.chain!==chain||lease.planHash!==planHash)throw Error()
    }
    if(!publicGrant&&!lease?.active)return reply({error:lease?.error?'QUORUM_UNAVAILABLE':'OWNER_AUTHORIZATION_REQUIRED'},409)
    if(!publicGrant&&(lease.planHash!==planHash||lease.chain!==chain||!/^0x[a-f0-9]{64}$/.test(lease.grant)))throw Error()
   }
   // Guard only the isolated public Preview. Never replace a signer's
   // own history, grant check or reservation with a shared observation.
   const preview=env.PROMMX_SCOPE==='PUBLIC_PROOFS_ONLY'&&!position&&lease?.marketPolicy?.continuous
   const start=Date.now(),phase=start%60000
   if(preview&&phase>=52500){
    return reply({error:'CANDLE_ROLLOVER',role:'coordinator',stage:'assembly',retryAfterMs:60500-phase},409)
   }
   response=await service.quote({chain,planHash,intent,...(publicGrant?{publicGrant}:{})})
   if(preview){
    const now=Date.now(),ok=!response.error
    console.log(JSON.stringify({event:'round238',chain,phase,ms:now-start,
     reason:ok?'RETURNED':D.failure(response).error,remaining:ok?response.expires-now:null,
     inclusion:ok?Number(response.order?.deadline)*1000-now:null}))
    if(response.error==='STALE_CANDLES'&&now-start<7200){
     const local=await source(chain===99901?'mainnet':'testnet')
     // Never use the public result as a signer's candle. The same trader
     // may request one entirely new round after the publication delay.
     return reply({...D.failure(response),retryAfterMs:local.ok?850:1600},409)
    }
   }
  }finally{active.delete(key)}
  if(response.error)return reply(D.failure(response),409)
  if(response.chain!==chain||response.planHash!==planHash||response.method!==(position?'reconcileAtomic':'swapAtomic')||response.order.trader!==address||
   response.order.buy!==buy||String(response.order.size)!==size||!Number.isSafeInteger(response.expires)||Date.now()>=response.expires)throw Error()
  if(lease){
   const current=await service.health()
   if(current.error||current.chain!==chain||current.planHash!==planHash||(publicGrant?
    !current.marketPolicy?.enabled||current.marketPolicy.id!==publicGrant||(lease.marketPolicy.continuous?
     current.mode!=='CONTINUOUS_PUBLIC'||!current.marketPolicy.continuous||!current.ready:
     !Number.isSafeInteger(current.marketPolicy.expires)||current.marketPolicy.expires<=Date.now()):
    !current.active||current.grant!==lease.grant||current.expires<=Date.now()))return reply({error:'STOPPED'},409)
  }
  return reply({...publicProof(response),...(publicGrant?{publicGrant}:lease?{grant:lease.grant}:{})})
 }catch{return reply({error:'INVALID_ATOMIC_REQUEST'},400)}
}
