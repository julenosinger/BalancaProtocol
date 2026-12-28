'use strict'
// Temporary test-tree instrumentation for public proof input reads only.
// Keep I/O local to a single collection. Never retain request bodies or proof data.
const roles=new Set(['observer','witness','reconciler','reporter','verifier'])
const info=new Set(['metaAndAssetCtxs','openOrders','l2Book','clearinghouseState','candleSnapshot'])
const methods=new Set(['eth_chainId','eth_call','eth_getCode','eth_getBlockByNumber'])
function collection(role,fetchInfo,emit=x=>console.log(JSON.stringify(x)),clock=Date.now){
 const stage=roles.has(role)?role:'unknown'
 const limits={info:{active:0,waiting:[],until:0},l1:{active:0,waiting:[],until:0}}
 const safe=n=>Number.isSafeInteger(n)?n:null
 async function read(source,names,signal,run){
  const state=limits[source],start=clock()
  const queued=state.waiting.length
  if(queued>=8)throw Error('BUSY')
  if(state.active>=2)await new Promise(resolve=>state.waiting.push(resolve))
  else state.active++
  const active=state.active
  let http=null,code=null,result='transport',hint=null
  try{
   if(signal?.aborted){result='cancelled';throw Error('TIMEOUT')}
   if(state.until>clock()){
    result='cooldown'
    const wait=state.until-clock()
    throw Object.assign(Error('RPC_THROTTLED'),{status:429,retryMs:wait,retryAfter:String(Math.ceil(wait/1000))})
   }
   const response=await run()
   if(source==='info'){
    http=safe(response.status)
    hint=response.headers?.get('Retry-After')
   }else{
    // chain.send has already parsed a successful HTTP envelope.
    const err=[].concat(response).find(r=>r?.error)?.error
    code=safe(err?.code)
    result=err?'rpc':'ok'
   }
   if(source==='info')result=response.ok?'ok':'http'
   return response
  }catch(e){
   if(result==='transport'){
    http=safe(e?.status);code=safe(e?.code);hint=e?.retryAfter
    if(http)result='http'
   }
   throw e
  }finally{
   const at=clock()
   if(http===429||[-32017,-32005,429].includes(code)||http===503&&hint){
    const ms=hint?(/^\d+$/.test(hint)?Number(hint)*1000:Date.parse(hint)-at):0
    state.until=Math.max(state.until,at+Math.max(1500,Number.isSafeInteger(ms)?ms:0))
   }
   if(state.waiting.length)state.waiting.shift()()
   else state.active--
   try{emit({event:'read2312a',source,stage,methods:names,active,queued,http,code,result,
     ms:Math.max(0,at-start),wait:Math.max(0,state.until-at)})}catch{}
  }
 }
 return {
  request(url,opts){
   const name=JSON.parse(opts.body).type
   if(opts.method!=='POST'||!info.has(name))throw Error('READ_ONLY')
   return read('info',[name],opts.signal,()=>fetchInfo(url,opts))
  },
  rpc:transport=>(url,body,signal,timeout)=>{
   const names=[].concat(body).map(q=>q?.method)
   if(!names.length||!names.every(m=>methods.has(m)))throw Error('READ_ONLY')
   return read('l1',names,signal,()=>transport(url,body,signal,timeout))
  }
 }
}
// Adapt a disposable checkout only. None of these hooks are installed by the public build.
function prepare(chain,state){
 const one=(s,a,b)=>{
  if(s.split(a).length!==2)throw Error('SOURCE_DRIFT')
  return s.replace(a,()=>b)
 }
 chain=one(chain,"function clients(signal,stats=telemetry.create(),env='testnet'){",
  "function clients(signal,stats=telemetry.create(),env='testnet',wrap=read=>read){")
 const send='(url,body,s,timeout)=>send(url,body,s,timeout,env)'
 chain=one(chain,'telemetry.measured('+send+',stats,network)','telemetry.measured(wrap('+send+'),stats,network)')
 state=one(state,' const external=atomic?', " const inputs=atomic?require('../live2312a/observations.cjs').collection(role,fetch):{request:fetch}\n const external=atomic?")
 state=one(state,'C.clients(signal,undefined,p.network).l1','C.clients(signal,undefined,p.network,inputs.rpc).l1')
 state=one(state,'L.observe(p.network,fetch,external,p,{atomic}),L.candles(p.network,fetch,undefined,',
  'L.observe(p.network,inputs.request,external,p,{atomic}),L.candles(p.network,inputs.request,undefined,')
 return {chain,state}
}
module.exports={collection,prepare}
