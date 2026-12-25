'use strict'
// Optional live verification. No private key, approval, transaction submission,
// RPC state override or stored signature. The address has no controlled wallet.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const {messages}=require('../v5/typed.cjs')
const {plans}=require('../v5/runtime234.cjs')
const {AtomicAMM,AtomicMandate}=require('../v5/compiler232.json')
const root=(process.env.PROMMX_PREVIEW==='1'?'https://prommx-237-preview.julenosinger.workers.dev':'https://balanca-automation-preview.julenosinger.workers.dev')
async function run(key,direction,quantity,provider){
 assert(['mainnet','testnet'].includes(key)&&['buy','sell'].includes(direction))
 const p=plans()[key],a=new E.Interface(AtomicAMM.abi),m=new E.Interface(AtomicMandate.abi)
 const addr=E.getAddress(E.hexlify(E.randomBytes(20)))
 const size=String(BigInt(quantity||'500000000000000')),buy=direction==='buy'
 assert(!Object.values(p.roles).includes(addr))
 const headers={'Content-Type':'application/json',Origin:root}
 async function call(url,body){
  const r=await fetch(url,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(40000),body:JSON.stringify(body)})
  return r.json()
 }
 const endpoint=key==='mainnet'&&provider==='PublicNode'?'https://elysium-rpc.publicnode.com':p.rpc
 const rpc=(method,params)=>call(endpoint,{method,params,jsonrpc:'2.0',id:1})
 assert.equal(Number((await rpc('eth_chainId',[])).result),p.chain)
 const q=await (await fetch(root+'/api/v5/quorum?network='+key,{redirect:'error',cache:'no-store'})).json()
 assert.equal(q.mode,'CONTINUOUS_PUBLIC',q.error)
 assert.equal(q.chain,p.chain)
 assert.equal(q.planHash,p.planHash)
 assert(q.marketPolicy.continuous&&q.marketPolicy.enabled&&!q.marketPolicy.expires)
 const request={chain:p.chain,planHash:p.planHash,trader:addr,buy,size}
 const start=Date.now()
 const r=await call(root+'/api/v5/quote',request)
 const proof={request,provider:endpoint===p.rpc?"Kinetiq":"PublicNode",started:start,elapsedMs:Date.now()-start,service:q.marketPolicy.id,
  adminPermitActive:q.active,ready:q.ready,signers:q.members,writes:0}
 if(r.error)return {...proof,denial:{reason:r.error,role:r.role,stage:r.stage}}
 assert(r.method==='swapAtomic'&&r.publicGrant===q.marketPolicy.id&&!r.grant)
 const {order:o,block,prices,pair}=r
 assert(r.chain===p.chain&&r.planHash===p.planHash&&o.trader===addr&&o.buy===buy&&o.size===size)
 assert(r.expires>Date.now()&&+o.deadline*1000>=r.expires)
 const tag=block.number
 const data=a.encodeFunctionData('swapAtomic',[o,pair,prices,r.signatures])
 const [sim,latest]=await Promise.all([rpc('eth_call',[{to:p.amm,from:addr,data},'latest']),rpc('eth_getBlockByNumber',[tag,false])])
 assert.equal(latest.result?.hash,block.hash)
 assert.equal(latest.result.parentHash,o.anchor)
 const state={marketId:p.genesis.marketId}
 const fields=['roleEpoch','epoch','operator','expiry','maxOrder','lastObservation','sequence','revision','nonces']
 const items=fields.map((key,id)=>{
  const amm=['roleEpoch','revision','nonces'].includes(key)
  const abi=amm?a:m
  return {id,method:'eth_call',params:[{to:amm?p.amm:p.mandate,data:abi.encodeFunctionData(key,key==='nonces'?[addr]:[])},tag],jsonrpc:'2.0'}
 })
 for(let i=0;i<items.length;i+=3){
  const replies=await call(endpoint,items.slice(i,i+3))
  assert(Array.isArray(replies)&&replies.length===3&&new Set(replies.map(x=>x.id)).size===3&&
   replies.every(x=>Number.isInteger(x.id)&&x.id>=i&&x.id<i+3))
  for(const row of replies){
   const key=fields[row.id],abi=items[row.id].params[0].to===p.amm?a:m
   assert(row.result&&!row.error)
   state[key]=abi.decodeFunctionResult(key,row.result)[0]
  }
 }
 assert.equal(state.sequence+1n,BigInt(o.sequence))
 assert.equal(state.revision,BigInt(o.version))
 assert.equal(state.nonces,BigInt(o.nonce))
 const typed=messages(p,o,pair,prices,state)
 const signatures=['witness','reconciler','reporter','verifier'].map((role,i)=>{
  const t=typed[role],who=E.verifyTypedData(t.domain,t.types,t.value,r.signatures[i])
  assert.equal(who,p.roles[role])
  return {role,who,digest:t.digest}
 })
 const err=sim.error?.data
 let reason
 if(typeof err==='string'&&err.length>=10){
  try{const parsed=a.parseError(err);reason=parsed?.name==='Error'?parsed.args[0]:parsed?.name}catch{}
 }
 return {...proof,signatures,block:{number:tag,hash:block.hash},maxIn:o.maxIn,minOut:o.minOut,deadline:o.deadline,
  expires:r.expires,revision:o.version,sequence:o.sequence,nonce:o.nonce,feed:prices.feed,position:pair.read.size,
  freeMargin:pair.read.freeMargin,simulation:{success:!!sim.result,code:sim.error?.code,reason:reason||err?.slice?.(0,10)}}
}
if(require.main===module)run(...process.argv.slice(2)).then(out=>console.log(JSON.stringify(out,null,2)))
 .catch(e=>{console.error(e.name,e.code||'PROBE_FAILED',e.stack?.split('\n').find(s=>s.includes('continuous235a.public.cjs:')));process.exitCode=1})
module.exports={run}
