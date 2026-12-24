'use strict'
const {profiles}=require('../networks.cjs')
const C=require('../chain.cjs'),feed=require('../live.cjs'),fleet=require('../fleet.cjs')
const {propose}=require('../../market/oracle.cjs')
const {windowAt,inspectTape}=require('./guards.cjs')
const {check,reason}=require('../config.cjs')
const {direction}=require('../open20.cjs')
const {keccak256}=require('../readonly-ethers.mjs')
const {stringify}=require('../cycle.cjs')
const v5=typeof MONITORED_V5==='undefined'?null:PUBLIC23
const plain=x=>JSON.parse(stringify(x))
async function tape(key){
 const spec=profiles[key],start=Date.now()
 const [t,c]=await Promise.all([feed.observe(key,fetch,feed.external,v5),feed.candles(key).catch(()=>null)])
 const info={key,chain:spec.network.chain,errors:t.errors,writes:0,maySign:false,started:start}
 try{
  info.prices=inspectTape(t,spec)
  const sample=propose(t,c,spec,500000000000000n)
  info.sample=plain({ready:sample.ready,issues:sample.issues,market:sample.market,reference:sample.reference,expiresAt:sample.expiresAt})
  if(v5||spec.deployment){
   const a=t.account,l=t.external,p=v5?v5.roles:spec.deployment
   check(a?.user===p.account&&l.account===a.user&&t.orders?.user===a.user&&t.fills?.user===a.user&&
    require('../../vault/positions.cjs').fresh(a.time)&&a.position===l.position&&String(BigInt(a.free))===String(l.free),'UNVERIFIED_ACCOUNT')
   info.dedicated={at:a.time,position:a.position,free:a.free,orders:t.orders.all,fills24h:t.fills.rows.length,complete:t.fills.complete}
  }
 }catch(e){info.error=reason(e)}
 info.ms=Date.now()-start
 return info
}
async function headers(key,call){
 if(v5)return require('./v5-monitor.cjs').ledger(key,v5)
 const {c,deployment:p}=fleet.context(key),head=await fleet.head(call,c)
 const [finalized,price,arb]=await Promise.all([
  fleet.head(call,c,'finalized'),call('eth_gasPrice',[]),
  Promise.all(['0xa3b1b31d','0xd127f54a','0x051038f2'].map(async data=>{
   const raw=await call('eth_call',[{to:'0x0000000000000000000000000000000000000064',data},head.number])
   check(/^0x[0-9a-f]{64}$/i.test(raw),'BAD_ABI');return String(BigInt(raw))
  }))])
 check(arb[0]===String(BigInt(head.number))&&arb[1]===String(c.chain)&&BigInt(arb[2])>0n,'WRONG_CHAIN')
 const summary={chain:c.chain,head,finalized,arbSys:{height:arb[0],chainId:arb[1],arbOS:arb[2]},
  gasPrice:String(C.quantity(price)),window:windowAt(head,finalized),verifiedDeployment:false}
 if(p){
  const g=await C.monitorAt(call,head,p),v=await fleet.inventory(call,g,p)
  const [r,m]=await Promise.all([C.read(call,p.amm,C.a,'referenceTime',head.number),
   call('eth_call',[{to:p.amm,data:C.a.encodeFunctionData('market')},head.number])])
  const market=C.a.decodeFunctionResult('market',m)
  summary.vault=plain({revision:g.revision,sequence:g.sequence,epoch:g.epoch,paused:g.paused,positionFresh:g.positionFresh,
   marginFresh:g.marginFresh,minMargin:g.minMargin,priceTime:market.time,referenceTime:r,active:g.active,pending:g.pending,
   rows:v.rows,inventoryDeviation:v.inventoryDeviation,operator:g.operator})
  summary.verifiedDeployment=true
 }else{
  const hashes=await fleet.contracts(call,c,head)
  check(hashes.wrapped===WRAP_RUNTIME21&&hashes.usdc===USDC_RUNTIME21,'BYTECODE_MISMATCH')
  summary.assets=hashes
 }
 await Promise.all([head,finalized].map(b=>C.canonical(call,b)))
 return summary
}
function combine(key,ledger,market,signers){
 const chain=profiles[key].network.chain
 check((!ledger||ledger.chain===chain)&&market.key===key&&market.chain===chain&&market.maySign===false&&market.writes===0,'WRONG_CHAIN')
 for(const [role,data] of Object.entries(signers))
  check(data.chain===chain&&data.role===role&&!data.maySign&&data.writes===0,'WRONG_ROLE_OR_ASSET')
 const blocked=[]
 if(!ledger)blocked.push('RPC_UNAVAILABLE')
 else if(!ledger.verifiedDeployment)blocked.push('NO_VERIFIED_DEPLOYMENT')
 if(!market.sample?.ready)blocked.push(...(market.sample?.issues||['SOURCE_UNAVAILABLE']))
 if(market.error)blocked.push(market.error)
 const v=ledger?.vault
 if(v){
  if(v.paused)blocked.push('MARKET_PAUSED')
  if(!v.positionFresh||!v.marginFresh)blocked.push('RECONCILE_POSITION')
  if(ledger.version!==5&&Math.min(Number(v.priceTime),Number(v.referenceTime))+30<Number(ledger.head.timestamp))blocked.push('STALE_V4_PRICES')
 }
 for(const [name,s] of Object.entries(signers)){
  if(s.identity!=='MATCH'||s.authorized!==true||s.state!=='DRY_RUN')blocked.push(name.toUpperCase()+'_NOT_READY')
  if(ledger?.version!==5&&s.balance==='0')blocked.push(name.toUpperCase()+'_NO_GAS')
 }
 const x={chain,key,ledger,market,signers,blocked,writes:0,maySign:false,historical:true,scope:'MONITOR_ONLY'}
 if(ledger?.version===5){
  x.risk=require('./v5-monitor.cjs').evaluate(ledger,market)
  x.blocked=[...new Set([...blocked,...(x.risk.flags||[]),...(x.risk.exposure===null?[x.risk.status]:[])])]
  x.projections=x.risk.directions||[]
  return x
 }
 const d=market.dedicated
 if(d&&v){
  x.projections=[false,true].map(buy=>plain({buy,...direction(BigInt(v.rows[0].reserves),BigInt(d.position),BigInt(v.pending),500000000000000n,buy)}))
 }
 return x
}
module.exports={headers,combine,tape}
