// Scoped to private Workers. A denied read has no fallback to an unmetered fetch.
const providers=new Map([['elysium-rpc.publicnode.com','PUBLICNODE'],['rpc.elysium.kinetiq.xyz','KINETIQ'],['elysium.drpc.org','DRPC'],['api.hyperliquid.xyz','HYPER_INFO'],['rpc.hyperliquid.xyz','HYPER_EVM']])
const methods=new Set(['eth_chainId','eth_getCode','eth_getTransactionReceipt','eth_getTransactionByHash','eth_getTransactionCount','eth_blockNumber','eth_getBlockByNumber','eth_getBlockByHash','eth_getBalance','eth_getStorageAt','eth_call','eth_getLogs','eth_estimateGas','eth_gasPrice','eth_feeHistory','eth_maxPriorityFeePerGas'])
const info=new Set(['candleSnapshot','l2Book','metaAndAssetCtxs','allMids','clearinghouseState','spotClearinghouseState'])
function classify(url,init){
 if(url instanceof URL)url=url.href
 if(typeof url!=='string'||init?.method!=='POST'||typeof init.body!=='string')return
 const u=new URL(url),source=providers.get(u.hostname)
 if(!source||u.protocol!=='https:'||u.search||u.port||u.username||u.password)return
 let body
 try{body=JSON.parse(init.body)}catch{return}
 if(source==='HYPER_INFO'){
  if(u.pathname==='/info'&&info.has(body?.type))return {source,labels:[body.type]}
  return
 }
 const list=[].concat(body)
 if(u.pathname!=='/'||!list.length||list.some(x=>!methods.has(x?.method)))return
 return {source,labels:[...new Set(list.map(x=>x.method))]}
}
export function guarded(binding,role,send=(...args)=>globalThis.fetch(...args),emit=r=>console.log(JSON.stringify(r))){
 return async function read(url,init){
  if(url instanceof Request&&init===undefined&&url.method==='POST'&&providers.has(new URL(url.url).hostname)){
   const text=await url.clone().text()
   if(classify(url.url,{method:'POST',body:text})){
    init={method:'POST',body:text,headers:url.headers,signal:url.signal,redirect:url.redirect}
    url=url.url
   }
  }
  const tag=classify(url,init)
  // A wallet, transmission, signature or unrelated request is never replayed or buffered.
  if(!tag)return send(url,init)
  const {source,labels}=tag,id=crypto.randomUUID(),start=Date.now()
  const rank=role==='proof'||labels.some(m=>['eth_getTransactionReceipt','eth_estimateGas','eth_getTransactionCount'].includes(m))?0:role==='public'?2:1
  const gate=async p=>{
   const r=await binding().fetch('https://capacity.invalid/read',{method:'POST',body:JSON.stringify({source,id,...p}),signal:AbortSignal.timeout(1400)})
   if(!r.ok)throw Error('CAPACITY_DOWN')
   return r.json()
  }
  let reason='CAPACITY_DOWN',http=0,code=0,failed=false,limited=false,wait=0,acquired=false
  try{
   const t=await gate({op:'start',rank})
   if(t.admit!==true){
    reason=['OPEN','PROBING','BUSY','QUEUE_FULL'].includes(t.why)?t.why:'BUSY'
    wait=Number.isSafeInteger(t.wait)?t.wait:1000
    throw Object.assign(Error(reason==='OPEN'?'RPC_THROTTLED':'BUSY'),{retryMs:wait,wait2312:wait})
   }
   acquired=true
   init.signal?.throwIfAborted()
   reason='TRANSPORT'
   const stop=AbortSignal.timeout(10000)
   const r=await send(url,{...init,redirect:'error',signal:init.signal?AbortSignal.any([stop,init.signal]):stop})
   http=r.status
   const hint=r.headers.get('Retry-After')
   if(hint){const n=/^\d+$/.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now();if(Number.isSafeInteger(n)&&n>0)wait=n}
   limited=http===429
   failed=http>=500||http===408
   // Observe the same response, including inner JSON-RPC throttling with HTTP 200.
   if(r.ok&&source!=='HYPER_INFO'){
    const rows=await r.clone().json().catch(()=>null)
    if(!rows){failed=true;reason='MALFORMED'}
    else for(const item of [].concat(rows)){
     const e=item?.error
     if(e&&Number.isInteger(e.code))code=e.code
     if(e&&([429,-32005,-32017].includes(code)||/rate limit|throttl|too many requests/i.test(String(e.message)))){limited=true;break}
    }
   }else if(r.ok){
    const v=await r.clone().json().catch(()=>null)
    if(!v){failed=true;reason='MALFORMED'}
    else if(labels[0]==='candleSnapshot'&&(!Array.isArray(v)||v.length<6)){
     failed=true;reason='INCOMPLETE_CANDLES'
    }
   }else await r.clone().arrayBuffer()
   if(reason==='INCOMPLETE_CANDLES')return r
   if(reason!=='MALFORMED')reason=limited?'LIMIT':code?'RPC_ERROR':!r.ok?'HTTP_FAILURE':t.probe?'RECOVERED':'OK'
   return r
  }catch(e){
   if(acquired){failed=true;reason=e.name==='TimeoutError'?'TIMEOUT':e.name==='AbortError'?'ABORTED':'TRANSPORT'}
   throw e
  }finally{
   if(acquired)await gate({op:'release',wait,limited,failed}).catch(()=>{reason='LEASE_EXPIRY'})
   try{emit({event:'p2312a.budget',request:id,role,source,methods:labels,ms:Date.now()-start,reason,http,code,wait,rank,attempt:1})}catch{}
  }
 }
}
