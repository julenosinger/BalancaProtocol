// Render the existing control center against one V5 release without exposing
// any private entrypoint. Only the scoped, sanitized public DTOs are read.
import {serve} from '../automation/status.mjs'
import {pilot} from './pilot23.mjs'
import {v5market} from './market234.mjs'
import registry from '../automation/v5/releases234.cjs'
export async function center(req,env,ctx,pack){
 const u=new URL(req.url),network=/^\?network=(testnet|mainnet)$/.exec(u.search)?.[1]
 if(!network||req.method!=='GET')return new Response(null,{status:404})
 const p=pack.plans[network],chain=p.chain,record=registry.pinned(chain,p)
 const url=path=>new Request(u.origin+'/api/v5/'+path+u.search)
 const json=async job=>{try{const r=await job;if(r.ok)return await r.json()}catch{}return null}
 // Reserve verification and diagnostics can otherwise fan out to the same
 // public gateway from five different workers. Give the ledger first use.
 const reserve=json(v5market(url('pool'),ctx,pack,env))
 const [pool,feed,roles,schedule]=await Promise.all([
  reserve,json(v5market(url('live'),ctx,pack,env)),reserve.then(()=>json(pilot(url('pilot'),env,ctx))),
  Promise.resolve().then(()=>(network==='mainnet'?env.MAINNET_STATUS:env.TESTNET_STATUS).status()).catch(()=>null)])
 const row=pool?.row,g=row?.state,t=feed?.tape
 const o=schedule?.chain===chain&&schedule.key===network&&schedule.observed?.chain===chain&&
  !schedule.stale&&schedule.observed.maySign===false&&schedule.observed.writes===0?schedule.observed:null
 const verified=o?.ledger?.planHash===p.planHash?o:null
 const identities={},gas={}
 for(const role of ['witness','reconciler','reporter','verifier']){
  const a=roles?.observations?.find(x=>x.role===role&&x.planHash===p.planHash)
  const r=verified?.signers?.[role]
  identities[role]=[a?.authorizedOnChain?'Role verified':'Check role',a?.identity||'Unavailable'].join(' · ')
  if(r?.authorized===true&&r.account===p.roles[role])gas[role]=r.balance
 }
 identities.operator=g?.operator==null?'Unverified':BigInt(g.operator)===0n?'Revoked':'Configured on chain'
 const flags=[...new Set([...(verified?.blocked??[]),...(roles?.blocked??[])])]
 const last=verified?.completed
 const age=Date.now()-(row?.stamp||0)
 const v={chain,amm:p.amm,mandate:p.mandate,...p.roles}
 const dto={pins:v,publicProofs:roles?.quorum?.marketPolicy?.continuous?!!roles.quorum.marketPolicy.enabled:null,manualProofs:roles?.quorum?.ready===true,permitActive:roles?.quorum?.active===true,enabled:false,dryRun:true,identities,emergency:feed?.controls?.emergency,
  lastOK:last,next:o?.next,lastError:o?.error||o?.rpcError?{code:o.error||o.rpcError,at:o.completed}:null,
  cycles:[{at:last??row?.stamp,action:'V5 · read',status:verified?.risk?.status||'Snapshot only',reason:flags.join(' · '),
   state:!row?'Ledger unavailable':age>=30000?'Historical ledger':'V5 ledger verified',gas,
   paused:row?.paused,block:row?.height,position:g?.position,sequence:g?.sequence,available:t?.account?.free,
   infoPosition:t?.account?.position,nativePosition:t?.external?.position,infoAt:t?.account?.time,nativeAt:t?.external?.time,
   inventory:row?.base.reserves,usd:row?.quote.reserves,net:verified?.risk?.exposure,proposal:verified?.risk?.proposal,
   minMargin:g?.minMargin}],
  receipts:record.history.map(r=>({tx:r.tx,finality:r.name+' · finalized #'+r.height}))}
 return serve(new Request(u.origin+'/automation'),env,dto)
}
