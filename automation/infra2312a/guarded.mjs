import candles from '../../market/candles238.cjs'
// Scoped to private Workers. A denied read has no fallback to an unmetered fetch.
const providers=new Map([['elysium-rpc.publicnode.com','PUBLICNODE'],['rpc.elysium.kinetiq.xyz','KINETIQ'],['elysium.drpc.org','DRPC'],['api.hyperliquid.xyz','HYPER_INFO'],['rpc.hyperliquid.xyz','HYPER_EVM'],
 ['testnet-rpc.elysium.kinetiq.xyz','KINETIQ_TEST'],['api.hyperliquid-testnet.xyz','HYPER_INFO_TEST'],['rpc.hyperliquid-testnet.xyz','HYPER_EVM_TEST']])
const methods=new Set(['eth_chainId','eth_getCode','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount','eth_blockNumber','eth_getBlockByNumber','eth_getBlockByHash','eth_getBalance','eth_getStorageAt','eth_call','eth_getLogs','eth_estimateGas','eth_gasPrice','eth_feeHistory','eth_maxPriorityFeePerGas'])
const info=new Set(['candleSnapshot','l2Book','metaAndAssetCtxs','allMids','clearinghouseState','spotClearinghouseState','openOrders','userFillsByTime'])
// Read classification is strict for these origins. Never send a mixed RPC batch.
// Externally signed transactions use the original transport once, unmodified.
async function classify(url,init){
 const req=url instanceof Request?url:null
 const u=new URL(req?req.url:url)
 const source=providers.get(u.hostname)
 if(!source)return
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
  return {source,labels:[body.type],weight:1,query}
 }
 const list=[].concat(body)
 if(list.length===1&&list[0]?.method==='eth_sendRawTransaction')return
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
export function guarded(binding,role,send=(...args)=>globalThis.fetch(...args),emit=r=>console.log(JSON.stringify(r))){
 if(!['proof','public','executor','reporter','coordinator','review','verifier','witness','reconciler'].includes(role))throw Error('READ_ROLE')
 return async function read(url,init){
  const tag=await classify(url,init)
  if(!tag)return send(url,init)
  const {source,labels,weight,query,ids}=tag,id=crypto.randomUUID(),start=Date.now()
  const caller=init?.signal??(url instanceof Request?url.signal:null)
  const rank=['proof','review'].includes(role)||labels.some(m=>['eth_getTransactionReceipt','eth_estimateGas','eth_getTransactionCount'].includes(m))?0:role==='public'?2:1
  const gate=async p=>{
   const r=await binding().fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify({source,id,...p}),signal:AbortSignal.timeout(1400)})
   if(!r.ok)throw Error('CAPACITY_DOWN')
   return r.json()
  }
  let reason='CAPACITY_DOWN',http=0,code=0,failed=false,limited=false,wait=0,acquired=false,partial=false,inconclusive=false
  try{
   caller?.throwIfAborted()
   const t=await gate({op:'start',rank,weight,candle:labels[0]==='candleSnapshot'})
   if(t.admit!==true){
    reason=['OPEN','PROBING','BUSY','QUEUE_FULL','CANDLE_PAUSE','WEIGHT','CONFIG'].includes(t.why)?t.why:'BUSY'
    wait=Number.isSafeInteger(t.wait)?t.wait:1000
    throw Object.assign(Error(reason==='OPEN'?'RPC_THROTTLED':reason==='CANDLE_PAUSE'?'CANDLES_UNAVAILABLE':'BUSY'),{retryMs:wait,wait2312:wait})
   }
   acquired=true
   caller?.throwIfAborted()
   reason='TRANSPORT'
   const stop=AbortSignal.timeout(10000)
   const r=await send(url,{...init,redirect:'error',signal:caller?AbortSignal.any([stop,caller]):stop})
   http=r.status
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
   if(acquired){
    inconclusive=!!caller?.aborted
    failed=!inconclusive
    reason=inconclusive?'ABORTED':e.name==='TimeoutError'?'TIMEOUT':'TRANSPORT'
   }
   throw e
  }finally{
   if(acquired)await gate({op:'release',wait,limited,failed,partial,inconclusive}).catch(()=>{reason='LEASE_EXPIRY'})
   try{emit({event:'p2312a.budget',request:id,role,source,methods:labels,weight,ms:Date.now()-start,reason,http,code,wait,rank,attempt:1})}catch{}
  }
 }
}
