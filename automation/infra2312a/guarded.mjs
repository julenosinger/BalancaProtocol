import candles from '../../market/candles238.cjs'
// Scoped to private Workers. A denied read has no fallback to an unmetered fetch.
const providers=new Map([['elysium-rpc.publicnode.com','PUBLICNODE'],['rpc.elysium.kinetiq.xyz','KINETIQ'],['elysium.drpc.org','DRPC'],['api.hyperliquid.xyz','HYPER_INFO'],['rpc.hyperliquid.xyz','HYPER_EVM'],
 ['testnet-rpc.elysium.kinetiq.xyz','KINETIQ_TEST'],['api.hyperliquid-testnet.xyz','HYPER_INFO_TEST'],['rpc.hyperliquid-testnet.xyz','HYPER_EVM_TEST']])
const methods=new Set(['eth_chainId','eth_getCode','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount','eth_blockNumber','eth_getBlockByNumber','eth_getBlockByHash','eth_getBalance','eth_getStorageAt','eth_call','eth_getLogs','eth_estimateGas','eth_gasPrice','eth_feeHistory','eth_maxPriorityFeePerGas'])
const info=new Set(['candleSnapshot','l2Book','metaAndAssetCtxs','allMids','clearinghouseState','spotClearinghouseState','openOrders','userFillsByTime','userAbstraction','userRole','userFunding','meta','userNonFundingLedgerUpdates','extraAgents'])
// Read classification is strict for these origins. Never send a mixed RPC batch.
// Externally signed transactions use the original transport once, unmodified.
// Reserve the documented base plus the maximum response surcharge before dispatch.
// The two time-bounded account feeds can return up to thousands of records.
export function infoUnits(type){
 if(['l2Book','allMids','clearinghouseState','spotClearinghouseState'].includes(type))return 2
 if(type==='userRole')return 60
 if(type==='candleSnapshot')return 21
 if(['userFillsByTime','userFunding','userNonFundingLedgerUpdates'].includes(type))return 520
 return 20
}
async function classify(url,init,network){
 const req=url instanceof Request?url:null
 const u=new URL(req?req.url:url)
 const source=providers.get(u.hostname)
 if(!source){
  if(network)throw Error('READ_ORIGIN')
  return
 }
 if(network&&(!['mainnet','testnet'].includes(network)||source.endsWith('_TEST')!==(network==='testnet')))throw Error('READ_NETWORK')
 if(u.protocol!=='https:'||u.search||u.port||u.username||u.password||u.hash||
    u.pathname!==(source.startsWith('HYPER_EVM')?'/evm':source.startsWith('HYPER_INFO')?'/info':'/')||
    String(init?.method??req?.method).toUpperCase()!=='POST')throw Error('READ_SCOPE')
 let raw=init?.body??(req&&await req.clone().text())
 if(raw instanceof ArrayBuffer||ArrayBuffer.isView(raw))raw=new TextDecoder('utf-8',{fatal:true}).decode(raw)
 if(typeof raw!=='string'||raw.length>524288)throw Error('READ_SCOPE')
 let body
 try{body=JSON.parse(raw)}catch{throw Error('READ_SCOPE')}
 if(source.startsWith('HYPER_INFO')){
  if(!info.has(body?.type))throw Error('READ_SCOPE')
  const query=body.type==='candleSnapshot'?body.req:null
  if(network&&body.type==='candleSnapshot'&&(!query||query.coin!=='HYPE'||query.interval!=='1m'||query.endTime-query.startTime!==359999))throw Error('READ_SCOPE')
  return {source,labels:[body.type],weight:1,query,units:infoUnits(body.type)}
 }
 const list=[].concat(body)
 if(!network&&(typeof READS_ONLY_2312A==='undefined'||!READS_ONLY_2312A)&&list.length===1&&list[0]?.method==='eth_sendRawTransaction')return
 if(!list.length||list.length>12||list.some(x=>!methods.has(x?.method)))throw Error('READ_SCOPE')
 return {source,labels:[...new Set(list.map(x=>x.method))],weight:list.length,ids:list.map(x=>x.id)}
}
function candleIssue(v,query){
 if(!Array.isArray(v)||v.length<6)return 'INCOMPLETE_CANDLES'
 const end=query?.endTime+1
 if(query?.coin!=='HYPE'||query.interval!=='1m'||query.startTime!==end-360000)return 'BAD_CANDLES'
 try{candles.normalize(v,end)}catch(e){
  return ['INCOMPLETE_CANDLES','CONFLICTING_CANDLES'].includes(e.message)?e.message:'BAD_CANDLES'
 }
 if(candles.boundary(Date.now())!==end)return 'CANDLE_ROLLOVER'
}
// The enclosing transport is scoped to one role. Never share partial observations
// across origins, readers, networks, signers or UTC minute boundaries.
export function recovery(clock=Date.now){
 const windows=new Map()
 return (source,query,rows)=>{
  const end=query?.endTime+1
  if(!Number.isSafeInteger(end)||end%60000||query.coin!=='HYPE'||query.interval!=='1m'||
     query.startTime!==end-360000||!Array.isArray(rows)||rows.length>64)throw Error('BAD_CANDLES')
  if(end!==candles.boundary(clock()))throw Error('CANDLE_ROLLOVER')
  let slot=windows.get(source)
  if(!slot||slot.end!==end){
   slot={end,partial:[],attempt:0}
   windows.set(source,slot)
  }
  if(slot.fault)throw Error(slot.fault)
  slot.attempt++
  // Validate every field checked by the canonical normalizer, even on a short page.
  // Keep only original source rows. Never fill an empty response from an old set.
  const current=new Map()
  try{
   for(const r of rows){
    if(!Number.isSafeInteger(r?.t))throw Error('BAD_CANDLES')
    if(r.t<query.startTime||r.t>=end)continue
    const old=current.get(r.t)
    if(old&&['s','i','T','o','h','l','c','n','v'].some(k=>old[k]!==r[k]))throw Error('CONFLICTING_CANDLES')
    current.set(r.t,r)
   }
   const combined=[...slot.partial,...current.values()]
   const out=candles.normalize(combined,end)
   if(!current.size)throw Error('INCOMPLETE_CANDLES')
   if(candles.boundary(clock())!==end)throw Error('CANDLE_ROLLOVER')
   const recovered=current.size<6
   slot.partial=[]
   const attempt=slot.attempt
   slot.attempt=0
   return {out,recovered,attempt}
  }catch(e){
   if(e.message==='INCOMPLETE_CANDLES'){
    slot.partial=[...new Map([...slot.partial,...current.values()].map(r=>[r.t,r])).values()]
   }else{
    slot.partial=[]
    slot.fault=e.message
   }
   throw Object.assign(e,{attempt:slot.attempt})
  }
 }
}

