'use strict'
const Depth=require('./depth237a.cjs')
const {model,valid}=require('./live-model.cjs')
const {display,dollars}=require('./dashboard.cjs')
const dash='—',qty=(x,dp=18,dec=5)=>x==null?dash:display(BigInt(x),dp,dec)
const unit=(x,label='HYPE',dp=18)=>x==null?dash:qty(x,dp)+' '+label
const usd=v=>v==null?dash:'$'+qty(v,18,6)
const date=t=>Number.isSafeInteger(t)?new Date(t).toISOString().replace('T',' ').slice(0,19)+' UTC':dash
const percent=(v,w)=>v==null||!w?'N/A':qty(BigInt(v)*10000n/BigInt(w),2)+'%'
const labels={PositionInvalidated:'Position invalidated',PositionWitnessed:'Witness observation',PositionReconciled:'Position reconciled'}
function rowsFor(x){
 const s=x.market,g=s?.state,r=x.risk,b=x.book
 const market={'Mark price':usd(x.mark),'Oracle price':usd(x.oracle),'Best bid / ask':usd(b?.bid)+' / '+usd(b?.ask),
  'Bid-ask spread':usd(b?.spread),'Funding rate':x.funding==null?dash:qty(x.funding*100n,18,7)+'%',
  'Bid / ask depth':b?qty(b.bidSize)+' / '+qty(b.askSize)+' HYPE':dash,
  'Mark vs oracle':x.gap==null?dash:qty(x.gap,2)+'%','Data quality':x.quality,
  'L1Read mark / oracle':usd(x.lmark)+' / '+usd(x.loracle),
  'L1Read vs Info':!x.freshL1||!x.freshInfo||x.sourceGap==null?'Unconfirmed':x.sourceGap?'Outside 1%':'Within 1%'}
 const account={'Current hedge':unit(x.position),'Open orders · HYPE':x.orders?.hype??dash,'Free margin':dollars(x.free,6),
  'L1Read position':x.freshL1?unit(x.external?.position):dash,'L1Read free margin':x.freshL1?dollars(x.external?.free==null?null:BigInt(x.external.free),6):dash,
  'Position / margin':x.matched==null?'Unconfirmed':x.matched?'Sources agree':'Sources differ'}
 const funds=s?{'WHYPE reserve':qty(s.base.reserves),'USDC reserve':qty(s.quote.reserves,6),'Pool value':dollars(x.nav,6),
  'Available WHYPE':qty(s.base.available),'Available USDC':qty(s.quote.available,6),
  'Committed WHYPE':qty(s.base.committed),'Committed USDC':qty(s.quote.committed,6),'Hedge reserve · USDC':qty(s.quote.hedge,6),
  'Deposit / withdrawal':s.paused?'Paused':'Treasury review','Base / quote fees':qty(s.base.fees)+' / '+qty(s.quote.fees,6),
  'Base utilization':percent(s.base.reserves-s.base.available,s.base.reserves),
  'Quote utilization':percent(s.quote.reserves-s.quote.available,s.quote.reserves)}:{}
 const inventory=r?{'Inventory':unit(r.held,'WHYPE'),'Target inventory':unit(r.target,'WHYPE'),'Inventory delta':unit(r.deviation),
  'Gross exposure':unit(r.gross),'Net exposure':unit(r.net),'Residual vs target':unit(r.residual),
  'Hedge ratio':r.held===0n?'N/A · no inventory':r.coverageInventoryBps==null?dash:qty(r.coverageInventoryBps,2)+'%',
  'Current hedge':unit(x.position),'Max swap':unit(s.cap,'WHYPE'),'Pool fee':s.fee==null?dash:qty(s.fee,2)+'%'}:{}
 const validUntil=g&&BigInt(g.positionAt)>0n?1000*Number(BigInt(g.positionAt)+BigInt(g.maxAge)):0
 const reconciliation=!g?dash:!validUntil?'Invalidated':g.marginFresh&&g.positionFresh&&validUntil>=Date.now()?'Valid at snapshot':'Expired'
 const limits=g?{'Min / max inventory':qty(g.minInventory)+' / '+qty(g.maxInventory),'Gross limit':unit(g.maxGrossExposure),
  'Skew limit':unit(g.maxSkew),'Daily volume / cap':qty(g.dailyVolume)+' / '+qty(g.dailyVolumeLimit),
  'Hedge volume / cap':qty(g.dailyUsed)+' / '+qty(g.dailyLimit),
  'Minimum margin':unit(g.minMargin,'USDC',6),'Position limit':unit(g.maxPosition),'Residual limit':unit(g.maxResidual),
  'Unfilled hedge':unit(g.pending),'Reconciliation':reconciliation,'Sequence / epoch':g.sequence+' / '+g.epoch,
  'Operator':BigInt(g.operator)===0n?'Revoked':g.operator,'Risk increase':s.historical||s.paused||g.riskBreach||g.marginDeficit||r.reasons.length||x.controls?.emergency||!x.matched||x.quality!=='Within 1% at read'?'Blocked':'Review required'}:{}
 const controls=x.controls?{'RPC breaker':x.controls.breaker||dash,'Emergency stop':x.controls.emergency?'Active':'Off',
  'Automation':x.controls.enabled?'Enabled':x.controls.dryRun?'Dry run':'Disabled'}:{}
 return {market,account,funds,inventory,limits,controls,reconciliation}
}
function show(x,c,tab,{put,$,element,metrics,dashboard,renderSeries}){
 const s=x.market,g=s?.state,b=x.book,a=x.archive
 const {market,account,funds,inventory,limits,controls,reconciliation}=rowsFor(x)
 dashboard.project(x,c)
 if(x.atomic&&$('readHint')){
  const n=x.controls?.el1
  put('readHint',n?'Elysium EL1Read · #'+n.block+' · HyperCore #'+n.height+' · '+date(+n.at)+' · Scheduled observation.':
   'EL1Read · No verified native snapshot. Market data uses Hyperliquid Info and external HyperEVM L1Read.')
 }
 $('summaryEmpty').hidden=true
 const state=s?s.paused?'Paused':'Open at snapshot':x.key==='mainnet'?(x.atomic?'V5 ledger check pending':'No verified V4 deployment'):'Pool unavailable'
 const src=s?(x.atomic&&!s.provider?.startsWith('V5')?'V5 · ':'')+(s.historical?'Snapshot · ':'')+s.provider+' · #'+s.height+' · '+date(s.stamp):c.name+' · '+state
 put('protocolSource',src)
 put('positionStatus',s?reconciliation+' · Exchange observations do not grant contract protection.':state)
 put('forgeView',s?JSON.stringify(s,(_,v)=>typeof v==='bigint'?v.toString():v,2):state)
 const exchange='Hyperliquid Info · HYPE #'+x.index+' · '+date(x.stamp)+' · '+x.quality
 const ext='HyperEVM L1Read · '+x.hyper+' · '+date(x.external?.time)+(x.freshL1?'':' · stale or missing')
 put('coreStatus',exchange+' · '+ext)
 const view=tab==='readTab'?{...funds,...inventory,...limits}:tab==='tradeTab'?{...market,...account,...inventory,...funds}:
  tab==='riskTab'?{...inventory,...account,...limits,...controls,...market}:tab==='eventsTab'?{'Reconciliation':reconciliation,...controls}:
  s?{...funds,...inventory,...market,...account}:market
 metrics('protocolMetrics',{Market:state,...view})
 if(s){
  const owners={}
  for(const [k,balance] of Object.entries(s.balances||{})){
   const label=k==='treasury'?'Treasury':'Dedicated'
   owners[label]=balance.owner
   owners[label+' · Elysium']=unit(balance.native)+' / '+unit(balance.base,'WHYPE')+' / '+unit(balance.quote,'USDC',6)
  }
  metrics('custodyBalances',{...funds,...owners,'Dedicated account':s.account,...account})
 }
 else put('custodyBalances',state+'. Wallet assets are shown separately.')
 metrics('coreMetrics',{...market,...account})
 const notes=$('protocolNotes')
 if(location.protocol==='https:'&&c.key==='testnet'&&['eventsTab','readTab'].includes(tab)){
  const page=tab==='eventsTab'?'activity':'liquidity'
  const link=element('a',notes,(x.atomic?'Open separate V4 ':'Open V5 ')+page+' ↗')
  link.href=(x.atomic?'/':'/?v5='+c.chain)+'#'+c.key+'/'+page
 }
 element('small',notes,exchange+' · '+ext)
 if(x.arb)element('small',notes,'ArbSys · ArbOS '+x.arb.version+' · '+x.arb.id+' · #'+x.arb.height)
 if(s)element('small',notes,'Pool reserves and dedicated margin are separate from your wallet. '+(s.paused?'Swaps, deposits and withdrawals are paused. ':'')+
  'Observed exposure includes fills only. No pending order counts as protection.')
 if(x.atomic&&['riskTab','readTab','tradeTab'].includes(tab)){
  const n=x.controls?.el1,d=x.controls?.margin
  if(n)element('small',notes,'Elysium EL1Read · #'+n.block+' · HyperCore #'+n.height+' · '+date(+n.at)+
   ' · Mark / oracle '+usd(n.mark)+' / '+usd(n.oracle)+' · '+qty(n.gapBps,2,2)+'% · Scheduled snapshot only.')
  else element('small',notes,'Native EL1Read unavailable at last check. Prices above use Hyperliquid Info and external HyperEVM L1Read.')
  if(d)element('small',notes,'Autonomous Margin Manager · '+date(+d.at)+' · Deficit '+unit(d.deficit,'USDC',6)+
   ' · Spot free '+unit(d.spot,'USDC',6)+' · Used / maintenance '+unit(d.used,'USDC',6)+' / '+unit(d.maintenance,'USDC',6)+
   ' · Hedge notional / minimum '+unit(d.notional,'USD',6)+' / '+unit(d.minimum,'USD',6)+
   ' · '+d.flags.join(' · ').replaceAll('_',' ').toLowerCase()+'. No fund transfer.')
 }
 if(g)element('small',notes,'Contract revision '+g.revision+' · dedicated account '+s.account+' · '+reconciliation+
  ' · '+g.maxAge+' s window. '+(g.marginDeficit?'Margin below minimum.':''))
 if(x.error||Object.keys(x.errors).length)element('small',notes,'Partial data · '+[x.error,...Object.keys(x.errors)].filter(Boolean).join(' · ')+'. Retrying automatically.')
 if(b&&tab==='tradeTab'){
  const table=element('table',$('protocolHistory')),head=table.createTHead().insertRow()
  for(const name of ['Bid USD','HYPE','Ask USD','HYPE'])element('th',head,name)
  const body=table.createTBody()
  for(let i=0;i<Math.max(b.bids.length,b.asks.length);i++){
   const tr=body.insertRow()
   for(const side of [b.bids,b.asks])for(const k of ['price','size'])tr.insertCell().textContent=qty(side[i]?.[k],18,6)
  }
  put('activityHeading','Hyperliquid order book · swap history')
 }
 if(a&&['homeTab','readTab','riskTab'].includes(tab)){
  const pool=[]
  for(const row of [...a.history].reverse()){
   const d=s&&require('./dashboard.cjs').snapshotRow(row,{unit:10n**18n,summary:s})
   const value=d?.nav??d?.indicative?.value
   if(value!=null)pool.push({height:row.height,value})
  }
  if(pool.length>1)renderSeries('Pool value · USDC',pool,6)
  if(x.atomic)element('small',notes,'V5 · '+a.history.length+' finalized snapshots · '+a.events.length+' recorded events · V4 reserves are held separately.')
  else element('small',notes,'D1 · '+a.history.length+' observations · '+a.events.length+' indexed events.')
 }
 if(!['tradeTab','riskTab','eventsTab'].includes(tab))return
 if(tab==='eventsTab'&&a?.cursors?.length)element('small',notes,'D1 · indexed through '+a.cursors.map(r=>'#'+r.height).join(' / ')+'.')
 const box=$('protocolHistory')
 const activity=tab==='eventsTab',pt=document.documentElement.lang==='pt-BR'
 if(activity)element('h3',box,pt?'Eventos públicos da rede':'Public network events')
 const table=element('table',box),header=table.createTHead().insertRow(),body=table.createTBody()
 const columns=activity?(pt?['Bloco','Evento','Transação','Data e detalhes','Estado','Valores','Taxa de rede']:['Block','Event','Transaction','Time and details','Status','Amounts','Network fee']):['Block','Event','Transaction','Details']
 for(const name of columns)element('th',header,name)
 for(const e of a?.events||[]){
  if(tab==='tradeTab'&&e.kind!=='Swap')continue
  if(!/^0x[a-f\d]{64}$/i.test(e.tx))continue
  let fields
  try{fields=JSON.parse(e.body)}catch{continue}
  const record=require('./activity237b.cjs').event(c,e.kind,fields,s?.finalized?.height,e.height,pt)
  if(!record)continue
  const tr=body.insertRow(),rotation=e.tx.toLowerCase()==='0x0295987e535f876fe420ae9babcbdecc314c627bf761d018a575ad4460b61356'
  tr.insertCell().textContent=e.height
  tr.insertCell().textContent=rotation&&e.kind==='Mandate'?'Witness rotation · Operator revoked':labels[e.kind]||e.kind
  const link=element('a',tr.insertCell(),e.tx.slice(0,12)+'…')
  link.href=(c.key==='testnet'?'https://testnet.elysium.kinetiq.xyz':c.key==='mainnet'?'https://elysium.kinetiq.xyz':c.explorer)+'/tx/'+e.tx
  link.title=e.tx
  const details=element('details',tr.insertCell())
  details.dataset.log=e.tx+'/'+e.idx
  if(activity)for(const val of [record.status,record.value,record.fee])tr.insertCell().textContent=val||dash
  element('summary',details,fields.utc||'View')
  element('pre',details,JSON.stringify({transaction:e.tx,blockHash:e.hash,log:e.idx,fields:fields.fields||fields},null,2))
 }
 if(!body.rows.length)element('p',box,'No indexed '+(tab==='tradeTab'?'swaps':'events')+' for this selection.')
 if(tab==='eventsTab'&&Array.isArray(x.controls?.cycles)){
  element('h3',box,'Monitor · read-only checks')
  const log=element('table',box)
  for(const r of x.controls.cycles){
   const tr=log.insertRow()
   for(const value of [date(r.at),r.stage,r.status,r.reason||dash])tr.insertCell().textContent=value
  }
 }
 const fills=$('fillHistory')
 element('h3',fills,'Hyperliquid fills')
 if(!x.fills||!valid(x.fills.end,Date.now()))element('p',fills,'Fill history unavailable.')
 else if(!x.fills.rows.length)element('p',fills,'No HYPE fills returned in the last 24h.')
 else{
  const activity=element('table',fills)
  for(const f of x.fills.rows.slice(0,50)){
   const row=activity.insertRow()
   for(const v of [date(f.time),f.side,f.sz+' HYPE',f.px+' USD',f.closedPnl+' USD realized'])row.insertCell().textContent=v
  }
 }
}
// One cancellable poll per selection. Never refresh or publish a manifest on the user's behalf.
function connect({read,changed,clock=Date.now,delay=setTimeout,cancel=clearTimeout}){
 let generation=0,controller,timer,expiry,c,latest,failures=0,pending
 function stop(){
  generation++;controller?.abort();pending=null;cancel(timer);cancel(expiry);latest=c=null;failures=0
 }
 function paint(){
  cancel(expiry)
  if(!latest||!c)return
  const value=model(latest,c,clock())
  changed(value)
  const times=[value.started,value.stamp,value.book?.time,value.accountTime,value.external?.time,value.orders?.at,value.fills?.end]
  const next=times.map(t=>t+15000-clock()).filter(t=>t>0)
  if(value.market&&!value.market.historical)next.push(value.market.stamp+30000-clock())
  if(next.length)expiry=delay(paint,Math.min(...next)+1)
 }
 function refresh(priority=false){
  if(!c||pending)return pending
  cancel(timer)
  const id=generation,sel=c
  controller=new AbortController()
  const signal=controller.signal
  pending=Promise.resolve().then(()=>signal.aborted?null:read(sel,signal,priority===true)).then(data=>{
   if(generation!==id)return
   model(data,sel,clock())
   data=Depth.retain(latest,data,clock())
   if(latest?.observed&&data.observed&&BigInt(data.observed.block.number)<BigInt(latest.observed.block.number))throw Error('Older block')
   if(latest?.tape?.context&&data.tape?.errors?.context&&!data.tape.context){
    // Keep the earlier mark with its actual observation time. The source error prevents execution credit.
    data={...data,tape:{...data.tape,context:latest.tape.context}}
   }
   latest=data
   failures=data.lastError==='OBSERVER_UNAVAILABLE'||data.tape?.errors?.book||data.tape?.errors?.context?failures+1:0
   paint()
  }).catch(()=>{
   if(generation!==id)return
   failures++
   if(latest){latest.lastError='SOURCE_UNAVAILABLE';paint()}else changed(null)
  }).finally(()=>{
   if(generation!==id)return
   pending=null;timer=delay(refresh,Depth.cadence(latest,clock(),failures))
  })
  return pending
 }
 function select(network){stop();c=network;return refresh()}
 return {select,refresh,stop}
}
module.exports={connect,show,rowsFor}
