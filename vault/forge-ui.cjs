// Rebuild with node vault/bundle-reader.cjs. All contract data originates in a pinned build.
const {verify,inspect,prepare}=require('./manifest.cjs')
const Recovery=require('./recovery.cjs')
const R=require('./reconciliation.cjs')
const Position=require('./positions.cjs')
const prior=require('./forge-v3.json')
const current=require('./forge-build.json'),previous=require('./forge-v2.json'),legacy=require('./forge-v1.json')
const {formatUnits,parseUnits,getAddress,keccak256,randomBytes,Interface,ZeroHash,toUtf8Bytes}=require('ethers')
const H=require('./hypercore.cjs')
const $=id=>document.getElementById(id),put=(id,s)=>$(id).textContent=s
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const json=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2)
require('./language236.cjs').start()
const Dashboard=require('./dashboard.cjs')
const dashboard=Dashboard.mount(checkQuote)
const Live=require('./live-view.cjs')
const Atomic=require('./atomic232.cjs')
const choseV5=()=>['testnet','mainnet'].includes($('netSelect').value)&&Atomic.selected(ChainRegistry.get($('netSelect').value))
const historyAt=new Map()
let publicView=null,reading='',direct=null,reserveRead=null
const web=/^https?:$/.test(location.protocol)
const stream=Live.connect({
 read:async(c,signal,depthOnly)=>{
  const v5=Atomic.selected(c)
  if(v5){
   const V=require('./market234.cjs')
   const selected=()=>!signal.aborted&&c.key===$('netSelect').value&&Atomic.selected(c)&&!live&&!source&&!$('forgeManifest').files.length
   if(Date.now()-(historyAt.get(c.chain)||0)>60000){
    const token=Date.now()
    historyAt.set(c.chain,token)
    const gap=require('./intent-route239.cjs').stable&&c.chain===99901?1800:0
    const historyRead=gap?new Promise(resolve=>setTimeout(resolve,gap)).then(()=>{
     signal.throwIfAborted()
     return V.read(c,'history',signal)
    }):V.read(c,'history',signal)
    historyRead.then(raw=>{
     if(!selected()){historyAt.delete(c.chain);return}
     Atomic.cacheHistory(c,raw)
     if(direct&&publicView?.chain===c.chain){publicView=Atomic.project(publicView,direct);render()}
    }).catch(()=>{if(historyAt.get(c.chain)===token)historyAt.set(c.chain,token-40000)})
   }
   if((depthOnly&&direct?.chain===c.chain&&direct.stamp>Date.now()-10000)||
      (reserveRead?.chain===c.chain&&!reserveRead.signal.aborted)){
    return await V.tape(c,signal)||{chain:c.chain,network:c.key,maySign:false,writes:0,lastError:'OBSERVER_UNAVAILABLE'}
   }
   reserveRead={chain:c.chain,signal}
   const ledger=V.read(c,'pool',signal).then(raw=>V.projection(c,raw)).catch(async()=>{
    if(!selected())return
    const m=await Atomic.release(c,signal),s=await Atomic.open(ChainRegistry,c,signal,m)
    return {...await require('./operations.cjs').readProjection(s),deploymentEvents:m.events}
   }).then(row=>{
    if(!row||!selected()||row.height<(direct?.height||0))return
    direct=row
    const base=publicView||require('./live-model.cjs').model({network:c.key,chain:c.chain,maySign:false,writes:0},c)
    publicView=Atomic.project(base,row)
    reading='';put('forgeStatus','Verified V5 · #'+row.height)
    render()
   }).catch(()=>{if(selected())put('forgeStatus','V5 reserve check delayed. Retrying automatically.')})
   ledger.finally(()=>{if(reserveRead?.signal===signal)reserveRead=null})
   const tape=await V.tape(c,signal)
   // Never hold up verified reserves for a market-data service, or vice versa.
   if(!tape)await Promise.race([ledger,new Promise(resolve=>setTimeout(resolve,500))])
   return tape||{chain:c.chain,network:c.key,maySign:false,writes:0,lastError:'OBSERVER_UNAVAILABLE'}
  }
  const r=await fetch('/api/live?network='+c.key,{cache:'no-store',credentials:'omit',redirect:'error',
   signal:AbortSignal.any([signal,AbortSignal.timeout(18000)])})
  check(r.ok,'Read unavailable')
  return r.json()
 },
 changed:x=>{
  // Foreground verification locks writes, never the V5 display feed.
  if(live||source||working&&!choseV5()||$('forgeManifest').files.length)return
  if(!x){reading='Read delayed · retrying';put('forgeStatus',reading);render();return}
  if(x.key!==$('netSelect').value)return
  if(reading)put('forgeStatus',x.market?'Verified pool · #'+x.market.height+' · Manual actions recheck the manifest and roles.':
   x.key==='mainnet'?'Market data only · no verified V4 deployment.':'Pool verification unavailable · retrying.')
  reading=''
  const expanded=new Set([...$('protocolHistory').querySelectorAll('details[open]')].map(d=>d.dataset.log))
  const v5=Atomic.selected(ChainRegistry.get(x.key))
  if(!v5&&direct&&x.market?.height>=direct.height)direct=null
  publicView=v5?Atomic.project(x,direct):require('./operations.cjs').project(x,direct)
  if(v5)put('forgeStatus',direct?'Verified V5 · #'+direct.height:'Checking V5 ledger and canonical block…')
  render()
  for(const d of $('protocolHistory').querySelectorAll('details'))if(expanded.has(d.dataset.log))d.open=true
 }
})
function startData(){
 stream.stop()
 const key=$('netSelect').value
 if(web&&!document.hidden&&!live&&!source&&!$('forgeManifest').files.length&&['testnet','mainnet'].includes(key)){
  reading='Reading market…'
  put('forgeStatus',reading)
  render()
  stream.select(ChainRegistry.get(key))
 }
}
window.addEventListener('balanca-refresh-data',stream.refresh)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)stream.stop()
 else{if(publicView&&!require('./intent-route239.cjs').stable){publicView=null;render()}startData()}
})
const titles={homeTab:'Protocol overview',balanceTab:'Unified Balance · Protocol accounts',readTab:'Liquidity · Proprietary reserves',
 tradeTab:'Trading · PropAMM',riskTab:'Risk · Inventory and hedging',eventsTab:'Activity · Contract events'}
