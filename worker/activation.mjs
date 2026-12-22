// A separate cached, authenticated checkpoint for when public node sampling is throttled.
// Never splice events, role authorizations or execution inputs across block heights.
export async function checkpoint(service,key,chain,now=Date.now()){
 try{
  const res=await service.fetch('https://observer.internal/live?network='+key+'&index=1',{signal:AbortSignal.timeout(4800)})
  if(!res.ok)return null
  const data=await res.json(),v=data.observed,h=v?.block,f=v?.finalized
  if(data.network!==key||data.chain!==chain||data.writes!==0||data.maySign!==false||v?.chain!==chain||
   v.provider!=='Alchemy'||v.live?.arb?.id!==String(chain)||Number(v.live.arb.height)!==Number(h?.number))return null
  for(const b of [h,f]){
   if(!/^0x[0-9a-f]{64}$/i.test(b.hash)||BigInt(b.hash)===0n||!Number.isSafeInteger(Number(b.number))||
    !Number.isSafeInteger(Number(b.timestamp))||Number(b.number)<=0||Number(b.timestamp)<=0)return null
  }
  const gapSeconds=Number(h.timestamp)-Number(f.timestamp),ageMs=now-Number(h.timestamp)*1000
  if(gapSeconds<0||ageMs< -1500||Number(h.number)<Number(f.number)||h.number===f.number&&h.hash!==f.hash)return null
  const c=data.controls
  const monitor=c?{breaker:c.breaker,emergency:c.emergency,enabled:c.enabled,dryRun:c.dryRun}:null
  const ledger=v.protocol
  return {chain,source:v.provider,asOf:v.at,ageMs,stale:ageMs>=15000,scope:'HISTORICAL_ONLY',maySign:false,
   writes:0,block:h,finalized:f,arbSys:v.live.arb,gapSeconds,monitor,
   protocol:ledger?{market:ledger.market,paused:ledger.paused,rows:ledger.rows,
    revision:v.live.state.revision,sequence:v.live.state.sequence,marginFresh:v.live.state.marginFresh,
    positionFresh:v.live.state.positionFresh}:null}
 }catch{return null}
}
// The preview can read the latest private snapshot. No role or scheduler RPC is proxied.
export async function activation(request,env){
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}
 const reply=(status,body)=>Response.json(body,{status,headers})
 const p=new URL(request.url).searchParams,key=p.get('network')
 if(request.method!=='GET'||p.size!==1||!['testnet','mainnet'].includes(key))return reply(400,{error:'INVALID_REQUEST'})
 const chain=key==='mainnet'?99901:99801
 try{
  const binding=key==='mainnet'?env.MAINNET_STATUS:env.TESTNET_STATUS
  const [doc,cached]=await Promise.all([binding.status(),checkpoint(env.LIVE,key,chain)])
  const valid=x=>x?.chain===chain&&x.key===key&&x.maySign===false&&x.writes===0
  if(!valid(doc)||doc.version!=='2.1'||(doc.observed!==null&&!valid(doc.observed)))throw Error()
  const status={...doc,authenticatedCheckpoint:cached}
  const json=JSON.stringify(status)
  if(/private.key|secret|mnemonic|api.key|https?:|bearer\s/i.test(json))throw Error()
  return reply(200,status)
 }catch{return reply(503,{error:'MONITOR_UNAVAILABLE',chain,writes:0,maySign:false})}
}