export function guarded(binding,role,send=(...args)=>globalThis.fetch(...args),emit=r=>console.log(JSON.stringify(r)),recover=false,network=null){
 const restore=recovery()
 if(!['proof','public','executor','reporter','coordinator','review','verifier','witness','reconciler'].includes(role))throw Error('READ_ROLE')
 return async function read(url,init){
  const tag=await classify(url,init,network)
  if(!tag)return send(url,init)
  const {source,labels,weight,query,ids}=tag,id=crypto.randomUUID(),start=Date.now()
  const caller=init?.signal??(url instanceof Request?url.signal:null)
  const rank=['proof','review','executor'].includes(role)||labels.some(m=>['eth_getTransactionReceipt','eth_estimateGas','eth_getTransactionCount'].includes(m))?0:role==='public'?2:1
  const gate=async p=>{
   const r=await binding().fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify({source,id,...p}),signal:AbortSignal.timeout(2400)})
   if(!r.ok)throw Error('CAPACITY_DOWN')
   return r.json()
  }
  let attempt=1,reason='CAPACITY_DOWN',http=0,code=0,failed=false,limited=false,wait=0,acquired=false,partial=false,inconclusive=false
  try{
   caller?.throwIfAborted()
   const t=await gate({op:'start',rank,weight,...(recover&&tag.units?{units:tag.units}:{}),candle:labels[0]==='candleSnapshot'})
   if(t.admit!==true){
    reason=['OPEN','PROBING','BUSY','QUEUE_FULL','CANDLE_PAUSE','WEIGHT','CONFIG'].includes(t.why)?t.why:'BUSY'
    wait=Number.isSafeInteger(t.wait)?t.wait:1000
    throw Object.assign(Error(reason==='OPEN'?'RPC_THROTTLED':reason==='CANDLE_PAUSE'?'CANDLES_UNAVAILABLE':'BUSY'),{localBudget:true,retryMs:wait,wait2312:wait,retryAfter:String(Math.ceil(wait/1000))})
   }
   acquired=true
   caller?.throwIfAborted()
   reason='TRANSPORT'
   const stop=AbortSignal.timeout(10000)
   const r=await send(url,{...init,redirect:'manual',signal:caller?AbortSignal.any([stop,caller]):stop})
   http=r.status
   if(r.redirected||http>=300&&http<400){
    await r.body?.cancel()
    throw Error('READ_REDIRECT')
   }
   const hint=r.headers.get('Retry-After')
   if(hint){const n=/^\d+$/.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now();if(n>0)wait=Number.isSafeInteger(n)?n:Number.MAX_SAFE_INTEGER-Date.now()-86400000}
   limited=http===429
   failed=http>=500||http===408
   // Do not trust a broken response envelope as evidence of a healthy probe.
   // Return the original bytes to the existing independent financial parser.
   if(r.ok&&!source.startsWith('HYPER_INFO')){
    const rows=[].concat(await r.clone().json().catch(()=>null))
    const seen=new Set()
    for(const item of rows){
     const e=item?.error
     if(!item||!ids.includes(item.id)||seen.has(item.id)||!!e===Object.hasOwn(item,'result'))failed=true
     seen.add(item?.id)
     if(!e)continue
     if(Number.isInteger(e.code))code=e.code
     if([429,-32005,-32017].includes(e.code)||/rate limit|throttl|too many requests/i.test(String(e.message))){
      limited=true;break
     }
     reason=e.code===-32601?'UNSUPPORTED_METHOD':e.code===-32602?'INVALID_PARAMS':
      /archive|historical|trie/i.test(String(e.message))?'HISTORY':
      /revert/i.test(String(e.message))?'REVERT':'RPC_ERROR'
     inconclusive=true
    }
    if(!limited&&(failed||seen.size!==ids.length)){failed=true;reason='MALFORMED'}
   }else if(r.ok){
    if(recover&&labels[0]==='candleSnapshot'){
     try{
      const bytes=await r.arrayBuffer()
      if(!bytes.byteLength||bytes.byteLength>131072)throw Error('BAD_CANDLES')
      const rows=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
      const result=restore(source,query,rows)
      attempt=result.attempt
      reason=result.recovered?'CANDLES_RECOVERED':t.probe?'RECOVERED':'OK'
      return Response.json(result.out)
     }catch(e){
      attempt=e.attempt||1
      partial=true
      inconclusive=true
      reason=['INCOMPLETE_CANDLES','CONFLICTING_CANDLES','CANDLE_ROLLOVER'].includes(e.message)?e.message:'BAD_CANDLES'
      throw Error(reason)
     }
    }
    const v=await r.clone().json().catch(()=>null)
    if(v==null){failed=true;reason='MALFORMED'}
    else if(labels[0]==='candleSnapshot'){
     const issue=candleIssue(v,query)
     if(issue){reason=issue;partial=true;inconclusive=true}
    }
   }else{
    inconclusive=!failed
    reason=http===403?'HTTP_FORBIDDEN':'HTTP_FAILURE'
   }
   if(limited)reason='LIMIT'
   else if(reason==='TRANSPORT')reason=t.probe?'RECOVERED':'OK'
   return r
  }catch(e){
   if(acquired&&!partial){
    inconclusive=!!caller?.aborted
    failed=!inconclusive
    reason=e.message==='READ_REDIRECT'?'REDIRECT':inconclusive?'ABORTED':e.name==='TimeoutError'?'TIMEOUT':'TRANSPORT'
   }
   throw e
  }finally{
   if(acquired)await gate({op:'release',wait,limited,failed,partial,inconclusive}).catch(()=>{reason='LEASE_EXPIRY'})
   try{emit({event:'p2312a.budget',request:id,role,source,methods:labels,weight,ms:Date.now()-start,reason,http,code,wait,rank,attempt})}catch{}
  }
 }
}