let tab='homeTab',epoch=0,source,live,archive,controller,older,working=false
const element=(tag,parent,value)=>{const e=document.createElement(tag);e.textContent=value??'';parent.append(e);return e}
function metrics(target,data){
 const node=$(target);node.replaceChildren()
 for(const [name,v] of Object.entries(data))element('strong',element('span',node,name),v??'—')
}
function renderSeries(label,points,decimals){
 if(points.length<2)return
 const parent=$('chartArea'),ns='http://www.w3.org/2000/svg'
 const svg=document.createElementNS(ns,'svg'),line=document.createElementNS(ns,'polyline')
 const vs=points.map(x=>BigInt(x.value)),lo=vs.reduce((a,b)=>a<b?a:b),hi=vs.reduce((a,b)=>a>b?a:b)
 const start=points[0].height,end=points.at(-1).height
 if(end<=start)return
 element('small',parent,label+' · blocks '+start+' – '+end+' · '+formatUnits(lo,decimals)+' to '+formatUnits(hi,decimals))
 svg.setAttribute('viewBox','0 0 600 120');svg.setAttribute('preserveAspectRatio','none')
 svg.setAttribute('role','img');svg.setAttribute('aria-label',label)
 line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','2.5')
 line.setAttribute('points',points.map((p,i)=>(600*(p.height-start)/(end-start))+','+(hi===lo?60:114-Number((vs[i]-lo)*108n/(hi-lo)))).join(' '))
 svg.append(line);parent.append(svg)
}
let expiryTimer,positionTimer,historyReason='',observation,availability=''
function historical(reason){
 historyReason=reason
 if(live)render()
}
function positionStatus(state){
 clearTimeout(positionTimer)
 const data=observation||live
 if(!data?.guard.first)return
 const {guard,contracts,block}=data,h=contracts.HedgeMandate
 const update=()=>{
  const p=R.pending(guard)
  const text=p?'Witness #'+p.next+(p.seconds<0?' expired · obtain a new observation':' · '+p.seconds+'s left · Reconciler '+h.values.reconciler):
   'No pending observation · Witness '+guard.witness
  const expired=Date.now()-block.time>=30000
  put('positionStatus',[availability,text,expired?'Historical snapshot · refresh position':state,'account '+h.values.account,'#'+block.height+' · '+new Date(block.time).toISOString()].filter(Boolean).join(' · '))
  if(!expired||p&&p.seconds>=0)positionTimer=setTimeout(update,1000)
 }
 update()
}
const manifests=new Map()
const hedgeMargin=require('./margin-ui237.cjs').mount(()=>({
 network:$('netSelect').value,enabled:choseV5()&&!source&&!live&&!$('forgeManifest').files.length,tab,direct,publicView
}))
const liquidity=require('./liquidity-ui.cjs').mount({
 refreshDepth:()=>stream.refresh(true),
 context:()=>({view:publicView,verified:live,tab,selection:choseV5()?'V5':$('forgeManifest').files[0]||source}),
 async manifest(c,signal){
  if(Atomic.selected(c))return Atomic.release(c,signal)
  if(source)return source
  const file=$('forgeManifest').files[0]
  if(file){
   check(file.size<1048576,'Manifest too large.')
   return JSON.parse(await file.text())
  }
  const pin=require('../automation/config.cjs').postRotation
  const address=publicView?.market?.address||(c.chain===pin.chain?pin.amm:null)
  check(address,'Select a verified V4 deployment in Protocol Settings.')
  const key=c.chain+':'+address
  if(!manifests.has(key)){
   const response=await api(c,address,null,null,signal)
   check(response.manifest?.contracts?.find(r=>r.contractName==='BalancaAMM')?.address===address,'Different indexed market.')
   manifests.set(key,response.manifest)
  }
  return manifests.get(key)
 },
 async update(s,signal){
  if(!publicView||source||$('forgeManifest').files.length||(!s.plan||publicView.market)&&publicView.market?.address!==s.a.address)return
  const row=await require('./operations.cjs').readProjection(s)
  if(signal.aborted||!publicView||row.chain!==publicView.chain||row.height<=(publicView.market?.height??0))return
  direct=row
  publicView=s.plan?Atomic.project(publicView,row):require('./operations.cjs').project(publicView,row)
  render()
 },
 after(){
  if(!source&&!$('forgeManifest').files.length){stream.refresh();return}
  if(working)return
  working=true
  return refresh('forgeVerify').catch(()=>historical('Update delayed')).finally(()=>{working=false})
 },
 lock(value){if(value&&working)return false;working=value;return true}
})
const riskBoard=require('./risk231.cjs').mount()
function render(){
 liquidity.sync()
 hedgeMargin.sync()
 riskBoard(tab,publicView,live,reading)
 clearTimeout(expiryTimer);clearTimeout(positionTimer)
 put('positionStatus','Verify a current manifest to check the dedicated account.')
 put('protocolTitle',titles[tab])
 $('swapPreview').hidden=tab!=='tradeTab'
 for(const id of ['protocolMetrics','coreMetrics','protocolHistory','chartArea','forgeView','coreStatus','protocolNotes','custodyBalances','fillHistory'])put(id,'')
 const name=$('netSelect').value
 if(!name||name==='simulation')return
 const c=ChainRegistry.get(name)
 const historical=!!live&&(!!historyReason||Date.now()-live.block.time>=30000)
 if(!live&&publicView?.key===name){
  put('executionRoute',publicView.atomic?'V5 · Elysium ArbSys and external Hyperliquid Info / HyperEVM L1Read. Wallet review required.':'Read only · external Hyperliquid Info and HyperEVM L1Read. No native Elysium CoreWriter assumed.')
  return Live.show(publicView,c,tab,{put,$,metrics,element,dashboard,renderSeries})
 }
 dashboard.update(live,archive,c,reading)
 if(reading){
  put('protocolSource',reading);put('custodyBalances',reading);put('positionStatus',reading)
  put('protocolHistory',reading);$('summaryEmpty').hidden=true
  return
 }
 if(historical)put('marketState','Historical · '+(live.summary.paused?'Paused':'Refresh required'))
 put('executionRoute',c.family==='HyperEVM'?'HyperEVM · L1Read comparison in Market intelligence · CoreWriter IOC with the dedicated wallet.':
   c.family==='Elysium'?'EL1Read and ElysiumCoreWriter await a verified interface. External Hyperliquid data is labeled separately.':'Arc · external Hyperliquid observations only. No local CoreWriter.')
 put('protocolSource',live?c.family+' · '+c.name+' · #'+live.block.height+(historical?' · Historical snapshot · '+new Date(live.block.time).toISOString()+' · '+(historyReason||'Verification expired'):''):source?'Manifest selected · verification pending':'No verified deployment selected')
 $('summaryEmpty').hidden=!!live
 if(!live){
  if(source)put('positionStatus',availability||'Market selected · verify to recover current observations.')
  if(tab==='riskTab')put('protocolNotes','Compare the exchange account and mandate below after loading a market.')
  put('custodyBalances','No verified market. Wallet balances remain separate.')
  if(['eventsTab','riskTab','tradeTab'].includes(tab)){
   const table=element('table',$('protocolHistory'))
   const head=table.createTHead().insertRow()
   for(const label of ['Block','Event','Transaction','Details'])element('th',head,label)
   const message=table.createTBody().insertRow().insertCell()
   message.colSpan=4
   message.className='emptyHistory'
   message.textContent='No verified contract events.'
  }
  if(tab==='eventsTab'){
   element('h3',$('fillHistory'),'Hyperliquid fills')
   element('p',$('fillHistory'),'No verified fill history.')
  }
  return
 }
 const {summary:s,dp,mark,core,coreError,limits}=live
 const base=x=>formatUnits(x,dp),usd=x=>formatUnits(x,6)+' USDC'
 const nav=mark&&Date.now()<=live.priceUntil?usd(s.base.reserves*mark/live.unit+s.quote.reserves):'No fresh reference'
 const risk={'Inventory vs target':base(s.exposure),'Gross base exposure':base(s.base.reserves),'Inventory target':base(s.rolesAndLimits.target),
  'Max swap':base(s.rolesAndLimits.maxSize),'Residual after exchange fills':'Unverified','Hedge ratio':'Unverified'}
 const v4=live.pin===current&&live.reported
 const state=v4?Position.status(live.guard,live.reported,core):null
 // Refresh both the overview and detailed metrics when a snapshot loses validity.
 const deadlines=[Number((observation?.guard.positionAt||0n)+301n)*1000,live.block.time+30001,(observation?.block.time||0)+30001,live.priceUntil+1,live.depthUntil+1,live.block.time+15001,core?.observedAt+15000]
 if(state)deadlines.push(Number(live.guard.positionAt+live.guard.maxAge+1n)*1000)
 const future=deadlines.filter(x=>x>=Date.now())
 if(future.length)expiryTimer=setTimeout(render,Math.max(0,Math.min(...future)-Date.now()+2))
 if(state){
  const g=observation?.guard||live.guard
  risk['Reported position']=base(live.reported.position)
  risk['Reported free margin']=usd(live.reported.margin)
  if(state.observed)risk['Observed free margin']=formatUnits(core.margin,18)+' USD'
  const expiry=g.positionAt>0n?new Date(Number(g.positionAt+g.maxAge)*1000).toISOString():'Awaiting both observations'
  risk['Position divergence']=state.label
  risk['Position and margin']=state.protection
  risk['Valid through UTC']=expiry
  if(observation){
   risk['Reported position']=base(g.position)
   risk['Reported free margin']=usd(g.margin)
   risk['Position and margin']=Date.now()-observation.block.time>=30000?'Historical snapshot':g.marginFresh&&g.nativeAligned&&Math.floor(Date.now()/1000)<=Number(g.positionAt+g.maxAge)?'Confirmed at #'+observation.block.height:'Expired or unconfirmed · reconcile'
   risk['Position divergence']='See independent observations'
   risk['Mandate risk']=g.riskBreach?'Outside limits':'At last position check'
   risk['Open hedge · unfilled']=base(g.pending)
   risk['Residual limit']=base(live.guard.maxResidual)
   risk['Attested residual']=risk['Position and margin'].startsWith('Confirmed')?base(g.residual):'No verified offset'
   risk['Minimum margin']=usd(g.minMargin)
   risk['Attested margin']=risk['Position and margin'].startsWith('Confirmed')?(g.marginDeficit?'Below floor':'At last check'):'Unconfirmed'
  }
  positionStatus(risk['Position and margin'])
 }else if(live.reported){
  risk['Position divergence']=Position.status({marginFresh:false},live.reported,core).label
  put('positionStatus','Earlier mandate · read and settle using its original controls. Absolute reconciliation requires the new deployment.')
 }
 if(core&&Position.fresh(core.observedAt)){
  const r=H.exposure(s.base.reserves,core.position)
  if(!historical&&!observation&&(!state||(state.valid&&state.matches))){
   risk['Residual after exchange fills']=base(r.residual)+' '+core.coin
   risk['Hedge ratio']=r.ratio
  }
  risk['Hyperliquid mark / oracle']=H.withinBand(core.oracle,core.mark)?'Within 1% at observation':'Outside 1% · check prices before trading'
  metrics('coreMetrics',core.metrics)
 }
 if(live.guard.maxResidual!==undefined&&!observation){
  risk['Residual limit']=base(live.guard.maxResidual)
  risk['Open hedge · unfilled']=base(live.guard.pending)
  risk['Mandate risk']=state&&(!state.valid||!state.matches)?'Review position':live.guard.riskBreach?'Outside limits':'Within limits'
  if(live.guard.marginDeficit!==undefined){
   risk['Attested residual']=state&&(!state.valid||!state.matches)?'No verified offset':base(live.guard.residual)
   risk['Attested margin']=state&&!state.valid?'Unconfirmed':live.guard.marginDeficit?'Below floor':'No shortfall reported'
  }
 }
 const funds={'Base reserve':base(s.base.reserves),'Quote reserve':usd(s.quote.reserves),'Pool value':nav,
  'Base fees':base(s.base.fees),'Quote fees':usd(s.quote.fees)}
 const custody={'Available base':base(s.base.available),'Available quote':usd(s.quote.available),
   'Committed base':base(s.base.committed),'Committed quote':usd(s.quote.committed),
   'Hedge reserve · base':base(s.base.hedge),'Hedge reserve · quote':usd(s.quote.hedge)}
 const details=tab==='balanceTab'||tab==='readTab'?{...funds,...custody}:tab==='riskTab'?{...risk,...limits}:
  tab==='tradeTab'?{...custody,'Max swap':risk['Max swap']}:tab==='eventsTab'?{}:{...funds,...risk}
 metrics('protocolMetrics',{'Market':s.paused?'Paused':'Open',...details})
 metrics('custodyBalances',{...funds,...custody})
 put('forgeView',json({...s,limits,reportedByMandate:live.reported}))
 put('coreStatus',core?'Hyperliquid Info · '+core.user+' · '+new Date(core.observedAt).toISOString()+' · recent fills only. Contract reports are excluded.':coreError)
 const area=$('protocolNotes')
 if(tab==='balanceTab')element('p',area,'Protocol custody is separate. Personal wallet, Gateway, posted collateral and vault balances are never added here.')
 if(tab==='riskTab'||tab==='homeTab'){
  element('small',area,core?'Hyperliquid Info · '+core.coin+' position '+core.metrics['Perp position']+' · margin used USD '+core.metrics['Margin used USD']+' · unrealized P&L USD '+core.metrics['Unrealized P&L USD']+' · funding USD '+core.metrics['Funding · last 24 h USD']:coreError)
  if(live.reported)element('small',area,'Attested only · position '+base(live.reported.position)+' · funding '+usd(live.reported.funding)+' · costs '+usd(live.reported.costs)+' · margin '+usd(live.reported.margin))
 }
 const rows=archive?.history||[]
 if(['homeTab','riskTab','readTab'].includes(tab)){
  for(const [key,label,p] of [['nav','Pool value · USDC (includes capital flows)',6],['exposure','Inventory relative to target',dp],['fees','Accumulated quote fees · USDC',6]]){
   const points=[]
   for(const row of [...rows].reverse()){
    const d=Dashboard.snapshotRow(row,live)
    const v=key==='fees'?d?.quote?.fees:d?.[key]
    if(/^-?\d+$/.test(String(v)))points.push({height:row.height,value:v})
   }
   renderSeries(label,points,p)
  }
  if(!$('chartArea').childElementCount)element('small',area,'Waiting for historical snapshots.')
 }
 if(tab==='eventsTab'||tab==='tradeTab'||tab==='riskTab'){
  const events=archive?.events?.length?archive.events:s.recentEvents.map(e=>({kind:e.name,tx:e.transaction,body:json(e.args)}))
  const history=$('protocolHistory')
  const table=element('table',history)
  const head=table.createTHead().insertRow()
  for(const title of ['Block','Event','Transaction','Details'])element('th',head,title)
  const body=table.createTBody()
  for(const e of [...events].sort((a,b)=>b.height-a.height||b.idx-a.idx)){
   if(tab==='tradeTab'&&e.kind!=='Swap')continue
   const tr=body.insertRow()
   tr.insertCell().textContent=e.height??'Recent'
   tr.insertCell().textContent=e.kind
   const link=element('a',tr.insertCell(),e.tx.slice(0,14)+'…')
   if(/^0x[0-9a-f]{64}$/i.test(e.tx))link.href=c.explorer+'/tx/'+e.tx
   const details=element('details',tr.insertCell())
   element('summary',details,'View')
   element('pre',details,e.body)
  }
  if(!body.rows.length)element('p',history,'No matching events in this interval.')
  if(tab==='eventsTab'){
   const fills=$('fillHistory')
   element('h3',fills,'Hyperliquid fills')
   if(!core?.rows.length)element('p',fills,core?'No confirmed fills returned.':coreError)
   else {
    const trades=element('table',element('div',fills))
    trades.parentElement.className='scroll'
    const header=trades.createTHead().insertRow()
    for(const label of ['Time · UTC','Side','Size','Price','Closed P&L','Fee'])element('th',header,label)
    const rows=trades.createTBody()
    for(const f of core.rows.slice().sort((a,b)=>b.time-a.time).slice(0,20)){
     const row=rows.insertRow()
     for(const v of [Number.isSafeInteger(f.time)&&f.time>0&&f.time<8.64e15?new Date(f.time).toISOString():'—',f.side==='B'?'Buy':f.side==='A'?'Sell':'—',f.sz,f.px,f.closedPnl,f.fee])row.insertCell().textContent=v??'—'
    }
   }
   if(core){
    const d=element('details',fills)
    element('summary',d,'Exchange fills and order history')
    element('pre',d,json({exchangeFills:core.rows.slice(0,20),orders:core.history}))
   }
  }
 }
 if(archive)element('small',area,'D1 · indexed through '+archive.cursors.map(x=>x.height).join(' / ')+' · '+rows.length+' snapshots')
}
function invalidate(clear){
 reserveRead=null
 stream.stop();direct=null;publicView=null;reading=''
 epoch++;controller?.abort();live=archive=older=observation=null;availability=historyReason=''
 if(clear){source=null;$('forgeManifest').value='';$('openAddress').value='';$('poolList').replaceChildren()
  for(const id of ['forgeSize','forgeTrader','hedgeSize','hedgePrice','fillFunding','fillMargin','writerHash','feedReference','feedOracle','feedMark','feedDepth','feedSpread','feedVolatility','feedSlippage','feedFunding'])$(id).value=''}
 put('orderView','');put('protocolAction','');render()
}
window.addEventListener('balanca-tab',e=>{tab=e.detail;dashboard.tab(tab);render()})
const storageKey=()=> 'balanca-pending-manifest:'+ $('netSelect').value
function restore(){
 if(choseV5())return
 try{
  const saved=sessionStorage.getItem(storageKey())
  if(saved&&!source&&saved.length<=1048576){
   source=JSON.parse(saved)
   put('forgeStatus','Manifest restored · verification pending · Verify & refresh')
  }
 }catch{}
}
window.addEventListener('balanca-wallet-change',()=>{
 epoch++;controller?.abort();observation=null
 dashboard.resetQuote(true)
 availability='Wallet changed · compare to check current roles'
 put('orderView','');put('protocolAction','')
 historical('Wallet changed')
 if(publicView&&!live)render()
 put('forgeStatus','Wallet changed · '+(live?'Historical snapshot · Compare sources or ':'')+'Verify & refresh')
})
window.addEventListener('balanca-network',()=>{tab='homeTab';dashboard.clear();invalidate(true);$('liveHedge').open=false
 put('forgeStatus','No deployment loaded. Import a manifest or discover public markets.');restore();startData()})
