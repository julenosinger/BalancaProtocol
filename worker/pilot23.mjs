// Diagnostics only. No input is forwarded to an operational signer.
import release from '../automation/v5/testnet-history233.json' with {type:'json'}
const lanes=['witness','reconciler','reporter','verifier']
const flights=new Map()
const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').flatMap(k=>{
 const v=obj?.[k]
 return typeof v==='boolean'||Number.isSafeInteger(v)||typeof v==='string'&&/^(?:HYPE|0x[a-f0-9]{1,64}|-?\d{1,78})$/i.test(v)?[[k,v]]:[]
}))
const code=v=>typeof v==='string'&&/^[A-Z][A-Z_0-9]{1,48}$/.test(v)&&!/(?:SECRET|PASSWORD|KEY_|CREDENTIAL|TOKEN|BEARER)/.test(v)?v:'UNAVAILABLE'
function sanitize(role,r,p){
 if(r?.role!==role||r.chain!==p.input.chain||r.maySign!==false||r.writes!==0||
    r.planHash!==p.planHash||r.expected!==p.input[role])return {role,error:'PLAN_MISMATCH'}
 const identity=['MATCH','KEY_MISMATCH','NOT_CONFIGURED','INVALID_KEY','MISSING'].includes(r.identity)?r.identity:'UNVERIFIED'
 return {chain:r.chain,role,expected:p.input[role],planHash:p.planHash,identity,
  authorizedOnChain:r.authorizedOnChain===true&&r.contract==='PAUSED_GENESIS',
  contract:code(r.contract),...(r.error?{error:code(r.error)}:{}),maySign:false,writes:0,
  ...pick(r,'started observedAt orders'),block:pick(r.block,'number hash time'),
  prices:pick(r.prices,'asset index szDecimals hyperChain block hash time infoAt mark oracle externalMark externalOracle funding divergenceBps agree validSpread sameEconomicSource'),
  info:pick(r.info,'time position margin'),l1Read:pick(r.l1Read,'time position margin'),
  issues:Array.isArray(r.issues)?r.issues.slice(0,16).map(code):[]}
}
async function read(env,p,chain){
 const main=chain===99901
 const rows=await Promise.all(lanes.map(async role=>{
  if(!p)return {role,error:'RELEASE_REQUIRED'}
  const binding=env[(main?'V5_MAINNET_':'V5_')+role.toUpperCase()]
  if(!binding)return {role,error:'READ_BINDING_MISSING'}
  try{return sanitize(role,await binding.sample(),p)}
  catch{return {role,error:'UNAVAILABLE'}}
 }))
 const service=main?env.V5_MAINNET:env.V5_TESTNET
 const reasons=new Set(service?[]:['SIGNING_DISABLED'])
 for(const row of rows){
  if(row.error)reasons.add(row.error)
  if(!row.authorizedOnChain)reasons.add('NO_VERIFIED_GENESIS')
  if(row.identity!=='MATCH')reasons.add(row.role.toUpperCase()+'_NOT_READY')
  for(const x of row.issues||[])reasons.add(x)
 }
 return {scope:'DIAGNOSTIC_ONLY',chain,version:'2.3.3',observations:rows,blocked:[...reasons],
  quorumBinding:!!service,operatorBinding:!!env[main?'V5_MAINNET_OPERATOR':'V5_OPERATOR'],asOf:Date.now(),maySign:false,writes:0}
}
export async function pilot(req,env,ctx){
 const u=new URL(req.url)
 if(req.method!=='GET'||!['','?network=testnet','?network=mainnet'].includes(u.search))return new Response(null,{status:404})
 const main=u.search==='?network=mainnet',chain=main?99901:99801
 let p=main?null:release
 if(main&&env.MAINNET_V5_PUBLIC){
  try{const m=JSON.parse(env.MAINNET_V5_PUBLIC);if(m.input?.chain===chain&&m.hashes?.length===8)p=m}catch{}
 }
 const key=new Request(u.origin+'/api/v5/pilot?network='+(main?'mainnet':'testnet')+'&plan='+(p?.planHash||'none')+'&version=233')
 const cache=caches.default,saved=await cache.match(key)
 if(saved)return saved
 if(!flights.has(key.url))flights.set(key.url,read(env,p,chain).finally(()=>flights.delete(key.url)))
 const response=Response.json(await flights.get(key.url),{headers:{'cache-control':'public, max-age=90','X-Content-Type-Options':'nosniff'}})
 ctx.waitUntil(cache.put(key,response.clone()))
 return response
}
