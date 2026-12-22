'use strict'
// Read-only backend. The key is the existing network selector's key, never an RPC URL.
const registry=require('../multi/registry.js')
const {profiles}=require('./networks.cjs')
const {check,reason}=require('./config.cjs')
const C=require('./chain.cjs')
const {keccak256}=require('./readonly-ethers.mjs')
const {fresh}=require('../vault/positions.cjs')
const {stringify}=require('./cycle.cjs')
function context(key){
 const c=registry.get(key),scope=profiles[c.env]
 const deployment=c.family==='Elysium'?scope.deployment:null
 return Object.freeze({c,scope,deployment,namespace:scope.namespace+'/'+c.chain+'/'+(deployment?.market||'network'),
  writes:0,signing:false})
}
async function head(call,c,tag='latest'){
 const [id,b]=await Promise.all([call('eth_chainId'),call('eth_getBlockByNumber',[tag,false])])
 check(C.quantity(id)===BigInt(c.chain),'WRONG_CHAIN')
 check(C.hash(b?.hash)&&C.quantity(b.number)>0n&&C.quantity(b.timestamp)>0n,'INVALID_BLOCK')
 if(tag==='latest')check(fresh(Number(b.timestamp)*1000),'STALE_BLOCK')
 return {number:b.number,hash:b.hash,timestamp:b.timestamp}
}
async function contracts(call,c,b){
 const codes={}
 const fields=Object.entries({usdc:c.usdc,wrapped:c.wrapped,wallet:c.wallet,minter:c.minter}).filter(([,v])=>v)
 await Promise.all(fields.map(async ([name,address])=>{
  const code=await call('eth_getCode',[address,b.number])
  check(/^0x(?:[a-f0-9]{2})+$/i.test(code)&&!/^0x0+$/i.test(code),'MISSING_CODE')
  if(name==='usdc'||name==='wrapped'){
   const d=await call('eth_call',[{to:address,data:'0x313ce567'},b.number])
   check(/^0x[\da-f]{64}$/i.test(d)&&BigInt(d)===(name==='usdc'?6n:18n),'BAD_TOKEN_UNITS')
  }
  codes[name]=keccak256(code)
 }))
 await C.canonical(call,b)
 check(fresh(Number(b.timestamp)*1000),'STALE_BLOCK')
 return codes
}
async function inventory(call,g,p){
 const tag=g.block.number
 const rows=await Promise.all([p.base,p.usd].map(async token=>{
  const data=C.a.encodeFunctionData('ledger',[token])
  const [raw,balance]=await Promise.all([
   call('eth_call',[{to:p.amm,data},tag]),
   call('eth_call',[{to:token,data:'0x70a08231'+p.amm.slice(2).padStart(64,'0')},tag])
  ])
  const row=C.a.decodeFunctionResult('ledger',raw)
  const [reserves,committed,hedge,fees]=row
  check(C.a.encodeFunctionResult('ledger',row)===raw.toLowerCase()&&/^0x[\da-f]{64}$/i.test(balance)&&
    BigInt(balance)>=reserves+fees&&committed+hedge<=reserves&&(token===p.usd||hedge===0n),'RESERVE_MISMATCH')
  return {token,reserves,available:reserves-committed-hedge,committed,hedge,fees}
 }))
 const [target,exposure]=await Promise.all(['target','exposure'].map(k=>C.read(call,p.amm,C.a,k,tag)))
 check(rows[0].reserves-target===exposure,'EXPOSURE_MISMATCH')
 await C.canonical(call,g.block)
 check(fresh(Number(g.block.timestamp)*1000),'STALE_BLOCK')
 const valid=g.positionFresh&&g.marginFresh&&g.positionAt>0n&&
   BigInt(Math.floor(Date.now()/1000))<g.positionAt+g.MAX_AGE
 return {market:p.market,paused:g.paused,rows,target,inventoryDeviation:exposure,
  exposure:require('./exposure.cjs').explain(rows[0].reserves,target,valid?g.position:null,valid?g.margin:null,p.minMargin,g.paused),
  attestedPosition:valid?g.position:null,attestedMargin:valid?g.margin:null,
  residualVsTarget:valid?exposure+g.position:null,marginDeficit:g.marginDeficit,
  nextRead:g.paused?C.plan(g).action:'observe',nextSeconds:g.paused?C.plan(g).nextSeconds:120,tradeAuthorized:false}
}
// workerd rejects the browser's redirect:error before any I/O. Never follow a redirect.
function edgeClient(c,signal,request=fetch){
 check(c===registry.get(c.key)&&c.family!=='Elysium','WRONG_TARGET')
 async function send(url,body,abort,timeout=8500){
  const meta=url===c.infoURL&&c.l1Read&&body.type==='meta'
  check(meta||url===c.rpcURL&&['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'].includes(body.method),'RPC_DENIED')
  const response=await request(url,{method:'POST',redirect:'manual',signal:AbortSignal.any([signal,abort,AbortSignal.timeout(timeout)]),
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  if(!response.ok||response.redirected){
   await response.body?.cancel()
   throw Object.assign(Error('RPC unavailable'),{status:response.status,retryAfter:response.headers.get('Retry-After')})
  }
  let bytes=0,raw=''
  const decoder=new TextDecoder()
  for await(const part of response.body){
   bytes+=part.length
   check(bytes<=1048576,'RESPONSE_TOO_LARGE')
   raw+=decoder.decode(part,{stream:true})
  }
  return JSON.parse(raw+decoder.decode())
 }
 // One public HyperEVM Mainnet envelope at a time, independent from the Alchemy lane.
 const limited=c.key==='hyperevm-mainnet'
 const transport=limited?C.paced(send,signal,Date.now,undefined,null,c.rpcURL):send
 const call=require('../multi/reads.js').create(transport,{capacity:limited?1:2,timeout:8500})(c,signal,'position')
 async function post(url,q,abort){
  if(url===c.infoURL)return send(url,q,abort)
  check(url===c.rpcURL,'RPC_DENIED')
  return {id:q.id,jsonrpc:'2.0',result:await call(q.method,q.params)}
 }
 return {call,post}
}
async function inspect(key,signal){
 const {c,deployment,scope,namespace}=context(key)
 const {call,post}=c.family==='Elysium'?C.clients(signal,undefined,c.env):edgeClient(c,signal)
 const result={key,namespace,chain:c.chain,source:'public RPC',writes:0,signing:false,
  domain:c.domain,protocol:null,market:null}
 const start=Date.now()
 async function section(name,fn){
  try{result[name]=await fn()}catch(e){result[name]={unavailable:reason(e)}}
 }
 await section('network',async()=>{
  const block=await head(call,c)
  return {block,codeHashes:await contracts(call,c,block)}
 })
 if(!result.network.unavailable&&deployment)await section('protocol',async()=>{
  const g=await C.monitorSnapshot(call,deployment)
  return {block:g.block,...await inventory(call,g,deployment)}
 })
 if(c.l1Read)await section('market',async()=>{
  const m=await registry.l1(c,'HYPE',signal,post)
  check(m.index===scope.index&&fresh(m.time),'STALE_OR_WRONG_INSTRUMENT')
  await C.canonical(call,{number:m.tag,hash:m.hash,timestamp:'0x'+(m.time/1000).toString(16)})
  check(fresh(m.time),'STALE_OBSERVATION')
  return {source:m.source,index:m.index,block:m.tag,hash:m.hash,mark:m.mark,oracle:m.oracle,scale:18,
   outsideOnePercent:(m.mark>m.oracle?m.mark-m.oracle:m.oracle-m.mark)*100n>m.oracle}
 })
 check(!signal.aborted,'TIMEOUT')
 return {...result,elapsedMs:Date.now()-start,recordedAt:new Date().toISOString(),historical:true}
}
// A late provider response cannot overwrite a newer selection, even after A → B → A.
function monitor(read=inspect){
 let current
 function stop(){current?.abort();current=null}
 async function select(key){
  stop()
  const {namespace}=context(key)
  const controller=current=new AbortController()
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(60000)])
  const result=await read(key,signal)
  check(current===controller&&!signal.aborted&&result.namespace===namespace&&result.key===key,'OBSOLETE_READ')
  return result
 }
 return {stop,select}
}
if(require.main===module)(async()=>{
 const keys=process.argv.slice(2)
 const selected=keys.length?keys:Object.keys(registry.chains)
 selected.forEach(context)
 const results=await Promise.allSettled(selected.map(k=>monitor().select(k)))
 results.forEach((v,i)=>console.log(stringify(v.status==='fulfilled'?v.value:{key:selected[i],unavailable:reason(v.reason)})))
})().catch(e=>{console.error(reason(e));process.exitCode=1})
module.exports={edgeClient,context,head,contracts,inventory,inspect,monitor}
