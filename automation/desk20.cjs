'use strict'
const C=require('./chain.cjs'),fleet=require('./fleet.cjs'),observer=require('./observer.cjs')
const feed=require('./live.cjs'),{profiles}=require('./networks.cjs')
const {alchemy}=require('./audit/providers.cjs')
const {check,reason}=require('./config.cjs')
const {explain}=require('../market/revert.cjs'),{propose}=require('../market/oracle.cjs')
const {direction}=require('./open20.cjs')
const cap=1200,daily=24000
function validate(q){
 check(q&&Object.keys(q).sort().join(',')==='buy,key,size'&&['mainnet','testnet'].includes(q.key)&&
   typeof q.buy==='boolean'&&typeof q.size==='string'&&/^[1-9]\d{0,38}$/.test(q.size)&&BigInt(q.size)<1n<<128n,'BAD_AMOUNT')
 return q
}
async function contract(call,p,buy,size){
 const block=await C.head(call,p),tag=block.number
 const view=async name=>C.read(call,p.amm,C.a,name,tag)
 const data=C.a.encodeFunctionData('quote',[buy,size])
 const quote=async()=>{
  try{
   const raw=await call('eth_call',[{to:p.amm,data},tag])
   const value=C.a.decodeFunctionResult('quote',raw)
   check(C.a.encodeFunctionResult('quote',value)===raw.toLowerCase(),'BAD_ABI')
   return {data,value:value[0].toObject()}
  }catch(e){return {data,error:explain(e)}}
 }
 const [g,raw,referenceTime,referencePrice,consumed,maxSize,reply]=await Promise.all([
  C.monitorAt(call,block,p),call('eth_call',[{to:p.amm,data:C.a.encodeFunctionData('market')},tag]),
  view('referenceTime'),view('referencePrice'),view('consumed'),view('maxSize'),quote()])
 const market=C.a.decodeFunctionResult('market',raw).toObject()
 const ledger=await fleet.inventory(call,g,p)
 if(reply.value)check(reply.value.version===g.revision,'STATE_CHANGED')
 return {block,amm:p.amm,mandate:p.mandate,marketId:p.market,market,referenceTime,referencePrice,consumed,maxSize,
  expiresAt:Math.min(Number(market.time),Number(referenceTime))+30,paused:g.paused,revision:g.revision,
  reporter:g.reporter,verifier:g.verifier,balances:{reporter:g.gas.reporter,verifier:g.gas.verifier},
  guardian:g.guardian,treasury:g.treasury,witness:g.witness,reconciler:g.reconciler,account:g.account,operator:g.operator,
  sequence:g.sequence,marginFresh:g.marginFresh,positionFresh:g.positionFresh,margin:g.margin,minMargin:g.minMargin,
  position:g.position,ledger,quote:reply,direction:g.positionFresh?direction(ledger.rows[0].reserves,g.position,g.pending,size,buy):null}
}
// One namespace per chain. Reserve the whole request before I/O, including across isolate restarts.
async function prepare(storage,env,q,now=Date.now){
 const {key,buy,size}=validate(q),spec=profiles[key],p=spec.deployment,start=now(),day=Math.floor(start/86400000)
 const slot='desk20/'+spec.namespace,saved=storage.get(slot)||{},used=saved.day===day?saved.used:0
 if(saved.next>start||used+cap>daily)return {error:'RPC_BUDGET',retryAt:saved.next}
 storage.put(slot,{day,used:used+cap,next:start+20000})
 const m=observer.meter(cap),signal=AbortSignal.timeout(13500)
 const r={key,chain:spec.network.chain,buy,size,source:p?'Alchemy':'Hyperliquid Info + HyperEVM L1Read',started:start,maySign:false,writes:0}
 try{
  const call=alchemy(observer.credentialFor(key,env),signal,fetch,key,m)
  const cache=storage.get(slot+'/candles')
  let [state,tape,candles]=await Promise.all([
   p?contract(call,p,buy,BigInt(size)):null,feed.observe(key),
   cache&&cache.end===Math.floor(start/60000)*60000?cache:feed.candles(key).catch(()=>null)])
  if(candles&&now()-candles.end>=60000&&!signal.aborted&&now()-start<=7500){
   candles=await feed.candles(key).catch(()=>null)
  }
  if(candles)storage.put(slot+'/candles',candles)
  r.state=state;r.candles=candles
  r.oracle=propose(tape,candles,spec,BigInt(size),state,now())
  r.sources={context:tape.context,external:tape.external,started:tape.started,book:tape.book?.time,
   bid:tape.book?.bids[0],ask:tape.book?.asks[0],errors:tape.errors}
  if(state&&tape.account&&tape.external&&tape.account.position===tape.external.position&&
    tape.account.free===tape.external.free&&tape.account.user===p.account&&tape.external.account===p.account){
   r.observed={...direction(BigInt(state.ledger.rows[0].reserves),BigInt(tape.account.position),0n,BigInt(size),buy),
    position:tape.account.position,free:tape.account.free,at:tape.account.time,orders:tape.orders?.all}
  }
 }catch(e){r.error=reason(e)}
 r.completed=now();r.cost=m.stats
 storage.put(slot,{day,used:used+m.stats.estimatedCU,next:Math.max(start+10000,r.completed+1500,m.stats.retryAt||0)})
 return JSON.parse(JSON.stringify(r,(_,v)=>typeof v==='bigint'?v.toString():v))
}
module.exports={prepare,validate,contract,cap,daily}
