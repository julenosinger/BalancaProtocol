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
  attestedPosition:valid?g.position:null,attestedMargin:valid?g.margin:null,
  residualVsTarget:valid?exposure+g.position:null,marginDeficit:g.marginDeficit,
  nextRead:C.plan(g).action,nextSeconds:C.plan(g).nextSeconds,tradeAuthorized:false}
}
async function inspect(key,signal){
 const {c,deployment,scope,namespace}=context(key)
 const call=c.family==='Elysium'?C.clients(signal,undefined,c.env).call:registry.rpc(c,signal,undefined,'position')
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
  const g=await C.snapshot(call,deployment)
  return {block:g.block,...await inventory(call,g,deployment)}
 })
 if(c.l1Read)await section('market',async()=>{
  const m=await registry.l1(c,'HYPE',signal)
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
module.exports={context,head,contracts,inventory,inspect,monitor}
