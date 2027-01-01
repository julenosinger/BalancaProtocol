'use strict'
// This is a server-side review service. Its only browser-facing methods take
// a direction and decimal strings. All providers, inputs, reserve records,
// account identity and role bindings come from the pinned installation.
const E=require('../../../vault/node_modules/ethers')
const {isDeepStrictEqual:same}=require('node:util')
const {identity,route}=require('../client.cjs')
const {mainnet}=require('../mainnet.cjs')
const {snapshot,reconcile}=require('../segregation.cjs')
const {propose,standardRate}=require('../startup.cjs')
const {adapter}=require('../adapter.cjs')
const poolState=require('./pool-state.cjs')
const {conservation}=require('./economy-ledger.cjs')
const {assess,burden}=require('./economy-margin.cjs')
const {matched,conversion:converted,evidence,journal}=require('./economy-settlement.cjs')
const {history:receipts,dedicated}=require('./economy-receipts.cjs')
const {tokensHash}=require('../../live239/release.json')
const ok=(v,k)=>{if(!v)throw Error(k)}
const pair=async(sources,fn)=>{
 const [a,b]=await Promise.all(sources.map(fn))
 ok(a!==b&&same(a,b),'STATE_CHANGED')
 return a
}
function checkFee(cfg,state,t,plan,header,now){
 const buy=t.message.buy
 const q=propose(cfg,state,buy,header,now)
 if(q.mode==='STARTUP_MAXIMUM'){
  // Keep the fee exactly as reviewed. The post-consent gas comparison is
  // still required. A ceiling is neither a charge nor an approved order.
  ok(q.fee===BigInt(t.message.executorFee)&&q.nonce===state.nonce&&q.market===cfg.market,'GAS_REVIEW')
  return {mode:q.mode,ceiling:q.ceiling,expected:null}
 }
 const g=plan.gas,offer=plan.quote
 ok(q.mode==='Price2312A'&&g&&offer&&g.hash===header.hash&&BigInt(g.block)===header.block&&
   BigInt(g.maxFee)===header.maxFee&&BigInt(g.price)>0n&&BigInt(g.price)<=header.maxFee&&
   offer.chain===cfg.chain&&offer.market===cfg.market&&offer.digest===t.digest,'GAS_REVIEW')
 const {estimate}=standardRate(cfg,state,t,offer,g,now)
 return {mode:q.mode,ceiling:estimate.ceiling,expected:estimate.expected}
}
function scope(config,sources){
 ok(config.mode==='SIGNED'&&config.chain===99901&&sources.length===2&&
  sources.every(x=>x.rpc&&x.origin&&x.origin===x.origin.trim())&&
  sources[0].rpc!==sources[1].rpc&&sources[0].origin.toLowerCase()!==sources[1].origin.toLowerCase(),'ECONOMIC_SCOPE')
 return identity(config)
}
function economy({config,abi,sources,inputs,plan,proofs,readExecutor,session,store,info,history,readSet,lpArchives,openingArchives,protectionArchives,clock=Date.now}){
 const cfg=structuredClone(config),routes=sources.map(({rpc,origin})=>({rpc,origin}))
 const key=scope(cfg,routes)
 const deskOpening=structuredClone(openingArchives),protection=structuredClone(protectionArchives)
 const clients=routes.map(({rpc})=>route(cfg,rpc,abi))
 const checkSession=async()=>{
  ok(await session()===key,'Session changed')
 }
 const account=poolState.holder(routes,clients,cfg,abi,clock)
 let displayed
 const visibleState=block=>{
  ok(displayed&&displayed.block===block,'LP_ANCHOR')
  return displayed
 }
 const tickets=new WeakMap(),details=new WeakMap(),scopes=new WeakMap()
 // Bound ReaderSet2312A only. No direct RPC fallback on refusal or outage.
 const headers=require('./fee-buffer.cjs').buffer(readSet,checkSession,clock,
  require('../../live2311/cost-policy.cjs').settleCaps.capPrice)
 const fees=headers.read
 const client={key,snapshot:account,async review(p){
  if(p.kind==='exit'){
   // No fee service, hedge, executor, book, oracle, candle or pause gate.
   // The original route verifies balances, code and a simulation of exit.
   const pin=await poolState.height(routes,clock)
   const t=await pair(clients,c=>c.review(p,pin.height))
   ok(t.s.block===pin.hash,'FORK')
   assess(t,p)
   details.set(t,'wallet gas not charged here · Proportional redemption checked')
   return t
  }
  const admission=tickets.get(p)
  ok(admission,'UNVERIFIED')
  tickets.delete(p)
  const {review,header,start}=await admission.consume()
  const t=review.ticket,s=t.s
  const economics=assess(t,p)
  // Signed DynamicMarket only. Never substitute this path for an existing
  // V5 intent or adjust the reviewed executor fee to clear a book veto.
  if(p.kind==='swap')ok(economics.bookSurplusBps>=0n&&economics.hedgedCushionExFeeUSDC>=0n,
    'DYNAMIC_REPLACEMENT_SHORTFALL')
  let buffer='',indemnity
  if(p.kind==='swap'){
   if(cfg.inventoryMode==='PREFUNDED_CLOSED_INVENTORY'){
    dedicated(cfg)
    const x=require('./inventory-cycle.cjs').reviewedBridge(cfg,p.f,s.x,
     s.x+(t.message.buy?-p.f.pricedSize:p.f.pricedSize),deskOpening,protection)
    indemnity=x.limit
    buffer=' · Additional spot needed to restore buffer '+E.formatUnits(x.spotToReplenishWHYPE,18)+
     ' WHYPE · Excess for separate hedge review '+E.formatUnits(x.additionalShortForReviewWHYPE,18)+' WHYPE'
   }else{
    // Without an explicitly pre-funded desk, do not project a sub-lot fill.
    const step=BigInt(cfg.hedgeStepWHYPE),minimum=BigInt(cfg.hedgeMinimumUSDC)
    ok(cfg.inventoryMode===undefined&&step>0n&&step<=10n**18n&&/^10*$/.test(String(step))&&
     minimum>0n&&p.f.pricedSize%step===0n&&p.f.pricedSize*p.f.bid>=minimum*10n**18n&&
     p.f.infoPosition===-s.x,'PREFUNDED_INVENTORY_REQUIRED')
   }
  }
  const [ledger,rows]=await Promise.all([
   readExecutor({market:cfg.market,account:cfg.executor,height:s.at.blockTag,anchor:s.block}),
   Promise.all(routes.map(x=>snapshot(x.rpc,cfg,s)))
  ])
  const state=structuredClone(ledger),now=clock()
  const r=reconcile(cfg,review,p.f,state,rows,start,now)
  if(p.kind==='join'){
   const v=require('./inventory-cycle.cjs').protectedJoin(cfg,p.f,t,protection)
   buffer=' · Total operator cash required '+E.formatUnits(v.needed,6)+' USDC including separate backing '+E.formatUnits(v.backing,6)+' USDC'
  }
  const fee=p.kind==='swap'?checkFee(cfg,state,t,p,header,now):null
  const until=Math.min(Number(p.f.validUntil)*1000,Number(t.deadline)*1000,
   Number(s.now)*1000+15000,fee?Math.min(header.at,state.at)+15000:Infinity)
  ok(Number.isSafeInteger(until)&&until>clock()+500,'Expired evidence')
  const bound=fee&&cfg.inventoryMode==='PREFUNDED_CLOSED_INVENTORY'?
   require('./signed-maximum.cjs').ceiling(t,p.f,fee,indemnity):null
  scopes.set(t,{until,bound})
  const sensitivity=fee?' · Conditional replacement cushion ex LP fee '+
   E.formatUnits(economics.hedgedCushionExFeeUSDC,6)+' USDC · External limit headroom '+
   E.formatUnits(economics.bookHeadroomUSDC,6)+' USDC · Unhedged band delta '+
   E.formatUnits(economics.unhedgedBandDeltaUSDC,6)+' USDC · No confirmed hedge':' · Both reserve ratios protected'
  const desc=fee?'ceiling '+E.formatUnits(fee.ceiling,18)+' HYPE · '+fee.mode:'wallet estimate required'
  details.set(t,desc+' · Segregated margin '+E.formatUnits(r.margin,6)+' USDC · Required '+
   E.formatUnits(r.needed,6)+' USDC · Peak exposure '+E.formatUnits(r.peak,18)+' WHYPE'+sensitivity+buffer)
  return t
 }}
 const getPlan=async(kind,buy,size,cash)=>{
  // Redeem without consulting the trading planner, including during pauses.
  if(kind==='exit')return {kind,shares:size,deadline:BigInt(Math.floor(clock()/1000))+90n}
  const {prepare,planWithFees}=require('./prepared-review.cjs')
  const {draft,header}=await planWithFees(plan,kind,buy,size,cash,fees)
  const admission=await prepare({
   service:mainnet(cfg,abi,routes),inputs,clock,draft,proofs,checkSession,kind,buy,size,cash,fees:()=>header})
  tickets.set(admission.plan,admission)
  return admission.plan
 }
 const ui=adapter({config:cfg,client,plan:getPlan,session,store,clock,
  label:'Read only · PMX-LP',info:info|| (async()=>null),history:history|| (async()=>''),
  reviewed:t=>scopes.get(t),estimate:async ticket=>{const text=details.get(ticket);ok(text,'UNVERIFIED');return text}})
 const hints=new Map()
 async function reviewed(direction,amount,cash='',maxOnly=false){
  ok(['buy','sell','join','exit'].includes(direction)&&typeof amount==='string'&&
   typeof cash==='string'&&amount.length<=80&&cash.length<=80,'REQUEST')
  hints.clear()
  const v=await ui.review(direction,amount,cash)
  await checkSession()
  const until=Math.min(v.until,v.scope?.until??v.until)
  ok(Number.isSafeInteger(until)&&until>clock()+500,'Expired review')
  const bound=v.scope?.bound
  if(maxOnly)ok(bound?.attained,'MAX_UNPROVEN')
  if(bound)hints.set(direction,{amount,until,candidate:E.formatUnits(bound.candidate,18)})
  const summary=v.summary+(bound?.attained?' · Maximum verified for this snapshot only':'')
  return Object.freeze({until,summary,action:'Read only',readOnly:true,submissionEnabled:false})
 }
 const binding=Object.freeze({chain:cfg.chain,pool:cfg.pool,market:cfg.market,codeHash:cfg.codeHash,owner:cfg.owner})
 return Object.freeze({chain:cfg.chain,binding,label:ui.label,readOnly:true,submissionEnabled:false,
  ...(readSet?{prepareFees:headers.prepare}:{}),
  // Opt-in historical path. Never delay a quote, balance or redemption.
  async lpStatement(expectedBlock){
   await checkSession()
   ok(Array.isArray(lpArchives)&&lpArchives.length===2&&lpArchives[0].read!==lpArchives[1].read&&
    lpArchives.every((x,i)=>x.origin===routes[i].origin),'LP_HISTORY')
   const s=expectedBlock===undefined?await account():visibleState(expectedBlock)
   const logs=await pair(lpArchives,async x=>x.read({chain:99901,pool:cfg.pool,block:s.block,height:s.at.blockTag}))
   const v=require('./lp-ledger.cjs').ledger(cfg,abi,s,logs)
   ok(v.tradingEnabled===s.trading,'LP_TRADING')
   await checkSession()
   return Object.freeze(v)
  },
  async state(){
   await checkSession()
   const state=await account()
   const v=poolState.position(state)
   await checkSession()
   if(!displayed||displayed.at.blockTag<=state.at.blockTag)displayed=state
   ok(displayed.block===state.block,'LP_ANCHOR')
   return v
  },
  async activity(block){
   ok(E.isHexString(block,32),'LP_ANCHOR')
   return poolState.statement(await this.lpStatement(block))
  },
  async risk(block){
   await checkSession()
   const s=visibleState(block)
   ok(typeof info==='function','HEDGE_UNVERIFIED')
   const v=await info(s)
   await checkSession()
   const now=clock()
   ok(visibleState(block)===s&&BigInt(now)>=s.now*1000n&&BigInt(now)-s.now*1000n<15000n&&v?.chain===99901&&v.market===cfg.market&&v.anchor===s.block&&v.revision===s.rev&&
    v.mandate===cfg.mandate&&v.hedgeAccount===cfg.hedge&&v.reconciled===true&&v.pending===false&&
    Number.isSafeInteger(v.observed)&&v.observed<=now&&Number.isSafeInteger(v.until)&&
    v.until>now&&v.until-v.observed<=cfg.maxAge*1000&&typeof v.position==='bigint'&&
    typeof v.margin==='bigint'&&v.margin>=0n&&typeof v.required==='bigint'&&v.required>0n,'HEDGE_UNVERIFIED')
   const net=s.x+v.position
   return {block,until:Math.min(v.until,Number(s.now)*1000+15000),text:'Observed net exposure '+E.formatUnits(net,18)+' WHYPE · Segregated margin '+
    E.formatUnits(v.margin,6)+' USDC / required '+E.formatUnits(v.required,6)+' USDC'+
    (v.margin<v.required?' · Shortfall':'')+' · Observation only'}
  },
  review:(direction,amount,cash)=>reviewed(direction,amount,cash),
  ...(cfg.inventoryMode==='PREFUNDED_CLOSED_INVENTORY'?{async maximum(direction,amount){
   ok(['buy','sell'].includes(direction)&&typeof amount==='string'&&amount.length<=80,'REQUEST')
   await checkSession()
   const fresh=()=>hints.get(direction)?.amount===amount&&hints.get(direction).until>clock()+500
   if(amount===''&&typeof plan?.initialSize==='function'){
    // A market-derived starting size is a hint only, never an order.
    const seed=await plan.initialSize(direction)
    ok(typeof seed==='bigint'&&seed>0n&&seed<(1n<<128n),'MAX_UNPROVEN')
    amount=E.formatUnits(seed,18)
   }
   if(!fresh())await reviewed(direction,amount)
   ok(fresh(),'MAX_UNPROVEN')
   const size=hints.get(direction).candidate
   // No old proof, mandate, balance or price is reused for the new amount.
   const next=await reviewed(direction,size,'',true)
   return Object.freeze({...next,amount:size})
  }}:{})})
}
// Reconcile a completed, isolated transition without touching the receipt
// journal. Both pinned providers must observe the original finalized record
// and the same balances at the original review and settlement heights.
async function finalized({config,abi,sources,ticket,plan,record,hash}){
 const cfg=structuredClone(config),key=scope(cfg,sources)
 ok(ticket.s.key===key&&record.kind===ticket.kind&&['join','swap','exit'].includes(ticket.kind)&&
   (!record.hash||record.hash===hash)&&hash!==E.ZeroHash&&E.isHexString(hash,32),'RECORD')
 const iface=new E.Interface(abi)
 const value=await pair(sources,async({rpc,origin})=>{
  const original=await route(cfg,rpc,abi).inspect(ticket,record,hash,origin)
  const {source,...proof}=original
  const raw=await rpc.send('eth_getTransactionReceipt',[hash])
  const h=Number(BigInt(raw.blockNumber))
  ok(raw.transactionHash===hash&&raw.blockHash===proof.block&&Number.isSafeInteger(h)&&h>ticket.s.at.blockTag,'RECEIPT')
  const pinned=async(height,block)=>{
   const tag=E.toQuantity(height)
   const header=await rpc.send('eth_getBlockByNumber',[tag,false])
   ok(header.hash===block&&BigInt(header.number)===BigInt(height)&&
    E.keccak256(await rpc.send('eth_getCode',[cfg.pool,tag]))===cfg.codeHash,'FORK')
   const data=iface.encodeFunctionData('accountState',[cfg.owner])
   const result=await rpc.send('eth_call',[{to:cfg.pool,data},tag])
   const [s]=iface.decodeFunctionResult('accountState',result)
   ok(iface.encodeFunctionResult('accountState',[s])===result&&s[0]===cfg.market&&s[1]===cfg.base&&s[2]===cfg.usd,'IDENTITY')
   const point={key,at:{blockTag:height},block,now:BigInt(header.timestamp),base:s[1],usd:s[2],x:s[3],y:s[4],
    supply:s[5],shares:s[6],fee:s[7],rev:s[8],capital:s[9],nonce:s[10],paused:s[11],a:s[12],b:s[13],aa:s[14],ab:s[15]}
   const balance=await snapshot(rpc,cfg,point)
   ok(same(balance.hashes,tokensHash)&&balance.lp.every(n=>n===0n),'SEGREGATION')
   return {point,balance}
  }
  const before=await pinned(ticket.s.at.blockTag,ticket.s.block)
  ok(same(before.point,ticket.s),'REVIEW')
  const after=await pinned(h,proof.block)
  const delta=conservation(ticket,plan,after.point,before.balance.amounts,after.balance.amounts)
  ok(proof.revision===after.point.rev&&proof.cost>0n&&proof.gas>0n,'RECEIPT')
  return {delta,proof,before,after}
 })
 const economics=assess(ticket,plan)
 const conversion=ticket.kind==='swap'?burden(ticket.message.buy,BigInt(ticket.message.executorFee),value.proof.cost):null
 return Object.freeze({economics,conversion,kind:value.delta.kind,block:value.proof.block,hash,gas:value.proof.gas,cost:value.proof.cost,
  executorWHYPE:value.delta.executorW,executorUSDC:value.delta.executorU,poolFee:value.delta.poolFee,
  shares:value.delta.lp,submissionEnabled:false,certified:false})
}
// Private read-only historical interface. The host supplies the reviewed
// pins separately from the two archive payloads. All mutable inputs must
// be snapshotted before the first asynchronous provider call.
async function reconcileCycle({config,abi,sources,orders,archives,coverageArchives,inventoryArchives,openingArchives,protectionArchives}){
 const settlement=coverageArchives===undefined?null:structuredClone(coverageArchives)
 const cfg=structuredClone(config),routes=sources.map(({rpc,origin})=>({rpc,origin}))
 scope(cfg,routes)
 dedicated(cfg)
 const prefunded=cfg.inventoryMode==='PREFUNDED_CLOSED_INVENTORY'
 ok((cfg.inventoryMode===undefined||prefunded)&&prefunded===(inventoryArchives!==undefined)&&
  prefunded===(openingArchives!==undefined)&&prefunded===(cfg.openingPins!==undefined)&&
  prefunded===(cfg.inventoryPins!==undefined)&&(!prefunded||protectionArchives!==undefined),'INVENTORY_MODE')
 const statement=evidence(cfg.cyclePins,archives)
 journal(statement,cfg)
 let opening,prior
 if(prefunded){
  ok(Array.isArray(cfg.inventoryPins)&&cfg.inventoryPins.every(x=>!cfg.cyclePins.includes(x)&&
    !cfg.coveragePins?.includes(x)),'INVENTORY_PINS')
  opening=evidence(cfg.inventoryPins,inventoryArchives)
  prior=require('./inventory-cycle.cjs').sameOpening(cfg,openingArchives,opening)
  ok(opening.chain===99901&&opening.closingAnchor===statement.closingAnchor&&
    opening.hedgeChain===999&&opening.asset===159,'INVENTORY_SCOPE')
 }
 ok(Array.isArray(orders)&&orders.length===statement.fills.length,'CYCLE_SIZE')
 const items=orders.map(({ticket,plan,record,hash},i)=>{
  ok(ticket?.kind==='swap'&&ticket.message.executor===cfg.executor&&ticket.message.owner===cfg.owner&&
    hash===statement.fills[i].hash&&record.hash===hash,'ORDER_SCOPE')
  // ethers.Result is a Proxy. Retain all named fields prior to cloning.
  const plain=x=>x?.toObject?x.toObject():x
  return structuredClone({hash,record,ticket:{...ticket,q:plain(ticket.q)},
   plan:{kind:plan.kind,f:plain(plan.f),order:plain(plan.order),sig:Array.from(plan.sig)}})
 })
 if(prefunded)for(const {plan:{f},ticket:t} of items){
  require('./inventory-cycle.cjs').validateBridge(cfg,f,t.s.x,t.s.x+(t.message.buy?-f.pricedSize:f.pricedSize),prior,protectionArchives)
 }
 const api=new E.Interface(abi).fragments
 await mainnet(cfg,api,routes).identity(true)
 const verified=[]
 for(const item of items){
  const proof=await finalized({config:cfg,abi:api,sources:routes,...item})
  verified.push({...item,...proof})
 }
 const rows=await pair(routes,({rpc})=>receipts(rpc,cfg,api,statement,verified))
 const times=rows.filter(x=>x.kind==='settle')
 const trades=verified.map((v,i)=>({...v,at:times[i].at}))
 const inventory=prefunded?require('./inventory-cycle.cjs').closedInventory(trades,statement.fills,opening,cfg):
  matched(trades,statement.fills)
 const executor=converted(rows,trades,inventory.legs,cfg.openingNative,cfg.firstNonce)
 const close=require('./coverage-close.cjs')
 const capital=close.resources(rows,trades,statement.fills)
 if(prefunded){
  capital.prefundedExposureUSDC=inventory.peakRequiredUSDC
  capital.stressedHedgeCashUSDC+=inventory.peakResidualUSDC
  if(capital.stressedHedgeCashUSDC<inventory.peakRequiredUSDC)
   capital.stressedHedgeCashUSDC=inventory.peakRequiredUSDC
 }
 const compensation=settlement===null?null:await close.audit(cfg,routes,rows,statement,inventory,executor,settlement,capital)
 return Object.freeze({scope:prefunded?'HISTORICAL_CLOSED_INVENTORY':'HISTORICAL_MATCHED_CYCLES',inventory,executor,capital,compensation,
  inventoryAndGasCovered:inventory.covered&&executor.covered,
  cycleCostsCovered:inventory.covered&&executor.covered&&compensation!==null,anchor:statement.closingAnchor,
  submissionEnabled:false,certified:false,executable:false,offers:0,liveCredit:0})
}
module.exports={economy,finalized,reconcileCycle}
