'use strict'
// Read-only close of contiguous, already finalized inventory cycles. No
// price override, subsidy across sides, LP fee credit or virtual conversion.
const {isDeepStrictEqual:same}=require('node:util')
const {createHash}=require('node:crypto')
const {batch,floor,recycle,unwrap,cap,settleCaps,auxCaps}=require('../../live2311/cost-policy.cjs')
const {requirement}=require('../segregation.cjs')
const {assess,burden}=require('./economy-margin.cjs')
const {project}=require('./economy-ledger.cjs')
const W=10n**18n,D=10000n
const min=(a,b)=>a<b?a:b,up=(a,b)=>(a+b-1n)/b
const ok=(v,k)=>{if(!v)throw Error(k)}
const word=x=>typeof x==='string'&&/^0x[a-f0-9]{64}$/.test(x)&&BigInt(x)>0n
const uint=x=>typeof x==='bigint'&&x>=0n&&x<1n<<256n
function amount(x,signed=false){
 ok(typeof x==='string'&&/^(0|-?[1-9][0-9]{0,76})$/.test(x)&&(signed||x[0]!=='-'),'AMOUNT')
 return BigInt(x)
}
function fields(row,keys){
 ok(row&&Object.getPrototypeOf(row)===Object.prototype&&
  same(Object.keys(row).sort(),keys.split(' ').sort()),'FIELDS')
}
// Two independently retained and externally pinned normalized journals.
// The calling host, never a wallet request, supplies both reviewed digests.
function evidence(pins,raw){
 ok(Array.isArray(raw)&&raw.length===2&&Array.isArray(pins)&&pins.length===2&&pins[0]!==pins[1],'PINS')
 const [a,b]=raw.map((s,i)=>{
  ok(typeof s==='string'&&s.length>0&&s.length<=2**21&&
   createHash('sha256').update(s).digest('hex')===pins[i],'PIN')
  const x=JSON.parse(s)
  fields(x,'origin sourceRoot statement')
  ok(JSON.stringify(x)===s&&/^[a-z][a-z0-9-]{1,63}$/.test(x.origin)&&word(x.sourceRoot),'FORMAT')
  return x
 })
 ok(a.origin!==b.origin&&a.sourceRoot!==b.sourceRoot&&same(a.statement,b.statement),'INDEPENDENCE')
 return a.statement
}
function journal(s,c){
 fields(s,'chain pool executor market mandate hedge hedgeChain asset policy firstNonce openingNative closingAnchor receipts fills')
 ok(s.chain===99901&&s.hedgeChain===999&&s.asset===159&&s.pool===c.pool&&s.executor===c.executor&&
   s.market===c.market&&s.hedge===c.hedge&&s.mandate===c.mandate&&s.policy===require('../mainnet.cjs').policyHash&&
   amount(s.firstNonce)===c.firstNonce&&amount(s.openingNative)===c.openingNative&&word(s.closingAnchor),'BINDING')
 ok(Array.isArray(s.receipts)&&s.receipts.length>=2&&s.receipts.length<=256&&
  Array.isArray(s.fills)&&s.fills.length>=2&&s.fills.length<=128&&s.fills.length%2===0,'PERIOD')
 // The original journal is single-owner. A multi-owner period must pin
 // the account and contract nonce on *every* settlement in both archives.
 const scoped=s.receipts.some(r=>Object.hasOwn(r,'owner')||Object.hasOwn(r,'nonce'))
 const ids=new Set()
 for(const r of s.receipts){
  fields(r,scoped&&r.kind==='settle'?'kind hash owner nonce':'kind hash')
  if(scoped&&r.kind==='settle')ok(typeof r.owner==='string'&&/^0x[0-9a-fA-F]{40}$/.test(r.owner)&&
   typeof r.nonce==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(r.nonce)&&uint(BigInt(r.nonce)),'ACCOUNT')
  ok(word(r.hash)&&!ids.has(r.hash)&&['settle','approve','batch','unwrap','reverted'].includes(r.kind),'RECEIPT')
  ids.add(r.hash)
 }
 ok(s.fills.length===s.receipts.filter(r=>r.kind==='settle').length,'FILL_COUNT')
}
// Market and executor revisions remain global. DynamicMarket.nonces is
// indexed by owner. A return to an earlier account must resume its sequence.
function accountNonces(orders){
 const expected=new Map()
 for(const {ticket:t} of orders){
  const owner=t.message.owner,n=t.s.nonce
  ok(typeof owner==='string'&&/^0x[0-9a-fA-F]{40}$/.test(owner)&&BigInt(owner)!==0n,'ACCOUNT')
  const id=owner.toLowerCase()
  ok(uint(n)&&BigInt(t.message.nonce)===n&&(!expected.has(id)||expected.get(id)===n),'NONCE_GAP')
  expected.set(id,n+1n)
 }
}
// Positive funding and favorable movement of a pre-existing hedge are
// excluded from distributable profit. No fee, withdrawal or margin transfer
// may top up the hedge. The account is dedicated to this pool and epoch.
function matched(orders,fills){
 ok(orders.length>=2&&orders.length===fills.length&&orders.length%2===0,'UNMATCHED')
 accountNonces(orders)
 const ids=new Set(),legs=[]
 let previous,opening,pnl=0n,funding=0n,cost=0n,retained=0n
 for(const [i,item] of orders.entries()){
  const {ticket:t,plan:p,hash,at}=item,f=p.f
  const m=project(t,p),risk=requirement(f,t),econ=assess(t,p)
  const j=fills[i],size=f.pricedSize,buy=t.message.buy
  fields(j,'hash digest fills positionInfo positionL1 freeInfo freeL1 minimumFree depth pending orders beforeUSDC afterUSDC realizedUSDC fundingUSDC operatingUSDC operatingWei at anchor')
  ok(t.kind==='swap'&&word(hash)&&j.hash===hash&&word(j.digest)&&j.digest===t.digest&&
    f.infoPosition===-t.s.x&&risk.residual===m.dx&&Number.isSafeInteger(at)&&at>0&&
    BigInt(at)<=t.deadline*1000n&&BigInt(at)<=f.validUntil*1000n&&BigInt(at)>=f.observed*1000n,'TRADE')
  ok(word(j.anchor)&&!ids.has(j.anchor)&&!ids.has(hash)&&!ids.has(j.digest)&&
    new Set([hash,j.digest,j.anchor]).size===3,'REPLAY')
  ids.add(j.anchor);ids.add(hash);ids.add(j.digest)
  if(previous){
   ok(t.s.x===previous.after.x&&t.s.y===previous.after.y&&t.s.supply===previous.after.supply&&
    t.s.fee===previous.after.fee&&t.s.rev===previous.after.rev&&t.s.capital===previous.after.capital&&
    at>previous.at&&amount(j.beforeUSDC)===previous.cash,'GAP')
  }else opening=amount(j.beforeUSDC)
  ok(Array.isArray(j.fills)&&j.fills.length>=1&&j.fills.length<=64,'FILL_COUNT')
  let gross=0n,units=0n,fees=0n,last=at
  for(const fill of j.fills){
   fields(fill,'id at qty price fee')
   const qty=amount(fill.qty,true),price=amount(fill.price)
   ok(word(fill.id)&&!ids.has(fill.id)&&Number.isSafeInteger(fill.at)&&fill.at>=last&&
     (buy?qty>0n:qty<0n)&&price>0n,'FILL')
   ids.add(fill.id);last=fill.at;units+=qty;gross+=(buy?qty:-qty)*price
   fees+=amount(fill.fee)
  }
  ok(units===-m.dx&&Number.isSafeInteger(j.at)&&j.at>=last&&BigInt(j.at)<=f.validUntil*1000n&&
    j.pending===false&&j.orders===0&&amount(j.positionInfo,true)===-m.after.x&&
    amount(j.positionL1,true)===-m.after.x,'UNCOVERED')
  const margin=amount(j.minimumFree)
  // Recheck the full withdrawal endpoint after the hedge changes, too.
  const upper=up(f.oracle*10050n,D)
  const need=up(m.after.x*upper*(BigInt(f.volatilityBps)+BigInt(f.costBps)+BigInt(f.marginBps)),W*D)
  ok(margin<=amount(j.beforeUSDC)&&margin<=amount(j.afterUSDC)&&margin>=risk.needed&&margin>=need&&margin<=risk.margin&&margin<=amount(j.freeInfo)&&
   margin<=amount(j.freeL1)&&amount(j.depth)>=m.after.x&&risk.depth>=m.after.x,'MARGIN')
  const cash=amount(j.afterUSDC),realized=amount(j.realizedUSDC,true),carry=amount(j.fundingUSDC,true)
  ok(cash===amount(j.beforeUSDC)+realized+carry-fees,'HEDGE_CASH')
  const signed=buy?-up(size*f.ask,W):size*f.bid/W
  const hedge=buy?-up(gross,W):gross/W
  const slip=signed-hedge,ops=amount(j.operatingUSDC),wei=amount(j.operatingWei)
  ok(ops>0n||wei>0n,'OPERATING_COST')
  const variable=fees+ops-min(0n,carry)
  const leg={buy,dx:m.dx,hedgeUSDC:hedge,slippageUSDC:slip,feesUSDC:fees,
   fundingUSDC:carry,operatingUSDC:ops,operatingWei:wei,marginSurplusUSDC:margin-(need>risk.needed?need:risk.needed),
   cashExFeeUSDC:m.dy-m.poolFee,realizedUSDC:realized,bookSurplusUSDC:econ.bookHeadroomUSDC,
   postCostUSDC:m.dy-m.poolFee+hedge-variable,
   withinBudget:(slip>0n?slip:0n)+variable<=econ.provisionUSDC&&econ.hedgedCushionExFeeUSDC>=0n}
  pnl+=realized;funding+=carry;cost+=fees;retained+=m.poolFee
  if(i%2){
   const first=legs[i-1]
   ok(first.buy!==buy&&first.dx+m.dx===0n,'INVENTORY')
   // Actual closed P&L can be lower than that implied by the two fill
   // prices due to carried basis. Debit the entire difference on close.
   leg.basisAdjustmentUSDC=min(0n,realized+first.realizedUSDC-hedge-first.hedgeUSDC)
   leg.postCostUSDC+=leg.basisAdjustmentUSDC
  }
  legs.push(leg)
  previous={after:m.after,at:j.at,cash}
 }
 ok(previous.after.x===orders[0].ticket.s.x&&previous.cash-opening===pnl+funding-cost,'CLOSE')
 const net=legs.reduce((n,v)=>n+v.postCostUSDC,0n)
 ok(net<=previous.after.y-orders[0].ticket.s.y-retained+previous.cash-opening,'P_AND_L')
 return {legs,realizedHedgeUSDC:pnl,hedgeCashChangeUSDC:previous.cash-opening,
  poolChangeUSDC:previous.after.y-orders[0].ticket.s.y,lpFeesUSDC:retained,
  conservativeNetUSDC:net,covered:legs.every(x=>x.postCostUSDC>=0n&&x.withinBudget)&&net>0n}
}
// Ledger rows are reconstructed from finalized executor transactions and
// independent balance reads. Surplus in one asset never funds the other.
function conversion(rows,orders,legs,opening,nonce){
 const sides=[false,true].map(buy=>({buy,settlements:0,gasWei:0n,failedWei:0n,
   operatingWei:0n,conversionGasWei:0n,convertedWei:0n}))
 let native=opening,whype=0n,usdc=0n,approval=false,out=0n,paid=0n,i=0,height=0
 const ids=new Set()
 ok(uint(opening)&&uint(nonce),'OPENING')
 for(const row of rows){
  const {kind,hash,gas,cost,dw,du,dn}=row
  const limits=['approve','unwrap'].includes(kind)?auxCaps:settleCaps
  ok(word(hash)&&!ids.has(hash)&&Number.isSafeInteger(row.height)&&row.height>height&&
   row.nonce===nonce++&&gas>0n&&gas<=limits.capUnits&&cost>0n&&cost%gas===0n&&cost<=gas*limits.capPrice&&
   native>=cost&&dn===(kind==='unwrap'?-dw:0n)-cost,'SEQUENCE')
  ids.add(hash);height=row.height
  if(kind==='settle'){
   const trade=orders[i],leg=legs[i++]
   ok(!approval&&!out&&trade&&trade.hash===hash&&trade.cost===cost&&trade.gas===gas&&
     trade.executorWHYPE===dw&&trade.executorUSDC===du&&leg.buy===trade.ticket.message.buy,'SETTLEMENT')
   const side=sides[+leg.buy]
   ok(burden(leg.buy,leg.buy?du:dw,cost).contingentSurplus>=0n,'FEE_DEFICIT')
   side.settlements++;side.gasWei+=cost;side.operatingWei+=leg.operatingWei
  }else if(kind==='reverted'){
   ok(typeof row.buy==='boolean'&&!approval&&!out&&dw===0n&&du===0n,'REVERSION')
   sides[+row.buy].failedWei+=cost
  }else if(kind==='approve'){
   ok(!out&&!approval&&whype>=0n&&usdc>=batch&&!dw&&!du&&row.allowance===batch,'APPROVAL')
   approval=true;paid=cost
  }else if(kind==='batch'){
   ok(approval&&!out&&du===-batch&&dw>=floor&&row.allowance===0n,'BATCH')
   out=dw;approval=false;paid+=cost
  }else{
   ok(kind==='unwrap'&&!approval&&du===0n&&dw<0n&&-dw<=whype&&
      (out?-dw===out&&paid+cost<=recycle:cost<=unwrap),'UNWRAP')
   const side=sides[Number(out!==0n)]
   side.convertedWei-=dw;side.conversionGasWei+=cost+paid
   out=0n;paid=0n
  }
  native+=dn;whype+=dw;usdc+=du
  ok(native===row.native&&whype===row.whype&&usdc===row.usdc&&
   native>=0n&&whype>=0n&&usdc>=0n,'ASSET_MOVEMENT')
 }
 ok(i===orders.length&&i===legs.length&&!approval&&!out&&usdc<batch&&
  sides.every(x=>x.settlements&&x.convertedWei>0n),'CONVERSION_INCOMPLETE')
 let total=0n
 for(const x of sides){
  x.netWei=x.convertedWei-x.gasWei-x.failedWei-x.operatingWei-x.conversionGasWei
  total+=x.netWei
 }
 ok(total+sides[0].operatingWei+sides[1].operatingWei===native-opening,'NATIVE')
 return {sides,netWei:total,remainingUSDC:usdc,remainingWHYPE:whype,
    covered:sides.every(x=>x.netWei>=0n)&&native>=cap+recycle+unwrap&&total>0n}
}
module.exports={matched,conversion,evidence,journal,accountNonces}
