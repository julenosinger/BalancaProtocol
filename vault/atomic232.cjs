'use strict'
// Only a reviewed V5 release may be selected. A missing plan must never fall through to V4.
const {check,hash}=require('../automation/v5/finality.cjs')
const {compiler,generate}=require('../automation/v5/portable232.cjs')
const {keccak256,Interface,formatUnits,verifyTypedData}=require('ethers')
const {messages}=require('../automation/v5/typed.cjs')
const {bounds}=require('../automation/v5/swap231.cjs')
const {assess}=require('../automation/v5/economics232.cjs')
const {record,pinned}=require('../automation/v5/releases234.cjs')
const {deploymentEvents,open}=require('./verified-v5.cjs')
// The hosted Mainnet entry is V5. Keep the separate V4 application and
// its original manifest importer reachable by an explicit version choice.
function selected(c){
 if(!c||c.family!=='Elysium')return false
 if(location.origin==='https://prommx-2311b-preview.julenosinger.workers.dev'&&c.chain===99901)return true
 const mode=new URLSearchParams(location.search).get('v5')
 if(mode==='99801'||mode==='99901')return true
 return mode===null&&c.chain===99901&&/^https?:$/.test(location.protocol)
}
const cache=new Map()
const loading=new Map()
async function release(c,signal){
 signal?.throwIfAborted()
 if(cache.has(c.chain))return cache.get(c.chain)
 // One immutable compiler and pinned plan per chain. A cancelled consumer
 // cannot poison the next one or cancel a concurrent reader.
 if(!loading.has(c.chain)){
  const task=loadRelease(c,AbortSignal.timeout(15000)).finally(()=>loading.delete(c.chain))
  loading.set(c.chain,task)
 }
 const result=await loading.get(c.chain)
 signal?.throwIfAborted()
 return result
}
async function loadRelease(c,signal){
 if(cache.has(c.chain))return cache.get(c.chain)
 const {input,price,hashes,history,finalized}=record(c.chain)
 const url='/v5/compiler.json'
 const res=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),cache:'default',credentials:'omit',redirect:'error'})
 check(res.ok,'Cannot load the verified V5 ABI. Retry the connection.')
 const art=compiler(await res.text())
 const plan=generate(c.key,input,art,price)
 pinned(c.chain,plan)
 const events=deploymentEvents(plan,hashes,history)
 const ref=Object.freeze({v5:true,plan,art,hashes,records:history,events,finalized})
 cache.set(c.chain,ref)
 return ref
}
const archives=new Map()
function cacheHistory(c,raw,now=Date.now()){
 const r=record(c.chain)
 require('./market234.cjs').scope(c,raw)
 check(raw.amm===r.history[0].to&&raw.asOf<=now+2000&&now-raw.asOf<180000&&Array.isArray(raw.history)&&
  raw.history.length<=290,'Invalid history scope.')
 const seen=new Set()
 const history=raw.history.filter(row=>{
  try{
   const a=JSON.parse(row.body)
   if(a.chain!==c.chain||a.plan!==r.planHash||a.amm!==raw.amm||a.account!==r.input.account||
     a.base.token!==c.wrapped||a.quote.token!==c.usdc||!hash(a.hash)||!hash(a.finalHash)||a.finalHeight<a.height||
     a.hash!==row.hash||row.height!==a.height||row.stamp>now||row.stamp<now-86400000||seen.has(a.height))return false
   seen.add(a.height)
   return true
  }catch{return false}
 })
 const events=(raw.events||[]).filter(e=>hash(e.hash)&&hash(e.tx)&&Number.isSafeInteger(e.idx)&&Number.isSafeInteger(e.height))
 if((archives.get(c.chain)?.asOf||0)<=raw.asOf)archives.set(c.chain,{amm:raw.amm,history,asOf:raw.asOf,events})
}
function project(view,row){
 const clean={...view,atomic:true,archive:null,controls:null,arb:null,error:null,market:null,nav:null,risk:null,finalityLag:null}
 if(!row||view.chain!==row.chain)return {...clean,position:null,free:null,orders:null,fills:null,matched:null,external:null,freshL1:false}
 if(view.observedAccount!==row.account&&view.external?.account!==row.account)Object.assign(clean,{position:null,free:null,orders:null,fills:null,matched:null,external:null,freshL1:false})
 const result=require('./operations.cjs').project({...clean,market:{address:row.address,account:row.account,height:0}},row)
 const a=archives.get(row.chain)
 const prior=a?.amm===row.address?a:null
 const history=(prior?.history||[]).filter(h=>h.height<=row.height)
 const f=row.finalized
 const finalityLag=f&&hash(f.hash)&&f.height<=row.height&&f.time>0&&f.time<=row.stamp?(row.stamp-f.time)/1000:null
 return {...result,finalityLag,arb:row.arb,error:view.error,controls:view.controls,
  archive:{history,events:[...(prior?.events||[]).filter(e=>e.height<=row.height),...(view.activity||[]),...(row.deploymentEvents||[])],cursors:history.length?[{height:history[0].height}]:[]}}
}
async function requestOrder(s,trader,buy,size,signal,onAttempt){
 check(s.arb&&BigInt(s.arb.id)===BigInt(s.c.chain)&&BigInt(s.arb.height)===BigInt(s.b.height),'V5 · ArbSys anchor not confirmed. Refresh the market.')
 check(!s.paused,'V5 · Market paused.')
 check(buy?s.base.available>=size:s.quote.available>0n,buy?'V5 · Insufficient WHYPE reserve.':'V5 · Insufficient USDC reserve.')
 const x=await require('./review235.cjs').requestProof(false,JSON.stringify({
  chain:s.c.chain,planHash:s.plan.planHash,trader,buy,size:String(size)}),signal,undefined,undefined,onAttempt,true)
 check(x.method==='swapAtomic'&&x.planHash===s.plan.planHash&&x.chain===s.c.chain&&Number.isSafeInteger(x.expires)&&
  x.expires>Date.now()+1500&&/^0x[0-9a-f]{1,16}$/.test(x.block?.number),'V5 proof expired or changed.')
 return x
}
async function fetchProof(s,...args){
 const x=await requestOrder(s,...args)
 await require('../automation/v5/anchor233.cjs').anchor(s.raw,s.c.chain,x.block)
 return x
}
// Neither result may reach the review until the signed proof block
// passes the independent ArbSys, canonical header and trader checks.
async function checkOrder(s,trader,buy,size,proof){
 const [q]=await Promise.all([trade(s,trader,buy,size,proof),
  require('../automation/v5/anchor233.cjs').anchor(s.raw,s.c.chain,proof.block)])
 return q
}
async function trade(s,trader,buy,size,proof,clock=Date.now){
 const O=require('./operations.cjs'),p=s.plan,{order:o,pair,prices,signatures,block}=proof
 check(!s.paused&&proof.method==='swapAtomic'&&proof.chain===p.chain&&proof.planHash===p.planHash&&
  o.trader===trader&&o.buy===buy&&BigInt(o.size)===size&&signatures.length===4&&Number.isSafeInteger(proof.expires),'Different V5 trade.')
 const side=buy?'quote':'base',v=s[side],out=buy?s.base:s.quote
 const cached=s.pinnedNonce
 const readNonce=cached?.trader===trader&&cached.hash===s.b.hash?[cached.nonce]:s.a.read('nonces',[trader])
 const [[nonce],w,header]=await Promise.all([readNonce,O.wallet(s,side,trader),s.raw('eth_getBlockByNumber',[block.number,false])])
 check(header?.hash===block.hash&&header.parentHash===o.anchor&&+header.number===Number(o.height)+1&&header.number===block.number,'V5 proof reorganized.')
 const state={...s,chain:p.chain,amm:s.a.address,mandate:s.h.address,trader,verified:true,planHash:p.planHash,block:header,anchor:header.parentHash,
  nonce,stop:false,breaker:false,pending:s.pending!==0n||BigInt(s.active)!==0n,authorizedFor:'SWAP_ATOMIC'}
 if(s.lastHyperHeight!=null)check(BigInt(pair.firstHeight)>=s.lastHyperHeight,'V5 · Earlier HyperEVM anchor.')
 const limits=bounds(p,o,pair,prices,state,clock()),q=assess(state,o,pair,prices)
 const msg=messages(p,o,pair,prices,state)
 for(const [i,k] of ['witness','reconciler','reporter','verifier'].entries()){
  const x=msg[k]
  check(verifyTypedData(x.domain,x.types,x.value,signatures[i])===p.roles[k],'V5 signature mismatch.')
 }
 const tx={from:trader,to:p.amm,data:s.a.iface.encodeFunctionData('swapAtomic',[o,pair,prices,signatures]),value:'0x0'}
 const until=Math.min(limits.reviewUntil,proof.expires)
 check(until>clock()+1000,'V5 evidence expired · refresh the quote.')
 const fmt=(n,t)=>formatUnits(n,t.dp)+' '+t.symbol
 const atomic={scope:msg.scope,prices:msg.reporter.value.payload,buy,size:String(size),input:String(q.input),output:String(q.output),
  nonce:String(o.nonce),mandate:p.mandate,tokens:p.tokens,
  sequence:String(o.sequence),info:pair.info.evidence,read:pair.read.evidence,fee:String(q.fee)}
 return {kind:'swap',proof,atomic,until,tx,v,w,required:q.input,detail:{Direction:v.symbol+' → '+out.symbol,
  'Market status':'Open · V5 atomic',Input:fmt(q.input,v),'Estimated receive':fmt(q.output,out),'Min received':fmt(q.output,out),
  'Reference price':formatUnits(prices.price,6)+' USDC','Contract price':formatUnits(q.price,6)+' USDC',
  'Pool fee':formatUnits(q.fee,6)+' USDC','Price impact vs mid':formatUnits((q.price>q.mid?q.price-q.mid:q.mid-q.price)*1000000n/q.mid,4)+'%',
  Slippage:'0% · exact V5 bounds','Available reserve':fmt(out.available,out),Balance:fmt(w.balance,v),Allowance:fmt(w.allowance,v),
  'Evidence cutoff':new Date(until).toISOString(),'Inclusion deadline':new Date(limits.inclusionUntil).toISOString()}}
}
module.exports={checkOrder,requestOrder,cacheHistory,deploymentEvents,selected,release,open,project,fetchProof,trade}
