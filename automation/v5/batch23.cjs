'use strict'
// Only the deployment reader can enter this scheduler. Account prompts, signing
// and submissions have no retry path. Do not forward provider messages or bodies.
const safe=/^eth_(?:chainId|getBlockByNumber|getTransactionReceipt|getTransactionByHash|getTransactionCount|getCode|getStorageAt|getBalance|gasPrice|call|estimateGas)$/
const wait=ms=>new Promise(r=>setTimeout(r,ms))
function validate(q){
 if(!Array.isArray(q)||!q.length||q.length>64||q.some(([m])=>!safe.test(m)))throw Error('BATCH_DENIED')
}
function fault(source,query,stage,e,ms,attempt){
 const [method,args]=query
 const nested=e?.data?.originalError??e?.data?.cause??e?.cause
 const numeric=x=>Number.isSafeInteger(x)?x:/^-?\d{1,7}$/.test(x)?Number(x):undefined
 const code=numeric(nested?.code)??numeric(e?.code),http=numeric(e?.status)
 const detail=String(nested?.message||e?.message||'')
 const tag=method==='eth_getBlockByNumber'?args[0]:null
 const selector=method==='eth_call'?(args[0]?.to?args[0].data?.slice(0,10):'CREATE'):null
 const kind=[429,-32017,-32005].includes(code)||http===429||/too many requests|rate limit/i.test(detail)?'RPC_THROTTLED':
  [4001,4100,4900,4901,-32002].includes(code)?'WALLET_UNAVAILABLE':
  [4200,-32601,-32602,-32004].includes(code)||/not supported|unsupported (block|method|tag)/i.test(detail)?'UNSUPPORTED_READ':
  code===3||/execution reverted/i.test(detail)?'SIMULATION_REVERTED':
  [408,502,503,504].includes(http)||[408,502,503,504,-32016].includes(code)||['AbortError','TimeoutError'].includes(e?.name)||/timeout|timed out/i.test(detail)?'RPC_TIMEOUT':
  !code&&(!http||http===200)?'RPC_UNAVAILABLE':'RPC_REJECTED'
 const rpc={source,stage,method,tag,selector,code,http,ms,attempt}
 return Object.assign(Error(kind),{rpc,retryAfter:Number(e?.retryAfter)||0,
  transient:['RPC_THROTTLED','RPC_TIMEOUT','RPC_UNAVAILABLE'].includes(kind)})
}
function retry(e,n){
 if(!e.transient||n>=3||e.retryAfter>6000)throw e
 return Math.max(e.retryAfter,(e.message==='RPC_THROTTLED'?1100:420)*2**(n-1))
}
// Serialize even discovery vs. explicit review. Preserve successful rows on
// mixed responses. Never infer an ID from response ordering.
function budget(fetchRows,sleep=wait,{size=8,spacing=300,progress=()=>{}}={}){
 let until=0,tail=Promise.resolve(),single=false
 async function read(q,stage){
  const result=[],pending=q.map(([method,params],id)=>({method,params,jsonrpc:'2.0',id}))
  const attempts=new Map()
  while(pending.length){
   const part=pending.splice(0,single?1:size)
   if(until>Date.now())await sleep(until-Date.now())
   const started=Date.now()
   let answer,transport
   try{answer=await fetchRows(part,single)}
   catch(e){transport=e}
   const ms=Date.now()-started
   until=Date.now()+spacing
   // Only downgrade an explicit batch-format refusal. Arbitrary JSON,
   // missing IDs and duplicate IDs never count as verification.
   if(!single&&answer?.error?.code===-32600&&answer.id==null){
    single=true;pending.unshift(...part);continue
   }
   if(single&&answer&&!Array.isArray(answer))answer=[answer]
   const global=transport||(!Array.isArray(answer)&&answer?.id==null&&answer?.error)||
    (answer?.length===1&&answer[0]?.id==null&&answer[0].error)
   if(!global&&(!Array.isArray(answer)||answer.length!==part.length||
      new Set(answer.map(x=>x?.id)).size!==part.length))throw Error('RPC_INCOMPLETE')
   const failed=[]
   for(const row of part){
    const r=global?null:answer.find(x=>x?.id===row.id)
    if(!global&&(!r||!!r.error===Object.hasOwn(r,'result')))throw Error('RPC_INCOMPLETE')
    if(!global&&!r.error){result[row.id]=r.result;continue}
    const n=(attempts.get(row.id)||0)+1
    attempts.set(row.id,n)
    const f=fault('Public RPC',[row.method,row.params],stage,global||{...r.error,status:200},ms,n)
    if(f.message==='RPC_THROTTLED')until=Date.now()+Math.max(1100,f.retryAfter)
    const delay=retry(f,n)
    until=Math.max(until,Date.now()+delay);progress(f.rpc)
    failed.push(row)
   }
   pending.unshift(...failed)
  }
  return result
 }
 return async(q,stage='Read')=>{
  validate(q)
  const task=tail.then(()=>read(q,stage))
  tail=task.catch(()=>{})
  return task
 }
}
function timed(task,ms=12000){
 let handle
 const timeout=new Promise((_,reject)=>{
  handle=setTimeout(()=>reject(Object.assign(Error('RPC_TIMEOUT'),{name:'TimeoutError'})),ms)
 })
 return Promise.race([task,timeout]).finally(()=>clearTimeout(handle))
}
// Providers accept individual EIP-1193 requests. Limit active requests, drain
// before changing stages and share cooldown within a wallet view.
function walletReads(request,{sleep=wait,timeout=12000,historyTimeout=25000,progress=()=>{}}={}){
 let until=0,tail=Promise.resolve()
 async function read(q,stage){
  const result=[]
  let cursor=0,failure
  async function lane(){
   while(!failure&&cursor<q.length){
    const i=cursor++,[method,params]=q[i]
    // A cold extension may need to download a large creation input by hash.
    // Only these historical reads have a separate deadline. No live state
    // or user prompt can borrow this budget.
    const historical=stage==='Receipts'&&['eth_getTransactionReceipt','eth_getTransactionByHash'].includes(method)
    for(let n=1;!failure;n++){
     if(until>Date.now())await sleep(until-Date.now())
     if(failure)return
     const t=Date.now()
     try{result[i]=await timed(request(method,params),historical?historyTimeout:timeout);break}
     catch(e){
      const f=fault('Wallet RPC',q[i],stage,e,Date.now()-t,n)
      // An extension may still own an unanswered request. Never pile up
      // more wallet requests when its timer has elapsed.
      if(e?.name==='TimeoutError'){failure=f;return}
      // A returned internal error has settled. Retry the immutable lookup
      // once, but never suppress a more specific nested provider rejection.
      if(historical&&f.rpc.code===-32603&&f.message==='RPC_REJECTED'&&n===1)f.transient=true
      try{until=Math.max(until,Date.now()+retry(f,n));progress(f.rpc)}
      catch(err){failure=err;return}
     }
    }
   }
  }
  await Promise.all(Array.from({length:Math.min(3,q.length)},lane))
  if(failure)throw failure
  return result
 }
 return async(q,stage='Read')=>{
  validate(q)
  const task=tail.then(()=>read(q,stage))
  tail=task.catch(()=>{})
  return task
 }
}
module.exports={budget,walletReads,timed,fault}
