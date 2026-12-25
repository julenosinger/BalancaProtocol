'use strict'
// Untyped external amounts are converted exactly. Margin USDC is Q6,
// market prices and WHYPE positions are Q18. Never source AMM balances.
const {profiles}=require('../networks.cjs')
const {parseUnits}=require('../readonly-ethers.mjs')
const {check}=require('../config.cjs')
const abs=x=>x<0n?-x:x
const max=(x,y)=>x>y?x:y
const min=(x,y)=>x<y?x:y
const ceil=(x,y)=>(x+y-1n)/y
const plain=x=>JSON.parse(JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v))
const decimal=x=>{check(typeof x==='string'&&/^-?\d{1,30}(\.\d{1,18})?$/.test(x),'INVALID_AMOUNT');return parseUnits(x,18)}
const unit=10n**12n
const floor6=n=>n<0n?-ceil(-n,unit):n/unit
const minimum=10000000n // HyperCore opening order minimum in micro USD
function sizeOrder(net,mark,dp,maxPosition,position){
 check(Number.isInteger(dp)&&dp>=0&&dp<=8&&mark>0n&&maxPosition>=0n,'MARKET_SPEC')
 const lot=10n**BigInt(18-dp),sign=net<0n?1n:-1n
 const cap=max(0n,maxPosition-sign*position)
 const quantity=min(abs(net),cap)/lot*lot
 const notional=quantity*mark/10n**30n
 const reason=!net?'FLAT':!quantity?'BELOW_LOT_OR_LIMIT':notional<minimum?'BELOW_MIN_NOTIONAL':null
 return {lot,quantity,notional,minimum,reason,delta:reason?0n:quantity*sign}
}
function account(user,perps,spot,mode,role,funding,meta,stamp,p){
 check(user===p.roles.account&&Number.isSafeInteger(perps?.time)&&Math.abs(perps.time-stamp)<15000,'STALE_ACCOUNT')
 const risk=perps.marginSummary,entries=perps.assetPositions.map(x=>x.position)
 const hype=entries.filter(x=>x.coin==='HYPE')
 check(hype.length<=1,'POSITION_DISAGREEMENT')
 const spec=meta.universe[p.source.asset]
 check(spec?.name==='HYPE'&&spec.szDecimals===2&&Number.isInteger(spec.maxLeverage)&&spec.maxLeverage>0,'MARKET_SPEC')
 const rows=spot?.balances?.filter(x=>x.coin==='USDC'&&x.token===0)
 const available=rows?.length===0?0n:rows?.length===1?decimal(rows[0].total)-decimal(rows[0].hold):null
 const equity=decimal(risk.accountValue),used=decimal(risk.totalMarginUsed),maintenance=decimal(perps.crossMaintenanceMarginUsed)
 check(used>=0n&&maintenance>=0n&&(available==null||available>=0n),'ACCOUNT_MISMATCH')
 const fundingRows=Array.isArray(funding)&&funding.length<500?funding.filter(x=>x.delta?.coin==='HYPE'):null
 const funded=fundingRows&&fundingRows.every(x=>x.delta.type==='funding'&&x.time>=stamp-86400000&&x.time<=stamp)&&
  new Set(fundingRows.map(x=>x.time)).size===fundingRows.length
 return plain({stamp,at:perps.time,mode:['default','unifiedAccount','portfolioMargin','dexAbstraction','disabled'].includes(mode)?mode:null,
  registered:role?.role==='user'?true:role?.role==='missing'?false:null,
  isolatedOnly:!!spec.onlyIsolated,maxLeverage:spec.maxLeverage,spotFree:available==null?null:floor6(available),
  free:floor6(equity-used),equity:floor6(equity),used:ceil(used,unit),maintenance:ceil(maintenance,unit),
  perp:hype.length?decimal(hype[0].szi):0n,unrealized18:hype.length?decimal(hype[0].unrealizedPnl):0n,
  funding24h18:funded?fundingRows.reduce((s,x)=>s+decimal(x.delta.usdc),0n):null})
}
async function read(p,request=fetch,stamp=Date.now()){
 const {network:n,hyper,index}=profiles[p.network]
 check(n.chain===p.chain&&p.source.chain===hyper.chain&&index===p.source.asset,'WRONG_CHAIN')
 const user=p.roles.account,signal=AbortSignal.timeout(8500)
 async function query(type){
  const body={type}
  if(type!=='meta')body.user=user
  if(type==='userFunding')Object.assign(body,{startTime:stamp-86400000,endTime:stamp})
  const r=await request(n.infoURL,{method:'POST',credentials:'omit',redirect:'manual',signal,
   headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  if(!r.ok||r.redirected)throw Error('INFO_UNAVAILABLE')
  const raw=await r.text()
  check(raw.length<=1048576,'INVALID_OBSERVATION')
  return JSON.parse(raw)
 }
 const values=await Promise.all(['clearinghouseState','spotClearinghouseState','userAbstraction','userRole','userFunding','meta']
  .map(k=>query(k).catch(()=>null)))
 return account(user,...values,stamp,p)
}
function evaluate(p,report,a,now=Date.now()){
 const l=report.ledger,v=l?.vault,d=report.market?.dedicated,x=report.market?.prices
 check(l?.chain===p.chain&&l.planHash===p.planHash&&l.verifiedDeployment&&v?.account===p.roles.account&&
  x?.hyperChain===p.source.chain&&x?.index===p.source.asset&&x.asset==='HYPE'&&d&&x.agree&&
  [a?.at,d.at,x.time,x.infoAt,+l.head.timestamp*1000].every(t=>Number.isSafeInteger(t)&&t<=now+1500&&now-t<15000),'UNVERIFIED_OBSERVATION')
 check(BigInt(a.perp)===BigInt(d.position)&&max(0n,BigInt(a.free))===BigInt(d.free),'POSITION_DISAGREEMENT')
 const position=BigInt(d.position),stock=BigInt(v.inventory),net=stock+position
 const z=sizeOrder(net,BigInt(x.mark),x.szDecimals,BigInt(v.maxPosition),position)
 const floor=BigInt(v.minMargin),free=BigInt(a.free),deficit=max(0n,floor-free)
 // Lower bound only. Never authorize increased risk using maximum leverage.
 const increase=max(0n,abs(position+z.delta)-abs(position))
 const extra=ceil(increase*BigInt(x.mark),10n**30n*BigInt(a.maxLeverage))
 const required=floor+extra
 const flags=new Set(report.risk?.flags||[])
 if(z.reason)flags.add(z.reason)
 if(deficit)flags.add('INSUFFICIENT_MARGIN')
 if(!x.validSpread)flags.add('PRICE_DIVERGENCE')
 if(a.registered!==true)flags.add('ACCOUNT_UNCONFIRMED')
 if(BigInt(a.maintenance)>0n&&BigInt(a.equity)<=BigInt(a.maintenance))flags.add('MAINTENANCE_BREACH')
 if(BigInt(v.operator)===0n)flags.add('OPERATOR_REVOKED')
 if(d.orders||BigInt(v.pending))flags.add('RECOVER_ORDERS')
 if(deficit)flags.add('NO_AUTHORIZED_CAPITAL')
 return plain({account:p.roles.account,stamp:now,accounting:a,net,projected:net+z.delta,pending:BigInt(v.pending),
  floor,free,deficit,initialMarginLowerBound:extra,requiredLowerBound:required,hedge:z,
  fundingRate18:x.funding,dedicatedAuthorized:0,flags:[...flags],financialWrites:0})
}
// Private, no caller supplied signing key, destination, token or transfer data.
// Capital authority and transport are separate capabilities. Missing capabilities
// mean monitoring only. No re-send after timeout, even after the grant expires.
async function replenish({p,db,observe,authority,transport,clock=Date.now}){
 const scope=p.chain+'/'+p.planHash+'/'+p.roles.account
 const get=()=>db.prepare("SELECT * FROM v5_capital236 WHERE scope=? AND state IN ('RESERVED','PENDING','CREDITED')").bind(scope).first()
 const pending=await get()
 if(pending){
  if(!transport)return 'RECOVERY_REQUIRED'
  const e=await transport.lookup(pending.ref)
  if(!e?.finalized||!e.canonical||e.ref!==pending.ref||e.chain!==p.source.chain||e.user!==p.roles.account||
   e.asset!=='USDC'||e.destination!=='perps'||String(e.credit)!==pending.amount||!/^0x[0-9a-f]{64}$/i.test(e.hash))return 'VERIFY_CREDIT'
  const a=await observe()
  if(!a?.verified||a.account!==p.roles.account||a.chain!==p.chain||a.at<e.time||a.at>clock()||clock()-a.at>=15000||
   BigInt(a.free)<BigInt(a.floor)||!a.reconciled)return 'RECONCILE'
  const r=await db.prepare("UPDATE v5_capital236 SET scope='closed/'||ref,state='SETTLED',receipt=? WHERE scope=? AND ref=? AND state IN ('RESERVED','PENDING','CREDITED')")
   .bind(e.hash,scope,pending.ref).run()
  return r.meta.changes?'SETTLED':'RECOVERY_REQUIRED'
 }
 const a=await observe()
 check(a?.verified&&a.chain===p.chain&&a.account===p.roles.account&&a.at<=clock()&&clock()-a.at<15000,'STALE_ACCOUNT')
 const amount=BigInt(a.floor)-BigInt(a.free)
 if(amount<=0n)return 'SUFFICIENT'
 if(!authority||!transport)return 'NO_AUTHORIZED_CAPITAL'
 const grant=await authority.current(scope)
 const permitted=g=>g?.verified&&g.scope===scope&&g.chain===p.source.chain&&g.user===p.roles.account&&
  g.source==='dedicatedSpot'&&g.asset==='USDC'&&g.destination==='perps'&&g.start<=clock()&&g.end>clock()&&
  !g.stopped&&BigInt(g.limit)>=amount&&BigInt(g.remaining)>=amount&&a.mode==='default'&&a.registered===true&&
  BigInt(a.spotFree)-BigInt(g.encumbered)>=amount&&BigInt(g.encumbered)>=0n
 check(permitted(grant),'CAPITAL_DENIED')
 const ref=scope+'/'+grant.id+'/'+grant.nonce
 const intent={ref,amount:String(amount),user:p.roles.account,chain:p.source.chain,toPerp:true}
 check(await transport.simulate(intent)===true,'SIMULATION_FAILED')
 const next=await authority.current(scope)
 check(permitted(next)&&next.nonce===grant.nonce&&next.id===grant.id&&clock()-a.at<15000,'SCOPE_CHANGED')
 const lease=await db.prepare("INSERT OR IGNORE INTO v5_capital236(scope,ref,amount,stamp,state) VALUES (?,?,?,?,'RESERVED')")
  .bind(scope,ref,String(amount),clock()).run()
 if(!lease.meta.changes)return 'RECOVERY_REQUIRED'
 // The segregated capability must atomically debit its grant, re-read available
 // unencumbered Spot and enforce one use of ref. Never blindly repeat.
 if(!await authority.consume(intent))return 'RECOVERY_REQUIRED'
 await transport.spotToPerps(intent)
 await db.prepare("UPDATE v5_capital236 SET state='PENDING' WHERE scope=? AND ref=? AND state='RESERVED'").bind(scope,ref).run()
 return 'VERIFY_CREDIT'
}
module.exports={sizeOrder,account,read,evaluate,replenish,minimum}
