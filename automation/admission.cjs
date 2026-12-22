'use strict'
// Independent credential and chain diagnostics. Never promote an isolated response to dual verification.
const {context,head,contracts,inventory}=require('./fleet.cjs')
const {check,reason}=require('./config.cjs')
const {alchemy}=require('./audit/providers.cjs')
const {meter,credentialFor,scoped}=require('./observer.cjs')
const {canonical,quantity,hash}=require('./chain.cjs')
const {fresh}=require('../vault/positions.cjs')
const daily=55200,cap=950,interval=600000
async function evidence(call,c,steps={}){
 const b=await head(call,c)
 steps.chain=c.chain;steps.head=b
 const [codeHashes,f]=await Promise.all([contracts(call,c,b),call('eth_getBlockByNumber',['finalized',false])])
 steps.tokens=true
 check(hash(f?.hash)&&quantity(f.number)>0n&&quantity(f.timestamp)>0n,'BAD_FINALITY')
 // A finalized tag may advance during collection. Require a consistent latest bound.
 const bound=quantity(f.number)>quantity(b.number)?await head(call,c):b
 check(quantity(f.number)<=quantity(bound.number)&&quantity(f.timestamp)<=quantity(bound.timestamp),'BAD_FINALITY')
 await Promise.all([canonical(call,f),canonical(call,b)])
 steps.finalized=f.number
 check(fresh(Number(quantity(b.timestamp))*1000),'STALE_BLOCK')
 const result={chain:c.chain,block:b,codeHashes,finalized:{number:f.number,hash:f.hash,timestamp:f.timestamp}}
 const {deployment,scope}=context(c.key)
 let g
 if(deployment){
  g=await require('./chain.cjs').monitorAt(call,b,deployment)
  result.protocol=await inventory(call,g,deployment)
 }
 if(c.family==='Elysium'&&steps.dashboard){
  try{result.live=await require('./live.cjs').annotate(call,c,b,g)}
  catch(e){steps.dashboardError=reason(e)}
  // Only the scheduled diagnostic can spend this allowance. Do not downgrade the last
  // verified head or its freshness if an older checkpoint is missing from the provider.
  if(deployment&&result.live)try{
   result.checkpoint=await require('./snapshot.cjs').finalized(call,deployment,f)
  }catch(e){steps.checkpointError=reason(e)}
 }
 if(c.l1Read){
  // Pin instrument semantics via the registry metadata. Confirm the index by the official API
  // in the independent fleet observation. Here only read the two public price slots.
  const word='0x'+scope.index.toString(16).padStart(64,'0')
  const price=async id=>{
   const raw=await call('eth_call',[{to:'0x'+id.padStart(40,'0'),data:word},b.number])
   check(/^0x[0-9a-f]{64}$/i.test(raw)&&BigInt(raw)>0n&&BigInt(raw)<2n**64n,'INVALID_PRICE')
   return raw
  }
  const [oracle,mark]=await Promise.all([price('807'),price('806')])
  await canonical(call,b)
  result.externalL1={source:'HyperEVM L1Read',index:scope.index,oracleRaw:oracle,markRaw:mark}
 }
 check(fresh(Number(quantity(b.timestamp))*1000),'STALE_BLOCK')
 return result
}
async function diagnose(storage,key,env,read=evidence,clock=Date.now){
 const {c,namespace}=context(key),credential=credentialFor(c.env,env)
 check(!env.ALCHEMY_API_KEY||env.ALCHEMY_API_KEY!==env.ALCHEMY_MAINNET_API_KEY,'DUPLICATE_CREDENTIAL')
 if(!credential)return
 const k='admission14/'+namespace,previous=storage.get(k)||{},start=clock()
 const main=storage.get('rpc13/'+namespace)
 const upgraded=previous.result&&!previous.error&&!previous.expanded&&(c.l1Read||c.key==='testnet')
 const due=!previous.inProgress&&previous.result&&!previous.error?Math.max(previous.cost?.retryAt||0,Math.min(previous.next,Date.parse(previous.at)+(upgraded?300000:interval))):previous.next
 const oldPolicy=previous.error==='MARKET_NOT_PAUSED'&&previous.cost?.retryAt<=start
 if((!oldPolicy&&due>start)||main?.result?.cost?.retryAt>start||main?.result?.cost?.rateLimits&&main.next>start)return
 if(main?.result?.metrics?.primary?.error&&main.result.error!=='MARKET_NOT_PAUSED'&&main.next>start)return
 const day=Math.floor(start/86400000),used=previous.day===day?previous.used:0
 if(used+cap>daily)return
 storage.put(k,{...previous,day,used:used+cap,inProgress:true,next:start+interval})
 const m=meter(cap),steps=c.family==='Elysium'?{dashboard:true}:{}
 let result=null,error=null
 try{
  const signal=AbortSignal.timeout(25000)
  const call=scoped(alchemy(credential,signal,fetch,c.env,m,key))
  const p=context(key).deployment
  const mark=p&&read===evidence?require('./live.cjs').latestMark(key).catch(()=>null):null
  result=await read(call,c,steps)
  if(p&&result?.live&&mark){
   try{result.marked=await require('./marks20.cjs').stage(storage,'marks20/'+namespace,p,call,result,await mark)}
   catch(e){steps.markError=reason(e)}
  }
  check(!signal.aborted,'TIMEOUT')
 }catch(e){result=null;error=reason(e)}
 if(!error&&result?.live&&(!context(key).deployment||result.protocol)){
  storage.put('dashboard18/'+namespace,{...result,at:new Date(start).toISOString(),provider:'Alchemy'})
 }
 const failures=error?(previous.failures||0)+1:0
 const until=error==='RPC_FORBIDDEN'?86400000:interval*Math.min(8,2**Math.max(0,failures-1))
 storage.put(k,{day,expanded:true,failures,used:used+m.stats.estimatedCU,next:Math.max(start+until,m.stats.retryAt),at:new Date(start).toISOString(),
  provider:'Alchemy',scope:'SINGLE_PROVIDER_DIAGNOSTIC',historical:true,maySign:false,writes:0,
  result,error,steps,cost:m.stats,elapsedMs:clock()-start})
}
function report(storage,key){
 return storage.get('admission14/'+context(key).namespace)||null
}
function totals(rows,now=Date.now()){
 const day=Math.floor(now/86400000),byEnvironment={testnet:0,mainnet:0}
 for(const row of rows){
  const env=context(row.key).c.env
  for(const entry of [row,row.admission,row.rehearsal,row.marketReads])if(entry?.day===day)byEnvironment[env]+=entry.used
 }
 return {dayUTC:new Date(now).toISOString().slice(0,10),byEnvironment,
  httpCUWithReservations:byEnvironment.mainnet+byEnvironment.testnet,
  dailyCeiling:2*(246000+24000)+6*daily+24*1200,otherAppsCU:null,websocketCU:null,accountUsage:null}
}
module.exports={evidence,diagnose,report,totals}
