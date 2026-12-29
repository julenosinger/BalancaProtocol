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
const key='PROMMX_2312A_SINGLE_LANE_1'
const active=env=>env.AUTHORIZED_2312A===key
function sample(rows,buy){
 // The legacy relay rounds estimate * 115 / 100 up. Check the inverse.
 // The submitted limit is not consumption. Map the raw estimate to paid
 // units using the highest observed utilization in each direction.
 const group=rows.filter(x=>x.kind==='settle'&&x.confirmed===true&&x.buy===buy)
   .sort((a,b)=>a.block-b.block||a.nonce-b.nonce).slice(-3)
 check(group.length===3&&new Set(group.map(x=>x.hash)).size===3,'HISTORY')
 const rowsUsed=group.map(x=>{
  const gas=BigInt(x.gas),limit=BigInt(x.limit),estimated=limit*100n/115n
  check(gas>0n&&gas<=limit&&limit<=settleCaps.capUnits&&
   ceil(estimated*115n,100n)===limit,'HISTORY_LIMITS')
  return {gas,estimated}
 })
 const peak=rowsUsed.map(x=>x.estimated).reduce(max)
 const used=rowsUsed.map(x=>x.gas).reduce(max)
 const utilization=rowsUsed.map(x=>ceil(x.gas*1000000n,x.estimated))
 const high=utilization.reduce(max),low=utilization.reduce((x,y)=>x<y?x:y)
 // Above a 1 percentage point spread fall back to the full estimate.
 // The 1% switch is a provisional, conservative policy parameter.
 const ratio=high-low>10000n?max(high,1000000n):high
 const normalized=n=>ceil(BigInt(n)*BigInt(ratio),1000000n)
 check(ceil(peak*115n,100n)<=settleCaps.capUnits,'GAS_UNITS')
 return {peak,used,ratio,normalized}
}
function rate(ledger,rows,buy,price,ceiling=cap,g=null){
 check(typeof buy==='boolean'&&price>0n&&price<=settleCaps.capPrice,'GAS_PRICE')
 const history=sample(rows,buy)
 let raw=history.peak,units=max(history.used,history.normalized(raw))
 if(g){
  const n=BigInt(g.estimate),limit=BigInt(g.limit),p=BigInt(g.price),m=BigInt(g.maxFee)
  check(g.chain===c.chain&&!g.legacy&&n>0n&&p>0n&&p<=m&&m<=settleCaps.capPrice&&
   p<=price&&limit===ceil(n*115n,100n)&&limit<=settleCaps.capUnits&&
   m*limit===ceiling&&BigInt(g.ceiling)===ceiling&&n*p===BigInt(g.projected),'GAS_CAP')
  raw=n
  units=history.normalized(n)
 }
 const expected=BigInt(units)*BigInt(price)
 const {stress}=coverage(ledger,buy,expected,ceiling)
 let conversion=0n
 if(!buy){
  const a=rows.filter(x=>x.kind==='unwrap'&&x.confirmed===true)
  check(a.length>0,'UNWRAP_HISTORY')
  conversion=BigInt(price)*BigInt(a.map(x=>BigInt(x.gas)).reduce(max))
  check(conversion>0n&&conversion<=unwrap,'UNWRAP_LIMIT')
 }
 const normal=buy?ceil(expected*batch,net):expected+conversion
 const fee=max(normal,stress)
 check(fee<=BigInt(c.executorFeeCaps[+buy]),'FEE_CAP')
 if(buy&&ledger.usdc+fee>=batch)check(ledger.slots[1].cost+ceiling<=net,'BATCH_DEFICIT')
 return {units,price,expected,conversion,stress,fee,ceiling,
  estimate:raw,rawProjection:g?BigInt(g.projected):BigInt(raw)*BigInt(price),utilizationPpm:history.ratio}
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
// An issuance record is evidence of the original price, never authority to
// admit. Only an independent LIVE grant can authorize first delivery.
function covers(grant,i){
 if(!grant||grant.policy!==key||grant.chain!==c.chain||grant.router!==c.router||
    grant.market!==c.amm||grant.side!==i.buy||grant.fee!==i.executorFee||
    !/^0x[a-f0-9]{64}$/.test(grant.anchor)||!Number.isSafeInteger(grant.at)||
    !Number.isSafeInteger(grant.from)||!Number.isSafeInteger(grant.until)||
    grant.from>grant.at||grant.at>=grant.until||grant.until>grant.from+12000)return false
 const signed=Number(i.validAfter)*1000
 return Number.isSafeInteger(signed)&&signed>=Math.floor(grant.from/1000)*1000&&signed<grant.until
}
function selectGrant(live,history,i,now){
 const ordered=[...live].sort((a,b)=>b.until-a.until||b.at-a.at)
 for(const row of ordered){
  if(row.digest!=null||row.origin!=null)continue
  if(validateOffer(row,i,now))return row
  if(!row.frame||row.frame.hash!==row.anchor||row.frame.at!==row.from||
     row.until>row.frame.until||row.until>Number(row.frame.feed.time)*1000+15000)continue
  const origin=history.find(x=>x.until<=row.at&&x.from<row.from&&covers(x,i)&&now<x.at+300000)
  if(!origin)continue
  const grant={...row,origin}
  if(!validateOffer(grant,i,now))continue
  const q=Price.quote(row.frame,i.buy,BigInt(i.size),now)
  check(q.fee<=BigInt(i.maxPoolFee)&&(i.buy?
   q.value+BigInt(i.executorFee)<=BigInt(i.maxIn):q.value>=BigInt(i.minOut)),'NEW_CONSENT_REQUIRED')
  return grant
 }
 return null
}
function validateOffer(grant,i,time){
 const bound=grant?.digest!=null
 if(!grant||grant.chain!==c.chain||grant.router!==c.router||grant.market!==c.amm||i.market!==c.amm||
  !Number.isSafeInteger(grant.until)||grant.until<=grant.at||grant.until>grant.at+12000||!/^0x[a-f0-9]{64}$/.test(grant.anchor))return false
 // Authorization is constrained by the actual chain timestamp (whole seconds).
 // Round down frame creation only to that second, never round up expiry.
 if(!Number.isSafeInteger(grant.from)||grant.from>grant.at||grant.until>grant.from+12000)return false
 const source=grant.origin??grant
 if(!covers(source,i))return false
 if(grant.origin!=null&&(
    source.until>grant.at||source.from>=grant.from||time>=source.at+300000||
    Number(i.validAfter)*1000>time||Number(i.expires)-Number(i.validAfter)>300||
    source.digest!=null||source.origin!=null))return false
 if(bound){
  if(grant.digest!==require('../../vault/intent239.cjs').encode(c,i).digest||
   !Number.isSafeInteger(grant.accepted)||grant.accepted<grant.at||grant.accepted>=grant.until||grant.accepted>time)return false
 }else if(time>=grant.until)return false
 return grant?.policy===key&&i.owner!==c.executor&&BigInt(i.nonce)>0n&&
  grant.side===i.buy&&grant.fee===i.executorFee&&Number.isSafeInteger(grant.at)&&
  grant.at<=time&&time<grant.at+300000&&Number(i.expires)*1000>time&&
  BigInt(i.executorFee)>0n&&BigInt(i.executorFee)<=BigInt(c.executorFeeCaps[+i.buy])
}
// One-shot handoff within a single offer. The private lane calls rememberHead
// only after its existing independent canonical read. Never use the hint for
// admission, receipt checks, gas simulation, signature or broadcast guards.
function discoveryHead(time){
 let recent=null
 function aligned(b,frame,now){
  if(!frame||!b||!Number.isSafeInteger(now)||!Number.isSafeInteger(frame.at)||
     now<frame.at||now-frame.at>1500||frame.until<=now+1500||
     b.number!==frame.height||b.hash!==frame.hash||typeof b.base!=='bigint'||b.base<=0n)return false
  // network.head supplies Unix seconds from the paired header.
  if(!Number.isSafeInteger(b.time)||b.time*1000>now+1500||now-b.time*1000>=15000)return false
  try{Price.validate(frame,now);return true}catch{return false}
 }
 function rememberHead(b,frame){
  const now=time()
  recent=aligned(b,frame,now)?{head:{...b},at:frame.at,until:frame.until,seen:now}:null
 }
 function take(frame){
  const now=time(),entry=recent
  recent=null
  return entry&&frame&&entry.at===frame.at&&entry.until===frame.until&&entry.seen<=now&&
   now-entry.seen<=1500&&aligned(entry.head,frame,now)?entry.head:null
 }
 return {rememberHead,take}
}
// Only the anonymous reserve calculation consumes this projection. The
// executor's ERC20 allowances and router intent nonce do not fund gas. Keep
// the native balance, both token balances, both tx nonces and canonical
// recheck on both providers. All financial checks still call net.balances.
async function discoveryBalances(net,rpcs,owner,b){
 check(owner===c.executor&&rpcs.length===2&&rpcs[0]!==rpcs[1],'GAS_RPC')
 const {erc}=require('../../vault/intent239.cjs')
 const data=erc.encodeFunctionData('balanceOf',[owner])
 return net.paired(rpcs,async r=>{
  const amounts=await Promise.all(c.tokens.map(async to=>{
   const raw=await r.call({to,data,blockTag:b.number})
   check(typeof raw==='string'&&/^0x[a-fA-F0-9]{64}$/.test(raw),'BAD_RPC')
   return [BigInt(raw)]
  }))
  const [gas,nonce,pending,height]=await Promise.all([r.getBalance(owner,b.number),
   r.getTransactionCount(owner,b.number),r.getTransactionCount(owner,'pending'),r.getBlock(b.number)])
  check(height?.hash===b.hash&&height.number===b.number&&height.timestamp===b.time,'STATE_CHANGED')
  check(typeof gas==='bigint'&&gas>=0n&&Number.isSafeInteger(nonce)&&nonce>=0&&
   Number.isSafeInteger(pending)&&pending>=0,'BAD_RPC')
  return {gas,amounts,nonce,pending}
 })
}
function attach(deps){
 const {get,put,one,rpcs,net,time,enabled}=deps
 const {predict}=require('../../vault/intent239.cjs')
 const base=Legacy.attach(deps)
 const reserve=()=>{check(enabled(),'DISABLED');base.reserve()}
 const pending="stage IN ('QUEUED','PREPARING','PENDING','UNCERTAIN','INCLUDED')"
 function open(){
  return !!one("SELECT id FROM queue WHERE "+pending+" AND json_extract(packet,'$.policy2312a.policy')=? LIMIT 1",key)
 }
 // A grant is installed atomically in the existing queue packet only after
 // verification. A separate price book cannot admit a packet on the old path.
 function queued(id){
  // Already admitted rows retain their economic identity even while draining.
  const item=one('SELECT packet FROM queue WHERE id=? AND '+pending,id)
  return item?JSON.parse(item.packet).policy2312a:null
 }
 // A frame is immutable. Keep overlapping offers, drop only expired rows.
 // Bind admission to the frame that covered the signed state timestamp.
 const entry=buy=>'2312a/offer/'+c.chain+'/'+c.router+'/'+Number(buy)
 const issuance=buy=>'2312a/issued/'+c.chain+'/'+c.router+'/'+Number(buy)
 function validBook(buy,at){
  return (get(entry(buy))||[]).filter(x=>x.until>at)
 }
 const hints=discoveryHead(time)
 async function snapshot(warm=false,frame=null){
  check(rpcs.length===2&&rpcs[0]!==rpcs[1],'GAS_RPC')
  const swaps=deps.recent().map(x=>({...x})),extra={batch:deps.expenses('batch'),withdraw:deps.expenses('withdraw')}
  const rows=swaps.filter(x=>!x.recycle).map(x=>({...x,kind:'settle',confirmed:x.done===true})).sort((a,b)=>a.block-b.block)
  for(const buy of [false,true]){
   for(const x of rows.filter(x=>x.buy===buy).slice(-3)){
    check(x.confirmed&&/^0x[a-f0-9]{64}$/.test(x.blockHash)&&/^0x[a-f0-9]{64}$/.test(x.hash),'HISTORY')
    const k='2312a/limit/'+x.hash
    let rec=get(k)
    if(!rec||rec.anchor!==x.blockHash){
     check(warm,'HISTORY_CHANGED')
     const limit=await net.paired(rpcs,async r=>{
      const t=await r.getTransaction(x.hash)
      check(t?.hash===x.hash&&t.blockHash===x.blockHash&&t.blockNumber===x.block&&
       t.chainId===BigInt(c.chain)&&t.from===c.executor&&t.to===c.router&&t.value===0n,'HISTORY_TX')
      return String(t.gasLimit)
     })
     rec={anchor:x.blockHash,limit}
     put(k,rec)
    }
    x.limit=rec.limit
   }
  }
  const aligned=warm&&hints.take(frame)
  const head=aligned||await net.head(rpcs)
  const reads=aligned?{...net,balances:(rs,owner,b)=>discoveryBalances(net,rs,owner,b)}:net
  const view=Legacy.attach({...deps,net:reads,recent:()=>swaps,expenses:k=>extra[k]})
  const [ledger,prices]=await Promise.all([view.snapshot(head),Promise.all(rpcs.map(async r=>BigInt(await r.send('eth_gasPrice',[]))))])
  check(prices.every(p=>p>0n),'GAS_RPC')
  for(const x of extra.withdraw){
   const a=get('aux2311a/'+x.hash)
   check(x.final===true&&x.kind==='withdraw'&&a?.anchor===x.blockHash&&a.cost===x.gasCost,'AUX_RECEIPT')
   rows.push({...x,kind:'unwrap',confirmed:true,gas:a.gas})
  }
  return {ledger,rows,head,price:max(head.base,prices.reduce(max))}
 }
 async function offer(legacy){
  reserve()
  const {ledger,rows,price}=await snapshot(true,legacy.frame)
  const rates=table(ledger,rows,price)
  reserve()
  const at=time()
  Price.validate(legacy.frame,at)
  check(legacy.chain===c.chain&&legacy.router===c.router&&legacy.until>at+1500&&legacy.until<=legacy.frame.until&&legacy.frame.at<=at,'OFFER_WINDOW')
  const executorFees=rates.map(v=>String(v.fee))
  check(executorFees.every((v,k)=>BigInt(v)<BigInt(legacy.executorFees[k])),'NO_SAVING')
  const books=rates.map((v,k)=>{
   const list=validBook(!!k,at)
   const row={policy:key,side:!!k,fee:executorFees[k],at,until:legacy.until,from:legacy.frame.at,chain:c.chain,router:c.router,
    market:c.amm,anchor:legacy.frame.hash,price:String(price),units:String(v.units)}
   check(list.length<24,'BUSY')
   row.until=Math.min(row.until,Number(legacy.frame.feed.time)*1000+15000)
   check(row.until>at,'OFFER_WINDOW')
   return [...list,{...row,frame:legacy.frame}]
  })
  books.forEach((book,k)=>{
   const {frame,...issued}=book[book.length-1]
   const prior=get(issuance(!!k))||[]
   // Bounded anonymous provenance only, no packet, owner or signature.
   put(issuance(!!k),[issued,...prior.filter(x=>at<x.at+300000)].slice(0,640))
   put(entry(!!k),book)
  })
  return {...legacy,until:Math.min(legacy.until,Number(legacy.frame.feed.time)*1000+15000),renewal:1,policy:"2312A",at,executorFees,gasEstimateWei:rates.map(x=>String(x.expected)),units:rates.map(x=>String(x.units)),price:String(price)}
 }
 async function admit(i){
  reserve()
  const start=time()
  const chosen=selectGrant(validBook(i.buy,start),get(issuance(i.buy))||[],i,start)
  check(chosen,'FEE_POLICY')
  const {frame,...grant}=chosen
  check(validateOffer(grant,i,time()),'FEE_POLICY')
  const {ledger,rows,price,head}=await snapshot()
  check(i.trader===predict(c.router,c.implementation,i.owner),'TRADER')
  const code=await net.paired(rpcs,async r=>{
   const [runtime,b,n]=await Promise.all([r.getCode(i.trader,head.number),r.getBlock(head.number),r.call({
    to:c.router,data:require('../../vault/intent239.cjs').iface.encodeFunctionData('nonces',[i.owner]),blockTag:head.number})])
   check(b?.hash===head.hash&&/^0x[0-9a-f]{64}$/i.test(n)&&BigInt(n)===BigInt(i.nonce),'NONCE_CHANGED')
   return runtime
  })
  check(code.toLowerCase()==='0x363d3d373d3d3d363d73'+c.implementation.slice(2).toLowerCase()+'5af43d82803e903d91602b57fd5bf3','NEW_TRADER')
  const current=rate(ledger,rows,i.buy,price)
  check(BigInt(i.executorFee)>=current.fee,'NEW_CONSENT_REQUIRED')
  fence(ledger,i,price,cap,BigInt(grant.fee))
  reserve()
  const accepted=time()
  check(validateOffer(grant,i,accepted),'OFFER_WINDOW')
  return {...grant,accepted,digest:require('../../vault/intent239.cjs').encode(c,i).digest,nonce:String(ledger.nonce)}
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
  const r=rate(ledger,rows,i.buy,fresh,BigInt(g.ceiling),g)
  check(BigInt(g.limit)<=settleCaps.capUnits&&BigInt(g.projected)<=BigInt(g.ceiling),'GAS_CAP')
  check(r.fee<=BigInt(i.executorFee),'NEW_CONSENT_REQUIRED')
  fence(ledger,i,fresh,BigInt(g.ceiling),BigInt(grant.fee))
  put('2312a/meter/'+id,{grant,gas:g,at:time(),calibration:String(r.expected)})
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
 return {rememberHead:hints.rememberHead,enabled,reserve,offer,admit,queued,open,protect,meter,terms:Legacy.terms,validate:(grant,i)=>enabled()&&validateOffer(grant,i,time())}
}
module.exports={active,attach,discoveryHead,discoveryBalances,rate,table,validateOffer,selectGrant,fence,...require('./reliability.cjs')}