$('forgeManifest').onchange=()=>{dashboard.resetQuote();invalidate(false);source=null;try{sessionStorage.removeItem(storageKey())}catch{};put('forgeStatus','Manifest selected · Verify & refresh')}
async function api(c,address,data,before,signal){
 const url=new URL('/api/protocol',location.origin)
 url.searchParams.set('network',c.key)
 if(address)url.searchParams.set('address',getAddress(address))
 if(before)url.searchParams.set('before',before)
 const res=await fetch(url,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):undefined,cache:'no-store',credentials:'omit',redirect:'error',...(data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{})})
 const body=await res.json();check(res.ok,body.error||'Index unavailable');return body
}
const same=(id,c)=>check(epoch===id&&c.key===$('netSelect').value,'Network or market changed')
async function load(c,id,manifest){
 check(!Atomic.selected(c),'Return to the V4 application before importing a V4 manifest.')
 const pin=[current,prior,previous,legacy].find(x=>x.info.projectId===manifest?.contracts?.[0]?.projectId)
 check(pin,'Incompatible manifest · unexpected project or compiler')
 const signal=controller.signal
 let partial=false,validated=false
 const progress=text=>{
  same(id,c)
  if(!source&&$('forgeManifest').files.length){
   source=manifest
   try{sessionStorage.setItem(storageKey(),JSON.stringify(manifest))}catch{}
  }
  validated=true
  partial=text.startsWith('Verifying runtime')
  put('forgeStatus',text)
 }
 let session
 try{
 session=await require('./snapshot.cjs').snapshot(ChainRegistry,c,signal,manifest,pin,progress)
 const {block,call}=session
 const contracts=await verify(manifest,c,call,pin,block)
 session.accept()
 put('forgeStatus','Identity verified · checking reserves and market state…')
 const a=contracts.BalancaAMM,h=contracts.HedgeMandate
 if(pin===current&&a.values.hedgeMandate!==require('ethers').ZeroAddress)check(h,'Bound mandate missing from manifest')
 const read=async(x,k)=>(await x.read(k))[0]
 const summary=await inspect(contracts,block,call)
 const [unit,price,time,revision]=await Promise.all(['unit','referencePrice','referenceTime','revision'].map(k=>read(a,k)))
 const priceUntil=Number(time+30n)*1000
 let depth,depthUntil
 // Older manifests may not expose the current market tuple. Depth is optional display data.
 if(a.iface.hasFunction('market')&&a.iface.hasFunction('consumed')){
  try{
   const [sample,used]=await Promise.all([a.read('market'),read(a,'consumed')])
   if(sample.time>0n&&sample.time<=BigInt(block.time/1000)&&sample.depth>=used){
    depth=sample.depth-used;depthUntil=Number(sample.time+30n)*1000
   }
  }catch{ /* Missing depth never implies zero available liquidity. */ }
 }
 const dp=unit.toString().length-1,limits={},guard={},reported={}
 const mark=price>0n&&time<=BigInt(block.time/1000)&&BigInt(block.time/1000)-time<=30n?price:null
 if(pin===current&&h){
  guard.maxAge=h.values.maxAge
  guard.first=await h.read('first')
  reported.account=h.values.account
  await Promise.all(['positionAt','marginAt','lastObservation','marginFresh','nativeAligned'].map(async k=>guard[k]=await read(h,k)))
 }
 if((pin===current||pin===prior)&&h)await Promise.all(['proposedAt','proposalRevision','marginDeficit','residual'].map(async k=>guard[k]=await read(h,k)))
 if(pin!==legacy){
  await Promise.all(['minInventory','maxInventory','maxGrossExposure','maxSkew','dailyVolumeLimit','dailyVolume'].map(async k=>limits[k]=formatUnits(await read(a,k),dp)))
  if(h)await Promise.all(['active','pending','epoch','riskBreach','maxPosition','maxResidual','minMargin','dailyLimit','dailyUsed','day','sequence','witness'].map(async k=>guard[k]=await read(h,k)))
  guard.roleEpoch=await read(a,'roleEpoch')
 }
 if(h)await Promise.all(['position','funding','costs','margin'].map(async k=>reported[k]=await read(h,k)))
 const coin=H.coinFor(c,a.values.base,unit)
 session.close()
 let core,coreError=!h?'No hedge mandate registered.':'No verified exchange mapping for this base.'
 if(coin&&h)try{core=await H.observe(c,BalanceData.post,h.values.account,coin,signal)}catch(e){coreError='Hyperliquid unavailable · '+e.message}
 same(id,c)
 check((await call('eth_getBlockByNumber',[block.tag,false])).hash===block.hash,'Reorg during observation')
 return {c,id,pin,contracts,summary,unit,dp,mark,priceUntil,depth,depthUntil,revision,block,call,core,coreError,limits,guard,reported:h?reported:null}
 }catch(e){
  if(!signal.aborted)controller.abort()
  const unavailable=e.temporary||/stale block|unavailable|timed out/i.test(e.message)
  const reason=unavailable?(partial?'Partial verification · ':'')+'Source temporarily unavailable':
   !validated?'Incompatible manifest':'Security check failed'
  throw Object.assign(Error(reason+' · '+e.message+(unavailable?' · Verify & refresh to retry':'')),{security:!unavailable})
 }
}
async function refresh(mode){
 const c=ChainRegistry.get($('netSelect').value),id=++epoch
 controller?.abort();controller=new AbortController()
 const file=$('forgeManifest').files[0],address=$('openAddress').value.trim()
 let manifest=source,history
 observation=null;availability='Refreshing'
 if(!manifest&&!file&&publicView?.key===c.key&&publicView.market&&mode!=='openMarket'){
  const selected=await api(c,publicView.market.address,null,null,controller.signal)
  same(id,c)
  check(selected.manifest?.contracts?.find(r=>r.contractName==='BalancaAMM')?.address===publicView.market.address,'Unexpected market')
  manifest=selected.manifest
 }
 if(mode==='openMarket'&&live?.summary.address.toLowerCase()!==address.toLowerCase()){
  live=archive=source=null;$('forgeManifest').value=''
 }
 historical('Refreshing');render()
 put('forgeStatus','Checking chain, receipts, token identities and deployed code…')
 if(mode==='openMarket'){
  dashboard.resetQuote()
  history=await api(c,getAddress(address),null,null,controller.signal);manifest=history.manifest
 }else if(!manifest){
  check(file&&file.size<=1024*1024,'Choose a deployment manifest up to 1 MiB')
  try{manifest=JSON.parse(await file.text())}catch{throw Error('Incompatible manifest · invalid JSON')}
 }
 same(id,c)
 const snapshot=await load(c,id,manifest),amm=snapshot.summary.address
 same(id,c)
 if(mode==='openMarket')check(getAddress(address)===amm,'Unexpected market')
 if(mode==='publishMarket'){
  check(await TxReview.confirm('Register '+amm+' and its verified public deployment metadata on '+c.family+' '+c.name+'?'),'Cancelled')
  same(id,c);await api(c,null,manifest)
 }
 if(mode==='syncMarket'){same(id,c);await api(c,amm,{})}
 let note=''
 try{
  history=history||await api(c,amm,null,mode==='nextEvents'?older:null,controller.signal)
  if(history.history.length){
   const b=history.history[0]
   check((await snapshot.call('eth_getBlockByNumber',['0x'+b.height.toString(16),false])).hash===b.hash,'Index reorganization')
  }
  for(const row of history.cursors)if(row.hash)check((await snapshot.call('eth_getBlockByNumber',['0x'+row.height.toString(16),false])).hash===row.hash,'Reorg in indexed history')
 }catch(e){history=null;note=e.message==='No verified market'?' · Not registered in this index':' · History unavailable · '+(e instanceof SyntaxError?'No index':e.message)}
 same(id,c)
 snapshot.identity=Object.fromEntries(manifest.contracts.map(r=>[r.address,r.runtimeBytecodeHash]))
 historyReason=availability=''
 stream.stop();publicView=null;reading='';live=snapshot;source=manifest;archive=history;
 try{sessionStorage.setItem(storageKey(),JSON.stringify(manifest))}catch{}
 older=history?.events.at(-1)?.cursor;$('openAddress').value=amm
 render()
 const status='Verified at '+new Date(snapshot.block.time).toISOString()
 const stamp=()=>{if(live===snapshot&&!historyReason)put('forgeStatus',status+(Date.now()-snapshot.block.time>=30000?' · Historical snapshot · refresh before use · ':' · snapshot only · ')+amm+note)}
 stamp()
 setTimeout(stamp,Math.max(0,snapshot.block.time+30001-Date.now()))
 return snapshot
}

