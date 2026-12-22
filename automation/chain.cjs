'use strict'
const {Interface,keccak256,ZeroHash,ZeroAddress,AbiCoder}=require('./readonly-ethers.mjs')
const P=require('../vault/positions.cjs')
const telemetry=require('./telemetry.cjs')
const {schedule}=require('./machine.cjs')
const reads=require('../multi/reads.js')
const {pins,check}=require('./config.cjs')
const a=new Interface(require('../vault/BalancaAMM.abi.json')),h=new Interface(require('../vault/HedgeMandate.abi.json'))
const {profile,profiles}=require('./networks.cjs')
const {network,hyper}=profiles.testnet
const roles=['witness','reconciler','reporter','verifier','operator']
const hash=x=>typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x)&&x!==ZeroHash
const quantity=x=>{check(typeof x==='string'&&/^0x(0|[1-9a-f][0-9a-f]{0,63})$/i.test(x),'BAD_QUANTITY');return BigInt(x)}
async function send(url,body,signal,timeout=10000,env='testnet'){
 check(Object.hasOwn(profiles,env),'INVALID_ENVIRONMENT')
 const {network,hyper,deployment}=profiles[env]
 check([network.rpcURL,network.infoURL,hyper.rpcURL].includes(url),'ENDPOINT_DENIED')
 if(url===network.infoURL)check(deployment&&['clearinghouseState','openOrders'].includes(body.type)&&body.user===deployment.account,'INFO_DENIED')
 else check([].concat(body).every(q=>/^(?:eth_chainId|eth_getBlockByNumber|eth_getTransactionByHash|eth_getTransactionReceipt|eth_getBalance|eth_getCode|eth_call|eth_estimateGas|eth_getTransactionCount|eth_gasPrice)$/.test(q?.method)),'RPC_DENIED')
 const ctrl=new AbortController(),abort=()=>ctrl.abort(),timer=setTimeout(abort,timeout)
 signal.addEventListener('abort',abort,{once:true})
 try{
  check(!signal.aborted,'TIMEOUT')
  const res=await fetch(url,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},signal:ctrl.signal,body:JSON.stringify(body)})
  check(!res.redirected&&(res.status<300||res.status>=400),'REDIRECT_DENIED')
  if(!res.ok)throw Object.assign(Error(res.status===429?'RPC rate limit':res.status>=500?'RPC unavailable':'HTTP'),{status:res.status,retryAfter:res.headers.get('Retry-After')})
  const reader=res.body.getReader(),decode=new TextDecoder()
  let raw='',size=0
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   size+=value.length
   if(size>524288){await reader.cancel();check(false,'RESPONSE_TOO_LARGE')}
   raw+=decode.decode(value,{stream:true})
  }
  return JSON.parse(raw+decode.decode())
 }catch(e){
  if(ctrl.signal.aborted)throw Error('Request timed out')
  if(e instanceof TypeError)throw Error('Network or CORS error')
  throw e
 }finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
}
// A bulk response can finish well before the next public RPC quota interval.
// Pace every Elysium envelope, including header/bytecode lookups and retries.
// Each invocation owns its timer and queue. No outstanding promise is shared between Workers.
const rpcGap=1050
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function paced(transport,outer,clock=Date.now,wait=sleep,stats=null,origin=network.rpcURL){
 let next=0,streak=0,tail=Promise.resolve()
 return (url,body,signal,timeout)=>{
  if(url!==origin)return transport(url,body,signal,timeout)
  const run=tail.then(async()=>{
   check(!outer.aborted&&!signal.aborted,'TIMEOUT')
   // Honor upstream pacing even when a failed batch yielded only a subset of results.
   const delay=Math.max(next,stats?.retryAt||0)-clock()
   if(delay>6000)throw Object.assign(Error('Cooldown'),{status:429,retryAfter:String(Math.ceil(delay/1000))})
   if(delay>0)await wait(delay)
   check(!outer.aborted&&!signal.aborted,'TIMEOUT')
   // Separate expensive public mainnet headers even if they finish quickly.
   const header=origin===profiles.mainnet.network.rpcURL&&[].concat(body).some(q=>q?.method==='eth_getBlockByNumber')
   next=clock()+(header?2300:rpcGap)
   const prior=pressure(stats)
   try{return await transport(url,body,signal,timeout)}finally{
    const hits=pressure(stats)
    streak=hits>prior?streak+1:0
    if(streak)next=Math.max(next,clock()+quiet(streak))
   }
  })
  tail=run.then(()=>{},()=>{})
  return run
 }
}
function pressure(s){return s?s.http429+s.rpc32017+s.busy:0}
// A batch with three refused members is a single backoff event. A successful
// envelope resets that streak. Retry-After always takes precedence.
function quiet(n){return n?Math.min(4000,1250*2**(n-1)):rpcGap}
// Split before the shared pool, never inside a response. Only a failed member
// can be retried. Retain deduplication across the entire per-invocation queue.
function bounded(read,signal){
 const queue=[],pending=new Map()
 let busy=false
 async function drain(){
  if(busy)return
  busy=true
  try{
   while(queue.length){
    const batch=queue.splice(0,3)
    await Promise.all(batch.map(async job=>{
     try{
      check(!signal.aborted,'TIMEOUT')
      job.resolve(await read(job.method,job.params))
     }catch(error){job.reject(error)}
     finally{pending.delete(job.key)}
    }))
   }
  }finally{busy=false}
 }
 return (method,params=[])=>{
  const key=JSON.stringify([method,params])
  if(!pending.has(key)){
   const result=new Promise((resolve,reject)=>queue.push({key,method,params:structuredClone(params),resolve,reject}))
   pending.set(key,result)
   if(!busy)queueMicrotask(drain)
  }
  return pending.get(key).then(value=>structuredClone(value))
 }
}
function clients(signal,stats=telemetry.create(),env='testnet'){
 check(Object.hasOwn(profiles,env),'INVALID_ENVIRONMENT')
 const {network,hyper,deployment}=profiles[env]
 const transport=telemetry.measured((url,body,s,timeout)=>send(url,body,s,timeout,env),stats,network)
 // Only one envelope in flight per RPC. HyperEVM is a separate origin and
 // never shares evidence or quotas with Elysium.
 const pool=reads.create(paced(transport,signal,Date.now,sleep,stats.elysium,network.rpcURL),{capacity:1,spacing:550,timeout:8500})
 const post=async(url,body,s)=>{
  for(let i=0;;i++){
   try{return await transport(url,body,s,6500)}
   catch(e){
    if(i||s.aborted||![429,408,502,503,504].includes(e.status))throw e
    const after=e.retryAfter
    const delay=after?(/^\d+$/.test(after)?1000*Number(after):Date.parse(after)-Date.now()):800
    if(!Number.isFinite(delay)||delay>3000)throw e
    await new Promise(r=>setTimeout(r,Math.max(800,delay)))
   }
  }
 }
 // Public 99901 rejected batches containing latest and finalized together.
 // Keep the existing pacing, timeout, retry and per-provider serialization.
 const direct=bounded(pool(network,signal,env==='mainnet'?'interactive':'position'),signal)
 return {stats,handoff:async(remote)=>{await sleep(Math.max(rpcGap,Math.max(stats.elysium.retryAt,remote?.elysium?.retryAt||0)-Date.now()));check(!signal.aborted,'TIMEOUT')},direct,call:deployment?require('./group.cjs').grouped(direct,a,h,deployment):direct,l1:pool(hyper,signal,'position'),post,signal}
}
async function canonical(call,b){
 const x=await call('eth_getBlockByNumber',[b.number,false])
 check(hash(b.hash)&&x?.hash===b.hash&&x.number===b.number&&x.timestamp===b.timestamp,'REORG')
}
async function head(call,expected=pins){
 const [id,b]=await Promise.all([call('eth_chainId'),call('eth_getBlockByNumber',['latest',false])])
 check(quantity(id)===BigInt(expected.chain)&&profile(expected).network.chain===expected.chain,'WRONG_CHAIN')
 check(hash(b?.hash)&&quantity(b.number)>0n&&P.fresh(Number(quantity(b.timestamp))*1000),'STALE_BLOCK')
 return {hash:b.hash,number:b.number,timestamp:b.timestamp}
}
async function read(call,to,iface,name,tag){
 const raw=await call('eth_call',[{to,data:iface.encodeFunctionData(name)},tag])
 const result=iface.decodeFunctionResult(name,raw)
 check(iface.encodeFunctionResult(name,result)===raw.toLowerCase(),'BAD_ABI')
 return name==='first'?result.toObject():result[0]
}
function identity(g,p=pins){
 profile(p)
 for(const key of [...roles,'treasury','recoveryAdmin','guardian','account','base','usd'])
  check(g[key]===p[key],'WRONG_ROLE_OR_ASSET')
 check(p.amm!==p.mandate&&g.hedgeMandate===p.mandate&&g.vault===p.amm,'WRONG_BINDING')
 check(g.marketId===p.market&&g.marketId===keccak256(AbiCoder.defaultAbiCoder().encode(
  ['string','uint256','address','address','address'],['Balanca.Position.v1',p.chain,p.amm,p.base,p.usd])),'WRONG_MARKET')
 check(g.MAX_AGE===300n&&g.minMargin===p.minMargin&&g.riskConfigured===true,'RISK_CONFIGURATION')
 check(new Set([g.treasury,g.witness,g.reconciler,g.account,g.operator,ZeroAddress]).size===(p.operator===ZeroAddress?5:6),'ROLE_COLLISION')
 check(typeof g.paused==='boolean','BAD_ABI')
 check(typeof g.epoch==='bigint'&&g.epoch===g.roleEpoch,'EPOCH_CHANGED')
 check(g.unit===10n**18n,'BAD_TOKEN_UNITS')
}
// The historical ceremony and controlled signers explicitly require pause.
function verify(g,p=pins){identity(g,p);check(g.paused===true,'MARKET_NOT_PAUSED')}
async function monitorSnapshot(call,p=pins){
 const g=await monitorAt(call,await head(call,p),p)
 check(P.fresh(Number(quantity(g.block.timestamp))*1000),'STALE_BLOCK')
 return g
}
async function snapshot(call,p=pins){
 const b=await head(call,p),g=await readAt(call,b,p)
 check(P.fresh(Number(quantity(b.timestamp))*1000),'STALE_BLOCK')
 return g
}
async function monitorAt(call,b,p=pins){
 const g={block:b,gas:{}}
 const fields=[[p.amm,a,'treasury guardian recoveryAdmin reporter verifier base usd unit roleEpoch hedgeMandate paused revision'],
 [p.mandate,h,'vault account marketId MAX_AGE minMargin riskConfigured witness reconciler operator epoch sequence active pending first position margin positionAt marginAt lastObservation marginFresh positionFresh marginDeficit riskBreach']]
 const jobs=fields.flatMap(([to,i,names])=>names.split(' ').map(async k=>{g[k]=await read(call,to,i,k,b.number)}))
 for(const k of ['amm','mandate','base','usd'])jobs.push((async()=>{
  const code=await call('eth_getCode',[p[k],b.number])
  check(code!=='0x'&&keccak256(code)===p.code[k],'BYTECODE_MISMATCH')
 })())
 for(const k of ['base','usd'])jobs.push((async()=>{
  const value=await call('eth_call',[{to:p[k],data:'0x313ce567'},b.number])
  check(/^0x[0-9a-f]{64}$/i.test(value)&&BigInt(value)===(k==='base'?18n:6n),'BAD_TOKEN_UNITS')
 })())
 for(const k of roles)jobs.push((async()=>{g.gas[k]=quantity(await call('eth_getBalance',[p[k],b.number]))})())
 await Promise.all(jobs)
 identity(g,p);await canonical(call,b)
 return g
}
async function readAt(call,b,p=pins){
 const g=await monitorAt(call,b,p)
 verify(g,p)
 return g
}
function plan(g,now=Date.now()){
 const at=BigInt(Math.floor(now/1000)),first=g.first
 const validUntil=g.positionAt===0n?null:Number(g.positionAt+300n)
 const current=!!validUntil&&g.marginFresh&&g.positionFresh&&at<=g.positionAt+300n
 check(g.active===ZeroHash&&g.pending===0n,'ORDER_UNSETTLED')
 const open=first.evidence!==ZeroHash&&first.observedAt+300n>=at
 if(open)check(first.user===g.account&&first.market===g.marketId&&first.next===g.sequence+1n&&
   first.observedAt===g.lastObservation&&first.observedAt<=at,'BAD_FIRST')
 // Method selection and renewal must agree at the two-step safety boundary.
 const timing=schedule(g,Number(at))
 const action=open?'reconciler':current&&!timing.due?'observe':'witness'
 // A paused market never requests renewed operational credit. Stay inside the 300 s window even when a manual first arrives between checks.
 return {action,current,validUntil,firstUntil:open?Number(first.observedAt+300n):null,
  renewal:false,nextSeconds:timing.nextSeconds}
}
function fingerprint(g){
 return P.digest([g.marketId,g.roleEpoch,g.epoch,g.revision,g.account,g.sequence,g.active,g.pending,g.first,g.lastObservation,
  g.witness,g.reconciler,g.operator,g.minMargin,g.paused,g.positionAt,g.marginAt,g.position,g.margin])
}
module.exports={monitorAt,monitorSnapshot,bounded,paced,rpcGap,a,h,hash,quantity,head,read,send,clients,snapshot,readAt,verify,canonical,network,hyper,roles,plan,fingerprint}
