'use strict'
// Opt-in adapter for the one existing lane. No RPC for sending, no signer,
// no private secret, no automatic funding or automatic debit adjustments.
const {cap,settleCaps,unwrap,batch,net,recycle,check}=require('../live2311/cost-policy.cjs')
const {coverage}=require('../live2311/ledger2311a.cjs')
const Legacy=require('../live2311/executor2311a.cjs')
const Gas=require('../../vault/gas2311.cjs')
const c=require('../live239/release.json')
const Price=require('../live239/execution-price.cjs')
const ceil=(n,d)=>(n+d-1n)/d
const max=(a,b)=>a>b?a:b
const key='PROMMX_2312_SINGLE_LANE_1'
const active=env=>env.AUTHORIZED_2312===key
function sample(rows,buy){
 // A new personal adapter can cost more. Never discount a first use.
 const group=rows.filter(x=>x.kind==='settle'&&x.buy===buy&&x.confirmed===true).slice(-3)
 check(group.length===3&&new Set(group.map(v=>v.hash)).size===3,'HISTORY')
 const gas=group.map(x=>BigInt(x.gas)).reduce(max)
 check(gas>0n&&gas*115n<=settleCaps.capUnits*100n,'GAS_UNITS')
 return gas
}
function rate(ledger,rows,buy,price,ceiling=cap){
 check(typeof buy==='boolean'&&price>0n&&price<=settleCaps.capPrice,'GAS_PRICE')
 const units=sample(rows,buy),expected=BigInt(price)*BigInt(units)
 // Upper bounds are tested at admission and again against the actual
 // simulated transaction, never booked as a realized expense.
 const {stress}=coverage(ledger,buy,expected,ceiling)
 const conversions=rows.filter(x=>x.kind==='unwrap'&&x.confirmed)
 check(conversions.length>0,'UNWRAP_HISTORY')
 const conversion=BigInt(price)*BigInt(conversions.map(x=>BigInt(x.gas)).reduce(max))
 check(conversion>0n&&conversion<=unwrap,'UNWRAP_LIMIT')
 const normal=buy?ceil(expected*batch,net):expected+conversion
 const fee=max(normal,stress)
 check(fee<=BigInt(c.executorFeeCaps[+buy]),'FEE_CAP')
 if(buy&&ledger.usdc+fee>=batch)check(ledger.slots[1].cost+ceiling<=net,'BATCH_DEFICIT')
 return {units,price,expected,conversion:buy?0n:conversion,stress,fee,ceiling}
}
function table(ledger,rows,price){
 return [false,true].map(side=>rate(ledger,rows,side,price))
}
function fence(ledger,i,price,ceiling,fee){
 check(BigInt(i.nonce)>0n&&i.owner!==c.executor,'NO_PRIOR_TRADER')
 check(ledger.native>=cap+recycle+unwrap&&!ledger.approval&&!ledger.output,'NO_NATIVE_COVERAGE')
 check(fee===BigInt(i.executorFee)&&fee<=BigInt(c.executorFeeCaps[+i.buy]),'NEW_CONSENT_REQUIRED')
 check(price>0n&&price<=settleCaps.capPrice&&ceiling>0n&&ceiling<=cap,'GAS_CAP')
 const d=ledger.slots[+i.buy]
 const after=d.cost+ceiling
 check(i.buy?d.fees+fee>=ceil(after*batch,net):d.fees+fee>=after+unwrap,'DEFICIT')
 if(i.buy&&ledger.usdc+fee>=batch)check(after<=net,'BATCH_DEFICIT')
}
function validateOffer(grant,i,time){
 return grant?.policy===key&&i.owner!==c.executor&&BigInt(i.nonce)>0n&&
  grant.side===i.buy&&grant.fee===i.executorFee&&Number.isSafeInteger(grant.at)&&
  grant.at<=time&&time<grant.at+300000&&Number(i.expires)*1000>time&&
  BigInt(i.executorFee)>0n&&BigInt(i.executorFee)<=BigInt(c.executorFeeCaps[+i.buy])
}
function attach(deps){
 const {get,put,one,rpcs,net,time,enabled}=deps
 const {predict}=require('../../vault/intent239.cjs')
 const base=Legacy.attach(deps)
 const reserve=()=>{check(enabled(),'DISABLED');base.reserve()}
 const pending="stage IN ('QUEUED','PREPARING','PENDING','UNCERTAIN','INCLUDED')"
 function open(){
  return !!one("SELECT id FROM queue WHERE "+pending+" AND json_extract(packet,'$.policy2312.policy')=? LIMIT 1",key)
 }
 // A grant is installed atomically in the existing queue packet only after
 // verification. A separate price book cannot admit a packet on the old path.
 function queued(id){
  if(!enabled())return null
  const item=one('SELECT packet FROM queue WHERE id=? AND '+pending,id)
  return item?JSON.parse(item.packet).policy2312:null
 }
 const entry=(buy,fee)=>'2312/offer/'+Number(buy)+'/'+fee
 async function snapshot(){
  const head=await net.head(rpcs)
  const [ledger,prices]=await Promise.all([base.snapshot(head),Promise.all(rpcs.map(async r=>BigInt(await r.send('eth_gasPrice',[]))))])
  check(prices.length===2&&prices.every(n=>n>0n)&&rpcs[0]!==rpcs[1],'GAS_RPC')
  const price=max(head.base,prices.reduce(max))
  const rows=deps.recent().filter(x=>!x.recycle).map(x=>({...x,kind:'settle',confirmed:x.done===true}))
  for(const x of deps.expenses('withdraw')){
   const gas=get('aux2311a/'+x.hash)
   if(x.final&&x.kind==='withdraw'&&gas?.anchor===x.blockHash&&gas.cost===x.gasCost)
    rows.push({kind:'unwrap',confirmed:true,gas:gas.gas})
  }
  return {ledger,rows,price,head}
 }
 async function offer(legacy){
  reserve()
  const {ledger,rows,price}=await snapshot()
  const rates=table(ledger,rows,price)
  reserve()
  const at=time()
  Price.validate(legacy.frame,at)
  check(legacy.chain===c.chain&&legacy.router===c.router&&legacy.until>at+1500,'OFFER_WINDOW')
  const executorFees=rates.map(v=>String(v.fee))
  check(executorFees.every((v,k)=>BigInt(v)<BigInt(legacy.executorFees[k])),'NO_SAVING')
  rates.forEach((v,k)=>put(entry(!!k,executorFees[k]),{policy:key,side:!!k,fee:executorFees[k],at,price:String(price),units:String(v.units)}))
  return {...legacy,at,executorFees,units:rates.map(x=>String(x.units)),price:String(price)}
 }
 async function admit(i){
  reserve()
  const grant=get(entry(i.buy,i.executorFee))
  check(validateOffer(grant,i,time()),'FEE_POLICY')
  const {ledger,rows,price,head}=await snapshot()
  check(i.trader===predict(c.router,c.implementation,i.owner),'TRADER')
  const code=await net.paired(rpcs,r=>r.getCode(i.trader,head.number))
  check(code.toLowerCase()==='0x363d3d373d3d3d363d73'+c.implementation.slice(2).toLowerCase()+'5af43d82803e903d91602b57fd5bf3','NEW_TRADER')
  const current=rate(ledger,rows,i.buy,price)
  check(BigInt(i.executorFee)>=current.fee,'NEW_CONSENT_REQUIRED')
  fence(ledger,i,price,cap,BigInt(grant.fee))
  reserve()
  return {...grant,nonce:String(ledger.nonce)}
 }
 async function protect(i,frame,g,balance,id){
  const grant=queued(id)
  check(enabled()&&validateOffer(grant,i,time()),'FEE_POLICY')
  const {ledger,rows,price}=await snapshot()
  check(ledger.native===balance&&String(ledger.nonce)===grant.nonce,'STATE_CHANGED')
  Legacy.afterBuy(frame,i,time())
  const fresh=max(price,BigInt(g.price))
  // The stress test covers the full simulated envelope.
  // The estimate still sets the tx envelope. It is not revenue.
  const r=rate(ledger,rows,i.buy,fresh,BigInt(g.ceiling))
  check(BigInt(g.limit)<=settleCaps.capUnits&&BigInt(g.projected)<=BigInt(g.ceiling),'GAS_CAP')
  check(r.fee<=BigInt(i.executorFee),'NEW_CONSENT_REQUIRED')
  fence(ledger,i,fresh,BigInt(g.ceiling),BigInt(grant.fee))
  put('2312/meter/'+id,{grant,gas:g,at:time(),calibration:String(r.expected)})
 }
 async function meter(call,nonce,previous=null){
  check(enabled()&&call.from===c.executor&&call.to===c.router&&BigInt(call.value??0)===0n,'SCOPE')
  const g=await Gas.quote({chain:c.chain,tx:{...call,value:'0x0'},rpc:rpcs.map(r=>(m,p)=>r.send(m,p)),...settleCaps,capWei:cap,previous})
  check(!g.legacy,'GAS_FORMAT')
  if(previous)Gas.within(previous,g)
  const balances=await Promise.all(rpcs.map(async r=>{
   const [latest,pending,gas]=await Promise.all([r.getTransactionCount(c.executor,'latest'),r.getTransactionCount(c.executor,'pending'),r.getBalance(c.executor)])
   check(latest===nonce&&pending===nonce&&gas>=cap+recycle+unwrap,'NONCE_OR_FUNDS')
   return gas
  }))
  check(enabled()&&balances[0]===balances[1],'STATE_CHANGED')
  return g
 }
 return {enabled,reserve,offer,admit,queued,open,protect,meter,terms:Legacy.terms,validate:(grant,i)=>enabled()&&validateOffer(grant,i,time())}
}
module.exports={active,attach,rate,table,validateOffer,fence}