const abs=x=>x<0n?-x:x
const amount=(id,dp)=>{const v=$(id).value.trim().replace(',','.');check(/^\d+(\.\d+)?$/.test(v)&&v.length<70,'Enter a positive decimal amount')
 const n=parseUnits(v,dp);check(n>0n,'Amount must be positive');return n}
const erc=new Interface(['function approve(address,uint256) returns(bool)','function allowance(address,address) view returns(uint256)'])
async function resultOf(call,hash,observation=false){
 const receipt=await call('eth_getTransactionReceipt',[hash])
 if(!receipt)return null
 const [b,f]=await Promise.all([call('eth_getBlockByNumber',[receipt.blockNumber,false]),call('eth_getBlockByNumber',['finalized',false])])
 check(receipt.blockHash&&b?.hash===receipt.blockHash&&b.number===receipt.blockNumber&&receipt.transactionHash===hash,'Transaction reorganization')
 check(['0x0','0x1'].includes(receipt.status),'Invalid receipt')
 const finalized=!!f&&BigInt(f.number)>=BigInt(receipt.blockNumber)
 if(finalized){
  check(f.hash,'Incomplete finality evidence')
  await R.canonical(call,{tag:f.number,hash:f.hash})
 }
 return observation?{receipt,finalized}:finalized?receipt.status:null
}
async function request(s,from,to,data,title,detail,key,writer=false){
 const {c,id,call,block}=s
 check(window.ethereum?.request&&navigator.locks,'Use a connected wallet in a secure browser')
 const provider=window.ethereum
 const rpc=(method,params=[])=>{
  check(window.ethereum===provider,'Wallet provider changed · reconnect')
  return provider.request({method,params})
 }
 const tx={from:getAddress(from),to:getAddress(to),data,value:'0x0'}
 const observed=title==='attestPosition'||title==='reconcilePosition'
 const guard=async(final=false)=>{
  same(id,c)
  if(observed){
   if(final){
    const proof=detail.proof
    const [,latest]=await Promise.all([R.recheck(s,tx,proof,s.hyper),
     Position.capture(c,s.post,proof.source.user,controller.signal)])
    check(latest.position===proof.source.position&&latest.free>=proof.free,'Position or free margin changed · prepare a new review')
   }
   await R.signer(rpc,tx.from,c.chain)
   same(id,c);R.fresh(s,detail.proof)
   return
  }
  check(getAddress((await rpc('eth_accounts'))[0])===tx.from&&BigInt(await rpc('eth_chainId'))===BigInt(c.chain),'Switch to the required signer and network')
  check((await call('eth_getBlockByNumber',[block.tag,false])).hash===block.hash,'Reorg. Refresh.')
  check(Math.abs(Date.now()-block.time)<15000&&(!writer||Position.fresh(s.core.observedAt)),'Review expired. Refresh.')
  if(s.pin===current){
   if(['attestMargin','updateMargin'].includes(title)){
    if(final){
     const [epochNow]=await Promise.all([R.read(s.contracts.BalancaAMM,call,'latest','roleEpoch'),call('eth_call',[tx,'latest'])])
     check(epochNow===s.guard.roleEpoch,'Roles changed · review again')
     await R.signer(rpc,tx.from,c.chain)
    }
    check(Position.fresh(s.core.observedAt)&&Position.fresh(block.time),'Margin review expired · obtain fresh evidence')
   }
   if(writer||['Propose hedge','Buy base','Sell base','Approve exact input'].includes(title)&&s.core){
    const state=Position.status(s.guard,s.reported,s.core)
    check(state.valid&&state.matches,'Account evidence expired. Verify and refresh.')
   }
  }
  same(id,c)
 }
 const ref=['balanca:v2',c.chain,tx.from,tx.to,key].join(':')
 const evidence=ref+':attempt'
 return navigator.locks.request(ref,async()=>{
  let old=localStorage.getItem(ref)
  if(old==='uncertain'&&!writer&&localStorage.getItem(evidence)){
   const previous=JSON.parse(localStorage.getItem(evidence))
   const hash=await TxReview.ask({prepared:true,rows:{Action:'Recover by hash',Signer:tx.from,Destination:tx.to,Network:c.chain},
    data:previous,input:true,label:'Check receipt',notice:'Previous submission uncertain · check wallet history. Read only. No resend.'})
   check(hash,'Previous submission uncertain · check wallet history')
   check(/^0x[0-9a-f]{64}$/i.test(hash),'Invalid transaction hash')
   const candidate=await call('eth_getTransactionByHash',[hash])
   same(id,c)
   check(candidate?.hash===hash&&getAddress(candidate.from)===tx.from&&getAddress(candidate.to)===tx.to&&
    previous.from===tx.from&&previous.to===tx.to&&candidate.input===previous.data&&
    BigInt(candidate.value)===0n&&BigInt(candidate.chainId)===BigInt(c.chain)&&
    BigInt(candidate.nonce)===BigInt(previous.nonce),'Transaction does not match the recorded intent')
   old=hash;localStorage.setItem(ref,hash)
  }
  if(old){
   if(writer&&localStorage.getItem(evidence)){
    const result=await Recovery.recoverWriter(call,JSON.parse(localStorage.getItem(evidence)),$('writerHash').value.trim())
    check(result.failed,'Writer transaction included. Check exchange evidence before any further action.')
   }else{
     check(/^0x[\da-f]{64}$/i.test(old),'Previous submission uncertain. Check wallet history before recovery.')
     const receipt=await resultOf(call,old)
     check(receipt,'Prior transaction pending · '+old)
     if(receipt==='0x0')localStorage.removeItem(ref)
     check(receipt!=='0x1','Already finalized · '+old+' · refresh state')
   }
   if(old!=='uncertain'&&!writer){
    TxReview.finish('Reverted · '+old+' · prepare a separate new review',true)
    return
   }
  }
  await guard()
  TxReview.stage('Simulating · checking gas and contract result')
  const [gas,result,nonceHint]=await Promise.all([call('eth_estimateGas',[tx]),call('eth_call',[tx,'latest']),
   writer?null:call('eth_getTransactionCount',[tx.from,'pending'])])
  if(!writer)check(typeof nonceHint==='string'&&/^0x[0-9a-f]+$/i.test(nonceHint),'Invalid pending nonce')
  same(id,c)
  if(observed||s.pin===current&&['attestMargin','updateMargin'].includes(title))await guard()
  if(title==='Approve exact input')check(result==='0x'||BigInt(result)===1n,'Token declined allowance')
  const review={pendingNonce:nonceHint,network:c.family+' '+c.name,chain:c.chain,action:title,from:tx.from,to:tx.to,gas:BigInt(gas),detail,data}
  const deadline=Math.min(block.time,detail.proof?.source?.time??Infinity,detail.proof?.info?.time??Infinity,
   writer||['attestMargin','updateMargin'].includes(title)?s.core?.observedAt??Infinity:Infinity)+15000
  const until=observed&&detail.proof.info?Number(s.guard.first.observedAt+s.guard.maxAge+1n)*1000:undefined
  review.value=tx.value
  review.validBeforeUTC=new Date(Math.min(deadline,until??Infinity)).toISOString()
  if(observed){
   review.block=block.height
   put('orderView',json(review))
  }
  put('protocolAction',json(review))
  same(id,c)
  const r=detail.review
  const rows={Action:title,Network:review.network+' · '+c.chain,Signer:tx.from,Destination:tx.to,
   ...(r?{'Hedge account':r.info.account,'Position':r.info.positionHYPE+' HYPE','Free margin':r.conservativeMarginUSD+' USD · '+r.marginStatus,
    Source:detail.proof.info?'Hyperliquid Info + HyperEVM L1Read (external on Elysium)':'Hyperliquid Info · Witness',
    Reconciler:r.reconciler,Sequence:detail.proof.next}: {Parameters:detail}),
   'Native value':'0','Estimated gas':review.gas,Simulation:'Passed · eth_call'}
  const valid=()=>id===epoch&&c.key===$('netSelect').value&&provider===window.ethereum
  const options={prepared:true,rows,data:review,expires:Math.min(deadline,until??Infinity),until,valid,renewable:true}
  const decide=async opts=>{
   const answer=await TxReview.ask(opts)
   if(answer===TxReview.refresh)throw TxReview.refresh
   check(answer,'Cancelled before signing')
  }
  await decide(options)
  try{
   await guard(true)
   if(observed)R.fresh(s,detail.proof)
   check(Date.now()<options.expires,'Review expired during checks')
  }catch(e){
   if(/expired/i.test(e.message)&&valid())await decide({...options,expires:0,notice:'Review expired during final checks · wallet not requested. Refresh and review again.'})
   throw e
  }
  if(writer){
   const h=s.contracts.HedgeMandate
   const raw=await call('eth_call',[{to:h.address,data:h.iface.encodeFunctionData('active')},'latest'])
   check(raw===s.guard.active,'Proposal changed')
   const orders=await s.core.query('openOrders',{user:tx.from})
   check(orders.length===0,'Outstanding orders. Reconcile first.')
   const account=await s.core.query('clearinghouseState',{user:tx.from})
   const {position:latestPosition,margin:free}=Position.accountState(account,s.core.coin)
   check(latestPosition===s.core.position&&
    (free>=s.guard.minMargin*10n**12n||abs(s.core.position+s.guard.pending)<abs(s.core.position)),'Exchange margin or position changed. Review again.')
   const state=await s.core.query('orderStatus',{user:tx.from,oid:key.slice(7)})
   check(state.status==='unknownOid','Order already visible. Reconcile first.')
   const latest=await call('eth_call',[{to:s.contracts.BalancaAMM.address,data:s.contracts.BalancaAMM.iface.encodeFunctionData('revision')},'latest'])
   check(BigInt(latest)===s.revision,'Inventory or risk changed. Review again.')
   await guard()
  }
  let attempt
  if(writer){
   const nonce=await rpc('eth_getTransactionCount',[tx.from,'pending'])
   const anchor=await call('eth_getBlockByNumber',['latest',false])
   await guard()
   attempt={...tx,chain:c.chain,nonce,height:anchor.number,anchor:anchor.hash}
   localStorage.setItem(evidence,json(attempt))
  }
  same(id,c)
  check(valid()&&Date.now()<options.expires,'Review expired or wallet changed · wallet not requested')
  if(!writer)localStorage.setItem(evidence,json({...tx,nonce:nonceHint}))
  localStorage.setItem(ref,'uncertain')
  let hash
  try{hash=await TxReview.handoff(provider,{method:'eth_sendTransaction',params:[{...tx,...(attempt?{nonce:attempt.nonce}:{}),chainId:'0x'+c.chain.toString(16)}]})}
  catch(e){if(e.code===4001){localStorage.removeItem(ref);localStorage.removeItem(evidence)}throw e}
  check(/^0x[\da-f]{64}$/i.test(hash),'Unknown transaction hash')
  if(attempt)localStorage.setItem(evidence,json({...attempt,hash}))
  localStorage.setItem(ref,hash)
  same(id,c);put('protocolAction','Submitted · '+hash+' · awaiting finality')
  for(let i=0;i<10;i++){
   await new Promise(f=>setTimeout(f,1800));same(id,c)
   const result=await resultOf(call,hash,observed)
   if(!result)continue
   same(id,c)
   if(observed){
    const {receipt,finalized}=result
    if(receipt.status==='0x0'&&!finalized)continue
    check(receipt.status==='0x1','Reverted · '+hash)
    check(getAddress(receipt.from)===tx.from&&getAddress(receipt.to)===tx.to,'Receipt changed')
    await R.canonical(call,{tag:receipt.blockNumber,hash:receipt.blockHash})
    const h=s.contracts.HedgeMandate,proof=detail.proof
    const event=R.confirmed(receipt,h,title,proof)
    const at=k=>R.read(h,call,receipt.blockNumber,k)
    if(proof.info){
     const [seq,position,margin,positionAt]=await Promise.all(['sequence','position','margin','positionAt'].map(at))
     check(seq===proof.next&&position===event.size&&margin===event.freeMargin&&positionAt===event.start,'Verify resulting position at receipt block')
    }else check((await at('first')).evidence===event.evidence,'Witness changed · compare again')
    await R.canonical(call,{tag:receipt.blockNumber,hash:receipt.blockHash})
    same(id,c)
    const label=finalized?'Finalized · event and state verified':'Included · event and state verified · awaiting finality'
    TxReview.stage(label+' · '+hash)
    put('protocolAction',label+' · '+hash)
    const latest=await R.context(ChainRegistry,live,controller.signal,id)
    same(id,c);observation=latest;availability=label+' · '+hash;render();TxReview.finish(availability);return
   }
   check(result==='0x1','Reverted · '+hash)
   TxReview.stage('Finalized · '+hash)
   put('protocolAction','Finalized · '+hash+(writer?' · reconcile exchange fills separately':''))
   await refresh();TxReview.finish('Finalized · '+hash);return
  }
  TxReview.finish('Submitted · finality pending · '+hash+' · verify before continuing')
  put('protocolAction','Pending finality · '+hash+' · verify and refresh before continuing.')
 })
}
function checkQuote(s){
 check(s===live&&!historyReason&&Position.fresh(s.block.time),'Refresh before quoting')
 if(s.pin===current&&H.coinFor(s.c,s.summary.base.token,s.unit)){
  check(s.reported,'Load the complete mandate before trading')
  const state=Position.status(s.guard,s.reported,s.core)
  check(state.valid&&state.matches,'Refresh and reconcile the position in Risk')
  check(H.withinBand(s.core.oracle,s.core.mark),'Mark deviates from oracle by over 1%')
  check(s.core.margin>=s.guard.minMargin*10n**12n||s.guard.marginDeficit,'Free margin has changed. Reconcile in Risk.')
 }
}
async function swap(s,mode){
 checkQuote(s)
 const buy=$('forgeDirection').value==='buy',size=amount('forgeSize',s.dp)
 const q=await prepare(s.contracts,s.block,buy,String(size),$('forgeTrader').value.trim())
 const token=buy?s.summary.quote.token:s.summary.base.token
 const detail={maxInput:formatUnits(q.maxInput,buy?6:s.dp),minOutput:formatUnits(q.minOutput,buy?s.dp:6),token,deadline:q.deadline}
 if(mode==='forgeQuote'){
  const gas=await s.call('eth_estimateGas',[{from:q.from,to:q.to,data:q.data,value:'0x0'}]).catch(()=>null)
  same(s.id,s.c);checkQuote(s)
  put('protocolAction',json({detail,gas:gas?BigInt(gas):'Unavailable · check balance and allowance',unsigned:q}));return
 }
 const result=await s.call('eth_call',[{to:token,data:erc.encodeFunctionData('allowance',[q.from,q.to])},'latest'])
 const [allowance]=erc.decodeFunctionResult('allowance',result)
 if(mode==='approveSwap'){
  check(allowance<q.maxInput,'Allowance already sufficient')
  const value=allowance===0n?q.maxInput:0n
  return request(s,q.from,token,erc.encodeFunctionData('approve',[q.to,value]),value?'Approve exact input':'Reset allowance',{spender:q.to,amount:formatUnits(value,buy?6:s.dp)},'approve:'+q.to+':'+s.revision+':'+value)
 }
 check(allowance>=q.maxInput,'Review token allowance first')
 return request(s,q.from,q.to,q.data,buy?'Buy base':'Sell base',detail,'swap:'+q.data.slice(-64))
}
async function positionAction(s,mode){
 const {contracts,c,id,guard}=s,h=contracts.HedgeMandate
 check(h&&s.pin===current&&contracts.BalancaAMM.values.hedgeMandate===h.address,'Use the verified bound v4 mandate')
 const account=h.values.account
 if(mode==='invalidatePosition'){
  check(window.ethereum?.request,'Connect a guardian or observer wallet')
  const from=getAddress((await window.ethereum.request({method:'eth_accounts'}))[0])
  check([guard.witness,h.values.reconciler,contracts.BalancaAMM.values.guardian].includes(from),'Guardian or observer required')
  return request(s,from,h.address,h.iface.encodeFunctionData('invalidatePosition'),'Suspend hedge credit',{account,pending:guard.pending},'invalidate:'+guard.sequence)
 }
 check(H.coinFor(c,s.summary.base.token,s.unit)==='HYPE','No verified exchange identity for this pair')
 const signal=controller.signal
 const witness=mode==='witnessPosition',compare=mode==='readPosition'
 const from=witness?guard.witness:h.values.reconciler
 if(!compare){
  R.ready(guard,witness)
  check(window.ethereum?.request,'Connect '+from)
  await R.signer(method=>window.ethereum.request({method}),from,c.chain)
  same(id,c)
 }
 const hyper=ChainRegistry.rpc(ChainRegistry.get('hyperevm-'+c.env),signal,undefined,'position')
 const post=R.infoReader(c,BalanceData.post)
 const [sources,anchored]=await Promise.all([
  witness?Position.capture(c,post,account,signal).then(value=>({info:{value}})):R.compare(c,post,account,signal,hyper),
  compare?null:R.anchor(ChainRegistry,s)
 ])
 same(id,c)
 const info=sources.info.value,l1=sources.native?.value
 const display=x=>({source:x.source,network:x.id,account:x.user,positionHYPE:formatUnits(x.position,18),
  freeUSD:formatUnits(x.free,6),observedUTC:new Date(x.time).toISOString(),blockHash:x.hash})
 const review={storedHYPE:formatUnits(s.reported.position,18),info:info?display(info):sources.info.error,
  native:witness?'Not requested · Witness uses Hyperliquid Info':l1?display(l1):sources.native.error,
  driftHYPE:info?formatUnits(info.position-s.reported.position,18):'Unavailable',
  sourcesAgree:witness?'Independent confirmation pending':info&&l1?info.position===l1.position:'Unavailable',
  witness:guard.witness,reconciler:h.values.reconciler,sequence:guard.sequence,
  minimumMarginUSDC:formatUnits(guard.minMargin,6)}
 put('orderView',json(review))
 availability=witness?'Witness · Info only':[
  info?'Info observed':'Info unavailable · '+sources.info.error,
  l1?'HyperEVM L1Read observed':'HyperEVM unavailable · '+sources.native.error,
  info&&l1?(review.sourcesAgree?'Positions match':'Positions differ'):'Comparison incomplete'
 ].join(' · ')
 render()
 if(compare)return
 check(info&&(witness||l1),'Required source unavailable · '+availability)
 const {proof,args}=Position.observation({c,h,guard,info,l1,first:guard.first})
 const method=witness?'attestPosition':'reconcilePosition'
 anchored.hyper=hyper;anchored.post=post
 const lower=witness||proof.free<guard.first.freeMargin?proof.free:guard.first.freeMargin
 review.conservativeMarginUSD=formatUnits(lower,6)
 review.marginStatus=lower<guard.minMargin?'Below minimum · no additional risk':'At or above floor'
 const key=[method,proof.next,guard.first.evidence].join(':')
 return request(anchored,from,h.address,h.iface.encodeFunctionData(method,args),method,{review,proof},key)
}
async function hedge(s,mode){
 const {core,c,contracts,guard,summary,reported}=s,h=contracts.HedgeMandate
 check(h&&core&&s.pin!==legacy,'Requires a hardened mandate and freshly verified Hyperliquid account')
 const m=summary.mandate,account=m.account
 const progressive=s.pin===current||s.pin===prior
 if(progressive)check(contracts.BalancaAMM.values.hedgeMandate===h.address,'Bind the verified mandate in ContractForge first')
 const margin=()=>{
  const value=decimal6('fillMargin')
  check(value<=(core.margin>0n?core.margin/10n**12n:0n),'Margin exceeds observed equity less used margin')
  return value
 }
 if(['witnessMargin','confirmMargin'].includes(mode)){
  check(progressive&&guard.active===ZeroHash&&!core.orders.length&&core.position===reported.position,'Resolve open orders and positions on the latest mandate first')
  const value=margin(),proof={chain:c.chain,mandate:h.address,account,sequence:guard.sequence,position:core.position,freeMargin:value}
  const evidence=keccak256(toUtf8Bytes(json(proof))),witness=mode==='witnessMargin'
  const method=witness?'attestMargin':'updateMargin'
  return request(s,witness?guard.witness:h.values.reconciler,h.address,h.iface.encodeFunctionData(method,[evidence,value]),method,proof,method+':'+evidence+(witness?':'+s.block.height:''))
 }
 if(['recoverHedge','witnessFailure','reportFailure','readFills','endorseFill','reportFill'].includes(mode)){
  const ref=localStorage.getItem('balanca:last:'+c.chain+':'+h.address)
  const cloid=guard.active!==ZeroHash?H.orderId(c.chain,h.address,guard.active):ref
  check(cloid,'No active order. Activity lists recent exchange fills.')
  const result=await core.query('orderStatus',{user:account,oid:cloid})
  const view={cloid,exchangeStatus:result.order?.status||result.status,position:formatUnits(core.position,s.dp),remaining:formatUnits(guard.pending,s.dp)}
  same(s.id,c)
  if(mode==='recoverHedge'){
   const prefix=['balanca:v2',c.chain,getAddress(account)].join(':')+':'
   const key=Object.keys(localStorage).find(k=>k.startsWith(prefix)&&k.endsWith(':writer:'+cloid+':attempt'))
   if(key){
    const a=JSON.parse(localStorage.getItem(key))
    try{view.submission=await Recovery.recoverWriter(s.call,a,$('writerHash').value.trim())}
    catch(e){view.submission=e.message}
   }
   view.next=result.status==='unknownOid'?'No verified order. Preserve exposure. Check the original wallet and exchange before continuing.':'Compare trades and exchange position. Only a matching terminal order can close a proposal.'
  }
  same(s.id,c);put('orderView',json(view))
  const failure=mode==='witnessFailure'||mode==='reportFailure'
  if(guard.active===ZeroHash||(!failure&&result.status!=='order')){
   if(mode==='recoverHedge'||mode==='readFills')return
   throw Error('No terminal order. Keep exposure unchanged.')
  }
  const quarantine=s.pin===current&&summary.paused
  const executed=failure?await Recovery.revertedIOC({call:s.call,chain:c.chain,account,cloid,hash:$('writerHash').value.trim(),
    proposedAt:guard.proposedAt,core,reported:reported.position,pending:guard.pending,paused:summary.paused,quarantine,exchangeStatus:result.status})
   :Recovery.reconcile({result,cloid,core,pending:guard.pending,position:reported.position,dp:s.dp,proposedAt:guard.proposedAt,quarantine})
  same(s.id,c);put('orderView',json({...view,executed}))
  if(mode==='readFills'||mode==='recoverHedge')return
  const {oid,ids,fill,fees,status}=executed
  const proof={chain:c.chain,mandate:h.address,account,proposal:guard.active,cloid,oid,ids,fill,fees,status,block:executed.blockHash}
  if(s.pin===current)proof.pausedRecovery=quarantine
  const evidence=keccak256(toUtf8Bytes(json(proof)))
  const args=[guard.active,evidence,fill,fees,failure?0n:decimal6('fillFunding',true),margin(),true]
  const witness=mode==='endorseFill'||mode==='witnessFailure',method=witness?'attestReport':'report'
  const from=witness?guard.witness:h.values.reconciler
  return request(s,from,h.address,h.iface.encodeFunctionData(method,args),method,{proof,executed,args},method+':'+evidence+':'+guard.sequence+(witness?':'+s.block.height:''))
 }
 check(!summary.paused&&guard.epoch===guard.roleEpoch&&m.expiry>BigInt(Math.floor(Date.now()/1000)),'Paused, rotated or expired mandate')
 if(s.pin===current)check(Position.status(guard,reported,core).valid,'Renew the absolute position and margin in Risk')
 check(reported.position===core.position,'Reconcile the attested position with exchange fills before another order')
 const proposing=mode==='newProposal'
 check(proposing?guard.active===ZeroHash:guard.active!==ZeroHash,proposing?'Reconcile active order first':'Propose and finalize a mandate order first')
 const qty=proposing?amount('hedgeSize',s.dp):abs(guard.pending)
 const order=Recovery.decision({core,base:summary.base.reserves,qty,guard,reported,limit:m.maxOrder,proposing,time:s.block.time,progressive})
 if(proposing){
  const id=keccak256(randomBytes(32))
  return request(s,m.operator,h.address,h.iface.encodeFunctionData('propose',[id,s.revision,order]),'Propose hedge',{id,revision:s.revision,order:formatUnits(order,s.dp),asset:core.coin},'propose:'+s.revision+':'+guard.sequence)
 }
 check(order===guard.pending,'Pending order no longer reduces live residual')
 const t=H.ticket(core,order,amount('hedgePrice',18),h.address,guard.active,c.chain,HedgeOrders.preview)
 const preview={account,coin:core.coin,cloid:t.cloid,exchangeAPI:t.exchange}
 if(c.family==='HyperEVM')preview.hyperEVM={to:t.target,data:t.data}
 put('orderView',json(preview))
 if(mode==='buildOrder')return
 check(c.family==='HyperEVM','CoreWriter requires HyperEVM. See the unsigned Exchange API preview.')
 const status=await core.query('orderStatus',{user:account,oid:t.cloid})
 check(status.status==='unknownOid','Existing exchange order. Reconcile fills first.')
 check(/^0x[0-9a-f]{4,}$/i.test(await s.call('eth_getCode',[t.target,s.block.tag])),'CoreWriter unavailable')
 same(s.id,c);localStorage.setItem('balanca:last:'+c.chain+':'+h.address,t.cloid)
 return request(s,account,t.target,t.data,'Submit HyperEVM IOC',preview,'writer:'+t.cloid,true)
}
function decimal6(id,signed=false){
 const v=$(id).value.trim().replace(',','.')
 check(/^-?\d{1,38}(\.\d{1,6})?$/.test(v)&&(signed||!v.startsWith('-')),'Check '+id+' · up to six decimals')
 return parseUnits(v,6)
}
async function pricing(s,mode){
 const a=s.contracts.BalancaAMM,t=s.block.time/1000
 const onHyper=s.c.l1Read&&H.coinFor(s.c,a.values.base,s.unit)==='HYPE'
 if(mode==='loadPrices'){
  check(onHyper,'L1Read requires the registered WHYPE pair on HyperEVM')
  const r=await ChainRegistry.l1(s.c,'HYPE',controller.signal)
  same(s.id,s.c)
  $('feedOracle').value=formatUnits(r.oracle/10n**12n,6)
  $('feedMark').value=formatUnits(r.mark/10n**12n,6)
  put('protocolAction','HyperEVM L1Read · block '+r.height+(H.withinBand(r.oracle,r.mark)?' · check depth and basis points':' · mark and oracle differ by over 1%. Wait for a valid price before trading.'))
  return
 }
 const reference=mode==='sendReference'
 function bps(id,signed=false){
  const v=$(id).value.trim()
  check(/^-?\d{1,5}$/.test(v)&&Number(v)>=(signed?-32768:0)&&Number(v)<=(signed?32767:65535),'Invalid '+id)
  return Number(v)
 }
 const args=reference?[amount('feedReference',6),t]:[[amount('feedOracle',6),amount('feedMark',6),amount('feedDepth',s.dp),t,
  bps('feedSpread'),bps('feedVolatility'),bps('feedSlippage'),bps('feedFunding',true)]]
 if(!reference)check(H.withinBand(args[0][0],args[0][1]),'This observation fails the AMM mark / oracle limit of 1%. Review the market.')
 if(onHyper&&!reference){
  const r=await ChainRegistry.l1(s.c,'HYPE',controller.signal)
  check(H.withinBand(r.oracle,r.mark),'Current HyperEVM prices differ by over 1%. Read the market again before publishing.')
  for(const [v,p] of [[args[0][0],r.oracle],[args[0][1],r.mark]])check(abs(v*10n**12n-p)*100n<=p,'Sample diverges from current L1Read by over 1%')
 }
 const method=reference?'attest':'observe'
 const from=reference?a.values.verifier:a.values.reporter
 return request(s,from,a.address,a.iface.encodeFunctionData(method,args),method,{args,base:a.values.base,priceDecimals:6},method+':'+t)
}
const positionModes=['readPosition','witnessPosition','confirmPosition','invalidatePosition']
for(const mode of [...positionModes,'loadPrices','sendReference','sendObservation','forgeVerify','openMarket','publishMarket','syncMarket','listMarkets','nextEvents','forgeQuote','approveSwap','sendSwap','newProposal','buildOrder','sendOrder','recoverHedge','witnessFailure','reportFailure','witnessMargin','confirmMargin','readFills','endorseFill','reportFill']){
 $(mode).onclick=async(event)=>{
  if(['loadPrices','sendReference','sendObservation'].includes(mode)&&ChainRegistry.get($('netSelect').value).family==='Elysium'&&
   (!live||live.pin===current))return liquidity.execute(mode)
  if(['forgeQuote','approveSwap','sendSwap'].includes(mode)&&ChainRegistry.get($('netSelect').value).family==='Elysium'&&
   (!live||live.pin===current))return liquidity.execute(mode)
  const financial=['witnessPosition','confirmPosition','invalidatePosition','witnessMargin','confirmMargin','approveSwap','sendSwap','sendReference','sendObservation','newProposal','sendOrder','witnessFailure','reportFailure','endorseFill','reportFill'].includes(mode)
  if(working)return
  const c=ChainRegistry.get($('netSelect').value)
  if(financial)TxReview.start('Review transaction',event===TxReview.refresh)
  working=true
  let restarting=false
  const initial=epoch
  put('protocolAction','');put('orderView','')
  try{
   if(mode==='listMarkets'){
    const id=epoch,entries=(await api(c)).markets
    same(id,c);$('poolList').replaceChildren(...entries.map(r=>new Option(r.address,r.address)))
    if(entries.length)$('openAddress').value=entries[0].address
    put('protocolAction',entries.length?entries.length+' registered markets. Select a pool address to recover.':'No registered market on this network.');return
   }
   if(mode==='nextEvents')check(older,'No older index page available')
   if(positionModes.includes(mode)||live?.pin===current&&['witnessMargin','confirmMargin'].includes(mode)){
    let verified=live
    if(!verified)verified=await refresh(mode)
    else{epoch++;controller?.abort();controller=new AbortController()}
    const id=epoch
    same(id,c)
    check(verified.pin===current&&verified.c===c&&verified.contracts.HedgeMandate,'Verify the bound V4 pair')
    availability='Refreshing position and roles'
    historical('Checking position · other metrics at last verification')
    const s=await R.context(ChainRegistry,verified,controller.signal,id)
    same(id,c)
    observation=s;availability='Position snapshot · '+(c.family==='Elysium'?'HyperEVM is external':'Independent sources')
    historical('Reserves at last verification')
    if(financial)TxReview.stage('Fetching evidence · checking dedicated account')
    if(positionModes.includes(mode))return await positionAction(s,mode)
    check(s.guard.marginFresh,'Renew both position observations first')
    const user=s.reported.account,post=R.infoReader(c,BalanceData.post)
    const [account,fresh]=await Promise.all([Position.capture(c,post,user,controller.signal),R.anchor(ChainRegistry,s)])
    same(id,c)
    fresh.core={orders:[],position:account.position,margin:account.free*10n**12n,observedAt:account.time}
    return await hedge(fresh,mode)
   }
   const s=await refresh(mode)
   if(['loadPrices','sendReference','sendObservation'].includes(mode))await pricing(s,mode)
   if(['forgeQuote','approveSwap','sendSwap'].includes(mode))await swap(s,mode)
   if(['newProposal','buildOrder','sendOrder','recoverHedge','witnessFailure','reportFailure','witnessMargin','confirmMargin','readFills','endorseFill','reportFill'].includes(mode))await hedge(s,mode)
  }catch(e){
   if(e===TxReview.refresh){
    restarting=true;working=false
    return $(mode).onclick(TxReview.refresh)
   }
   if(financial)TxReview.failure(e)
   if(c.key===$('netSelect').value&&epoch===initial+(mode==='listMarkets'?0:1)){
    if(e.security||e.message==='Wrong RPC network'){
     controller?.abort();live=archive=observation=null
     dashboard.clear();availability='Security mismatch · '+e.message;render()
     put('protocolSource','Invalid deployment · verification required')
    }else if(positionModes.includes(mode)||historyReason==='Refreshing'){
     availability=e.temporary?'Temporarily unavailable · '+e.message:e.message
     historical(e.temporary?'Temporarily unavailable':'Refresh required')
     if(live)put('forgeStatus','Historical snapshot · '+availability)
    }
    if(!live&&!$('settingsDialog').open&&['homeTab','balanceTab'].includes(tab))dashboard.settings()
    if(!live)put('forgeStatus','Not verified · '+e.message)
    put('protocolAction',e.message)
   }
  }finally{if(!restarting)working=false}
 }
}
render()

restore()
startData()

require('./language236.cjs').translate()
