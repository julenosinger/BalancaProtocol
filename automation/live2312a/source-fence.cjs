'use strict'
// Only read operations. One instance per isolate, with no shared I/O promises.
// The calling collector retains its original identity and response checks.
function inputFence2312a(send,wait,clock=Date.now,emit=x=>console.warn(JSON.stringify(x))){
 const states=new Map()
 const allowed={
  info:['metaAndAssetCtxs','clearinghouseState','openOrders','l2Book','candleSnapshot'],
  l1:['eth_call','eth_chainId','eth_getBlockByNumber','eth_getCode']
 }
 function pressure(state,now,hint){
  const ms=hint?(/^\d+$/.test(hint)?Number(hint)*1000:Date.parse(hint)-now):0
  const until=now+Math.max(Number.isSafeInteger(ms)?ms:0,Math.min(8000,800*2**Math.min(4,state.errors++)))
  state.until=Math.max(until,state.until)
 }
 async function body(response,limit){
  if(!response.body)throw Error('SOURCE_EMPTY')
  const reader=response.body.getReader(),chunks=[]
  let size=0
  for(;;){
   const p=await reader.read()
   if(p.done)break
   size+=p.value.byteLength
   if(size>limit){await reader.cancel();throw Error('RESPONSE_TOO_LARGE')}
   chunks.push(p.value)
  }
  const bytes=new Uint8Array(size)
  let index=0
  for(const p of chunks){bytes.set(p,index);index+=p.byteLength}
  return bytes
 }
 return async function limited(source,url,opts){
  if(!Object.hasOwn(allowed,source)||opts.method!=='POST'||opts.redirect!=='manual'||!opts.signal)throw Error('SOURCE_IDENTITY')
  const names=[].concat(JSON.parse(opts.body)).map(q=>source==='info'?q.type:q.method)
  if(!names.length||names.some(k=>!allowed[source].includes(k)))throw Error('READ_ONLY')
  const st=states.get(source)||{running:0,waiting:0,next:0,until:0,errors:0}
  states.set(source,st)
  const start=clock(),signal=opts.signal
  const ancillary=source==='info'&&names.every(k=>k==='candleSnapshot'||k==='l2Book')
  let http=null,code=null,state='TRANSPORT',sent=false,queued=false,inflight=st.running
  try{
   if(st.waiting>=8){state='QUEUE_LIMIT';throw Error('BUSY')}
   st.waiting++;queued=true
   for(;;){
    const now=clock()
    if(signal.aborted)throw Error('TIMEOUT')
    if(st.until>now){
     state='LOCAL_COOLDOWN'
     throw Object.assign(Error('RPC_THROTTLED'),{status:429,retryMs:st.until-now,retryAfter:String(Math.ceil((st.until-now)/1000))})
    }
    const gap=st.next-now
    if(gap<=0&&st.running<(ancillary?1:2))break
    if(now-start>=1100){state='QUEUE_TIMEOUT';throw Error('TIMEOUT')}
    await wait(Math.min(1100-now+start,Math.max(35,gap)),signal)
   }
   st.waiting--;queued=false
   st.next=clock()+(source==='info'?105:65)
   sent=true;inflight=++st.running
   const response=await send(url,opts)
   http=response.status
   const hint=response.headers.get('Retry-After')
   if(!response.ok||response.redirected){
    state=response.redirected?'REDIRECT':'HTTP'
    if(http===429||[408,502,503,504].includes(http))pressure(st,clock(),hint)
    return response
   }
   const bytes=await body(response,source==='info'?2097152:524288)
   if(source==='l1'){
    const parsed=JSON.parse(new TextDecoder().decode(bytes))
    const bad=[].concat(parsed).filter(r=>r?.error)
    const rate=bad.find(r=>[-32005,-32017,429].includes(r.error.code))
    const failed=rate||bad[0]
    if(failed){
     code=Number.isSafeInteger(failed.error.code)?failed.error.code:null
     state=rate?'RPC_LIMIT':'RPC_ERROR'
     if(rate)pressure(st,clock(),hint)
    }else state='OK'
   }else state='OK'
   if(state==='OK'&&st.until<=clock())st.errors=0
   return new Response(bytes,{status:http,headers:{'content-type':'application/json'}})
  }catch(e){
   if(signal.aborted||e?.message==='TIMEOUT'&&state==='TRANSPORT')state='TIMEOUT'
   if(e?.message==='RESPONSE_TOO_LARGE')state='SIZE'
   if(state==='TRANSPORT'&&http!==null)state='INVALID_RESPONSE'
   throw e
  }finally{
   if(queued)st.waiting--
   if(sent)st.running--
   if(state!=='OK')try{
    emit({event:'read2312a',origin:source,methods:names,state,http,code,sent,inflight,queued:st.waiting,
     elapsedMs:clock()-start,waitMs:Math.max(0,st.until-clock())})
   }catch{}
  }
 }
}
module.exports={inputFence2312a}
