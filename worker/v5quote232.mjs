// The browser can only request a Treasury-permitted swap bound to one trader.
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
 const {order,pair,prices,signatures,block}=response
 if(!Array.isArray(signatures)||signatures.length!==4||!signatures.every(x=>typeof x==='string'&&/^0x[0-9a-f]{130}$/i.test(x)))throw Error()
 const obs=x=>pick(x,'user market next size freeMargin observedAt evidence')
 return {...pick(response,'chain planHash expires'),method:'swapAtomic',signatures,
  order:pick(order,'trader buy size maxIn minOut deadline nonce version sequence height anchor'),
  pair:{info:obs(pair.info),read:obs(pair.read),...pick(pair,'firstHeight nextHeight firstBlock nextBlock sourceChain asset')},
  prices:{...pick(prices,'price time book sourceBlock'),feed:pick(prices.feed,'oracle mark depth time spread volatility slippage funding')},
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
  const q=JSON.parse(raw),{chain,planHash,trader,buy,size}=q
  if(Object.keys(q).sort().join()!=='buy,chain,planHash,size,trader'||![99801,99901].includes(chain)||
   !/^0x[0-9a-f]{64}$/.test(planHash)||!/^0x[0-9a-f]{40}$/i.test(trader)||typeof buy!=='boolean'||
   typeof size!=='string'||!/^\d{1,39}$/.test(size)||BigInt(size)<=0n||BigInt(size)>=1n<<128n)throw Error()
  if(pack&&pack.plans[chain===99801?'testnet':'mainnet'].planHash!==planHash)return reply({error:'WRONG_RELEASE'},409)
  const service=chain===99801?env.V5_TESTNET:env.V5_MAINNET
  if(!service)return reply({error:'NO_AUTHORIZED_QUORUM'},409)
  if(chain===99801&&planHash!==testnet.planHash)return reply({error:'WRONG_RELEASE'},409)
  const intent={purpose:'SWAP_ATOMIC',trader,buy,size},key=JSON.stringify([chain,planHash,intent])
  // Never coalesce calls across versions of a private service binding.
  if(!pools.has(service))pools.set(service,new Map())
  const active=pools.get(service)
  if(active.size>=8&&!active.has(key))return reply({error:'BUSY'},429)
  if(!active.has(key))active.set(key,service.quote({chain,planHash,intent}).finally(()=>active.delete(key)))
  const response=await active.get(key)
  if(response.error)return reply({error:['STATE_CHANGED','EXPIRED','STOPPED','PRICE_DIVERGENCE','INSUFFICIENT_MARGIN','LIQUIDITY','DAILY_VOLUME','SCOPE','MISSING_GRANT','UNORDERED','SUBSTITUTED_SOURCE','STALE_SOURCE','ACCOUNT_CHANGED','RISK_EDGE','PRICE_DISAGREEMENT','REORG','TREASURY_BOUNDS','SIGNER_DISABLED'].includes(response.error)?response.error:'PROOF_DENIED'},409)
  if(response.chain!==chain||response.planHash!==planHash||response.method!=='swapAtomic'||response.order.trader!==trader||
   response.order.buy!==buy||String(response.order.size)!==size||!Number.isSafeInteger(response.expires)||Date.now()>=response.expires)throw Error()
  return reply(publicProof(response))
 }catch{return reply({error:'INVALID_ATOMIC_REQUEST'},400)}
}
