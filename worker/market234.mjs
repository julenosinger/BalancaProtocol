// The public ledger and exchange tape have separate deadlines, cache keys,
// RPC budgets and failure domains. Nothing from this handler can sign.
import Gateway from '../automation/activation21/rpc234.cjs'
import R from '../multi/registry.js'
import Reads from '../multi/reads.js'
import L from '../automation/live.cjs'
import C from '../vault/verified-v5.cjs'
import Releases from '../automation/v5/releases234.cjs'
import {benchmark} from './stress233.mjs'

import {portfolio} from './portfolio234.mjs'
import {lane} from './read-lease234.mjs'
const coalesce=lane()
const headers={'Content-Type':'application/json','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}
const encode=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v)
export async function ledger(c,pack,signal,client){
 if(!client)return Gateway.gateway(c.key)((send,provider)=>ledger(c,pack,signal,{
  rpc:()=>portfolio(Reads.create(send,{capacity:1,spacing:380})(c,signal,'verify'),pack.plans[c.key]),block:R.block,provider}))
 const p=pack.plans[c.key],r=Releases.pinned(c.chain,p)
 const s=await C.open(client,c,signal,{plan:p,art:pack.art,hashes:r.hashes,records:r.history,readBalances})
 const result=await C.readProjection(s)
 C.fresh(s)
 return {...result,provider:'V5 · Elysium RPC · '+(client.provider||'direct'),balances:s.balances}
}
async function readBalances(s,{treasury,account}){
 const {c}=s
 const balances={}
 // Public account balances are informational. Never use them for a wallet review.
 const jobs=[['treasury',treasury],['dedicated',account]]
 await Promise.all(jobs.map(async ([name,owner])=>{
  const read=async (m,a)=>BigInt(await s.raw(m,[a,s.b.tag])).toString()
  const token=t=>read('eth_call',{to:t,data:'0x70a08231'+owner.slice(2).padStart(64,'0')})
  const [native,base,quote]=await Promise.all([read('eth_getBalance',owner),token(c.wrapped),token(c.usdc)].map(p=>p.catch(()=>null)))
  balances[name]={owner,native,base,quote}
 }))
 return balances
}
// Optional telemetry is scoped to the selected worker. It is never an
// execution permission. Even an absent monitor leaves both read lanes up.
export async function controls(service,p){
 if(!service)return null
 let timer
 try{
  const d=await Promise.race([service.status(),new Promise(r=>{timer=setTimeout(()=>r(null),1800)})])
  const o=d?.observed,c=o?.controls
  if(!o||o.chain!==p.chain||o.key!==p.network||d.chain!==p.chain||d.key!==p.network||d.stale!==false||
     o.maySign!==false||o.writes!==0||!Number.isSafeInteger(o.completed)||o.completed>Date.now()+1500||
     Date.now()-o.completed>=600000)return null
  // A stop may prevent ledger collection. It is a chain-wide halt, never a
  // positive authorization or evidence of a verification for another release.
  const emergency=o.error==='EMERGENCY_STOP'
  if(!emergency&&(o.ledger?.planHash!==p.planHash||c?.stopped!==1||c.emergency_stop!==0))return null
  const reason=emergency?'EMERGENCY_STOP':Array.isArray(o.blocked)?o.blocked.filter(x=>typeof x==='string'&&/^[A-Z_]{2,48}$/.test(x)).slice(0,12).join(' · '):''
  const native=o.native,manager=o.management
  const scalar=x=>/^-?\d{1,78}$/.test(String(x))?String(x):null
  const el1=native?.state==='PINNED'&&native.chain===p.chain&&native.account===p.roles.account&&
   native.asset===p.source.asset&&/^0x[0-9a-f]{64}$/i.test(native.hash)?
   {height:scalar(native.height),block:scalar(+native.block),hash:native.hash,mark:scalar(native.mark18),
    oracle:scalar(native.oracle18),gapBps:scalar(native.gapBps),at:scalar(native.ms),position:scalar(native.position),
    free:scalar(native.free),bid:scalar(native.bid18),ask:scalar(native.ask18)}:null
  const margin=p.roles?.account&&manager?.account===p.roles.account&&manager.financialWrites===0?{
   deficit:scalar(manager.deficit),used:scalar(manager.accounting?.used),at:scalar(manager.accounting?.at),
   maintenance:scalar(manager.accounting?.maintenance),spot:scalar(manager.accounting?.spotFree),
   net:scalar(manager.net),notional:scalar(manager.hedge?.notional),minimum:scalar(manager.hedge?.minimum),
   flags:manager.flags?.filter(x=>/^[A-Z_]{2,48}$/.test(x)).slice(0,15)
  }:null
  return {enabled:false,dryRun:true,emergency,at:o.completed,el1,margin,
   cycles:[{at:o.completed,stage:'V5 monitor',status:emergency?'Stopped':'Read only',reason}]}
 }catch{return null}finally{clearTimeout(timer)}
}
// Only allowlisted diagnostics leave this module. Never serialize provider
// bodies, binding exceptions, request data or transport URLs.
export function ledgerFailure(e){
 if(e?.name==='TimeoutError'||e?.name==='AbortError')return 'RPC_TIMEOUT'
 if(e?.message==='READ_EXPIRED'||e?.message==='READ_INTERRUPTED'||e?.message==='Aborted')return 'RPC_TIMEOUT'
 if(e?.temporary)return 'RPC_THROTTLED'
 if(e?.message==='Invalid or stale block'||e?.message==='Evidence expired · refresh the review.')return 'STALE_BLOCK'
 if(['REORG','V5 checkpoint changed.','Changed checkpoint.','Changed deployment checkpoint.'].includes(e?.message))return 'REORG'
 if(['V5 runtime changed.','WHYPE changed.','USDC changed.','USDC implementation changed.'].includes(e?.message))return 'BYTECODE_MISMATCH'
 if(['BAD_BATCH','BATCH_SIZE','BYTECODE_MISMATCH','EVENT_MISMATCH','TRANSACTION_MISMATCH','BAD_GAS_EVIDENCE','GAS_EVIDENCE_CONFLICT'].includes(e?.message))return e.message
 if(e?.message==='Unfinalized deployment.')return 'FINALITY_UNAVAILABLE'
 if(e?.name==='TypeError')return 'RPC_INVALID_RESPONSE'
 if(e?.message==='V5 ledger mismatch.')return 'LEDGER_MISMATCH'
 if(e?.message==='Unbound V5 identity.')return 'IDENTITY_MISMATCH'
 if(e?.message==='V5 risk configuration changed.')return 'RISK_CONFIG_CHANGED'
 return 'LEDGER_UNAVAILABLE'
}
export async function v5market(req,ctx,pack,env={}){
 const u=new URL(req.url),key=/^\?network=(mainnet|testnet)$/.exec(u.search)?.[1]
 const pool=u.pathname==='/api/v5/pool'
 if(!key||req.method!=='GET'||!pool&&u.pathname!=='/api/v5/live')return Response.json({error:'INVALID_NETWORK'},{status:400})
 const c=R.get(key),p=pack.plans[key]
 Releases.pinned(c.chain,p)
 const url=u.href+'&plan='+p.planHash+'&schema=234'
 const cache=globalThis.caches?.default
 const saved=await cache?.match(url).catch(()=>null)
 if(saved)return saved
 const run=async()=>{
  const meta={network:key,chain:c.chain,planHash:p.planHash,maySign:false,writes:0}
  if(pool)return {...meta,row:await ledger(c,pack,AbortSignal.timeout(14000))}
  const [tape,reference,monitor]=await Promise.all([L.observe(key,fetch,L.external,p),
   key==='mainnet'?benchmark().catch(()=>null):null,controls(key==='mainnet'?env.MAINNET_STATUS:env.TESTNET_STATUS,p)])
  return {...meta,tape,reference,controls:monitor}
 }
 try{
  const raw=await coalesce(url,20000,ctx,()=>run().then(encode))
  const response=new Response(raw,{headers:{...headers,'Cache-Control':'public, max-age=4'}})
  if(cache)ctx.waitUntil(cache.put(url,response.clone()).catch(()=>{}))
  return response
 }catch(e){
  const error=pool?ledgerFailure(e):'MARKET_DATA_UNAVAILABLE'
  return Response.json({error,chain:c.chain,writes:0,maySign:false},{status:503,headers})
 }
}

export async function archive236(req,ctx,pack,env){
 const u=new URL(req.url),key=u.searchParams.get('network')
 if(req.method!=='GET'||!['mainnet','testnet'].includes(key)||[...u.searchParams].length!==1)
  return Response.json({error:'INVALID_ENVIRONMENT'},{status:400,headers})
 const p=pack.plans[key]
 const url=new URL('/api/v5/history?schema=236&plan='+p.planHash,u.origin).href
 try{
  const hit=await caches.default.match(url)
  if(hit)return new Response(hit.body,{headers})
  const result=await env['V5_'+key.toUpperCase()].analytics()
  if(result.chain!==p.chain||result.planHash!==p.planHash||result.amm!==p.amm||!Array.isArray(result.history))throw Error()
  const bytes=encode(result)
  ctx.waitUntil(caches.default.put(url,new Response(bytes,{headers:{...headers,'Cache-Control':'public, max-age=60'}})).catch(()=>{}))
  return new Response(bytes,{headers})
 }catch{return Response.json({error:'HISTORY_UNAVAILABLE'},{status:503,headers})}
}
