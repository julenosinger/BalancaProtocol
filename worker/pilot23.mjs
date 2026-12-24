// Diagnostics only. No input is forwarded to an operational signer.
import release from '../automation/v5/testnet-history233.json' with {type:'json'}
import mainnetRelease from '../automation/v5/mainnet-history234.json' with {type:'json'}
const lanes=['witness','reconciler','reporter','verifier']
import {inspect} from './quorum234a.mjs'
import {lane} from './read-lease234.mjs'
const coalesce=lane()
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
  authorizedOnChain:r.authorizedOnChain===true&&['PAUSED_GENESIS','VERIFIED_V5'].includes(r.contract),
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
  if(!row.authorizedOnChain)reasons.add(main?'V5_ROLE_NOT_VERIFIED':'NO_VERIFIED_GENESIS')
  if(row.identity!=='MATCH')reasons.add(row.role.toUpperCase()+'_NOT_READY')
  for(const x of row.issues||[])reasons.add(x)
 }
 return {scope:'DIAGNOSTIC_ONLY',chain,version:'2.3.4',observations:rows,blocked:[...reasons],
  quorumBinding:!!service,operatorBinding:!!env[main?'V5_MAINNET_OPERATOR':'V5_OPERATOR'],asOf:Date.now(),maySign:false,writes:0}
}
export async function pilot(req,env,ctx){
 const u=new URL(req.url)
 if(req.method!=='GET'||!['','?network=testnet','?network=mainnet'].includes(u.search))return new Response(null,{status:404})
 const main=u.search==='?network=mainnet',chain=main?99901:99801
 const p=main?mainnetRelease:release
 const key=new Request(u.origin+'/api/v5/pilot?network='+(main?'mainnet':'testnet')+'&plan='+(p?.planHash||'none')+'&version=235a')
 const cache=globalThis.caches?.default,saved=await cache?.match(key)
 const service=main?env.V5_MAINNET:env.V5_TESTNET
 // The diagnostic samples can be cached. Never cache the authorization lease.
 const latest=async response=>{
  if(!service)return response
  const x=await response.json(),quorum=await inspect(service,{chain,planHash:p.planHash})
  const why=quorum.error||(!quorum.ready?'SIGNER_UNAVAILABLE':quorum.marketPolicy?.continuous?(quorum.marketPolicy.enabled?null:'STOPPED'):!quorum.active&&!quorum.marketPolicy?.enabled?'OWNER_AUTHORIZATION_REQUIRED':null)
  return Response.json({...x,quorum,blocked:why?[...x.blocked,why]:x.blocked},
   {headers:{'cache-control':'no-store','X-Content-Type-Options':'nosniff'}})
 }
 if(saved)return latest(saved)
 let status
 try{status=JSON.parse(await coalesce(key.url,29000,ctx,async()=>JSON.stringify(await read(env,p,chain))))}
 catch{return Response.json({error:'SAMPLE_INTERRUPTED',writes:0,maySign:false},{status:503,headers:{'cache-control':'no-store'}})}
 const age=status.observations.every(r=>r.authorizedOnChain)?90:15
 const response=Response.json(status,{headers:{'cache-control':'public, max-age='+age,'X-Content-Type-Options':'nosniff'}})
 if(cache)ctx.waitUntil(cache.put(key,response.clone()).catch(()=>{}))
 return latest(response)
}
