// Live views only. The Strategy simulator owns a different DOM tree and data source.
const {formatUnits,parseUnits}=require('ethers')
const H=require('./hypercore.cjs')
const Position=require('./positions.cjs')
const MarketView=require('./live-model.cjs')
const dash='—'
const abs=n=>n<0n?-n:n
function display(n,dp,places=4){
 if(n==null)return dash
 const [integer,frac='']=formatUnits(abs(n),dp).split('.')
 const tail=frac.slice(0,places).replace(/0+$/,'')
 return (n<0n?'−':'')+(n&&integer==='0'&&!tail?'<0.'+'0'.repeat(places-1)+'1':
  integer.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(tail?'.'+tail:''))
}
const price=n=>n==null?dash:'$'+display(n,18,6)
function dollars(v,dp){
 if(v==null)return dash
 const s=display(abs(v),dp,2)
 return (v<0n?'−':'')+'$'+(s.startsWith('<')?s:s.includes('.')?s.padEnd(s.indexOf('.')+3,'0'):s+'.00')
}
// A deposit is not profit. Plot marked reserves and confirmed closing P&L separately.
// Never substitute differences in NAV, mandate reports, orders or a simulated benchmark.
function snapshotRow(row,s){
 try{
  const d=JSON.parse(row.body)
  if(!s||!d||BigInt(d.unit)!==s.unit)return
  if(!['base','quote'].every(k=>d[k]?.token?.toLowerCase()===s.summary[k].token.toLowerCase()&&BigInt(d[k].reserves)>=0n))return
  if(d.nav!=null){
   const base=BigInt(d.base.reserves),mark=BigInt(d.mark??0)
   if(base>0n&&mark<=0n||base*mark/s.unit+BigInt(d.quote.reserves)!==BigInt(d.nav))return
  }
  if(d.indicative){
   const i=d.indicative
   if(i.source!=='Hyperliquid Info'||!Number.isSafeInteger(i.received)||!Number.isSafeInteger(i.started)||
      Math.abs(row.stamp-i.received)>15000||Math.abs(row.stamp-i.started)>15000||
      BigInt(i.mark18)<=0n||BigInt(d.base.reserves)*BigInt(i.mark18)/10n**30n+BigInt(d.quote.reserves)!==BigInt(i.value))return
  }
  return d
 }catch{ return }
}
function series(snapshot,archive,hours,now=Date.now()){
 const pool=[],hedge=[],quiet=[],net=[],coverage=[],cutoff=now-hours*3600000
 if(!snapshot)return {pool,hedge}
 for(const row of [...(archive?.history||[])].reverse()){
  const t=row?.stamp
  if(!Number.isSafeInteger(t)||t<cutoff||t>now||t<pool.at(-1)?.t)continue
  const data=snapshotRow(row,snapshot)
  if(data?.plan){
   for(const [k,points] of [['net',net],['ratioBps',coverage]]){
    if(/^-?\d+$/.test(data[k])){
     if(t===points.at(-1)?.t)points.pop()
     points.push({t,value:BigInt(data[k])})
    }
   }
   if(data.noHypeFills24h===true&&t!==quiet.at(-1)?.t)quiet.push({t,value:0n})
  }
  const point=data?.nav??data?.indicative?.value
  if(point==null)continue
  // D1 is ordered by height descending. Keep the highest block in each second.
  if(t===pool.at(-1)?.t)pool.pop()
  pool.push({t,value:BigInt(point)})
 }
 let sum=0n
 const seen=new Set()
 for(const fill of [...(snapshot.core?.rows||[])].sort((a,b)=>a.time-b.time)){
  const t=fill.time
  if(!Number.isSafeInteger(t)||t<cutoff||t>now||fill.coin!==snapshot.core.coin)continue
  if(!/^\d+$/.test(String(fill.tid)))return {pool,hedge:[]}
  if(seen.has(String(fill.tid)))continue
  seen.add(String(fill.tid))
  if(!/^-?\d{1,38}(?:\.\d{1,18})?$/.test(String(fill.closedPnl)))return {pool,hedge:[]}
  sum+=parseUnits(String(fill.closedPnl),18)
  if(t===hedge.at(-1)?.t)hedge.at(-1).value=sum
  else hedge.push({t,value:sum})
 }
 if(!hedge.length&&quiet.length)hedge.push(...quiet)
 return net.length||coverage.length?{pool,hedge,net,coverage}:{pool,hedge}
}
function valuation(s,now=Date.now()){
 if(!s)return {}
 const observed=s.core&&Position.fresh(s.core.observedAt,now)
 const status=s.guard.maxAge&&s.reported?Position.status(s.guard,s.reported,s.core,now):null
 const exposure=observed&&(!status||(status.valid&&status.matches))?H.exposure(s.summary.base.reserves,s.core.position):null
 const fresh=now<=s.priceUntil&&s.mark>0n
 const nav=fresh?s.summary.base.reserves*s.mark/s.unit+s.summary.quote.reserves:null
 return {nav,status,exposure,observed,fresh}
}
function plot(svg,points,dp,color,empty,axis=dollars){
 const w=svg.clientWidth,h=svg.clientHeight
 svg.replaceChildren()
 if(!w||!h)return
 const mini=!empty,x0=mini?0:Math.min(80,w*.19),x1=mini?w:w-21,y0=mini?2:22,y1=mini?h-2:h-29
 const draw=(tag,attrs,text,parent=svg)=>{
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [name,v] of Object.entries(attrs))node.setAttribute(name,v)
  if(text!=null)node.textContent=text
  parent.append(node)
  return node
 }
 const start=points[0]?.t,end=points.at(-1)?.t,ready=points.length>1&&end>start
 const values=points.map(p=>p.value)
 const lo=values.reduce((a,b)=>a<b?a:b,values[0]),hi=values.reduce((a,b)=>a>b?a:b,values[0])
 if(!mini){
  for(let i=0;i<5;i++){
   const y=y0+(y1-y0)*i/4
   draw('path',{stroke:'var(--line)','stroke-dasharray':'4 4',d:'M'+x0+' '+y+'H'+x1})
   if(!ready)continue
   if(hi!==lo||i===2){
    const price=hi-(hi-lo)*BigInt(i)/4n
    const label=axis(price,dp)
    const short=label.length>9?new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3}).format(Number(formatUnits(price,dp))):label
    const tick=draw('text',{x:1,y:y+4,style:'font-size:'+(w<440?10:11)+'px'},short)
    draw('title',{},label,tick)
   }
   if(w>=440||i%2===0){
    const t=new Date(start+(end-start)*i/4)
    draw('text',{x:x0+(x1-x0)*i/4,y:h-6,'text-anchor':'middle'},t.toISOString().slice(11,16))
   }
  }
 }
 if(points.length===1){
  const point=points[0],label=axis(point.value,dp)+' · Collecting history'
  draw('circle',{cx:(x0+x1)/2,cy:(y0+y1)/2,r:mini?2:4,fill:color,'data-series':'observed'})
  if(!mini)draw('text',{x:(x0+x1)/2,y:(y0+y1)/2+23,'text-anchor':'middle'},label)
  draw('title',{},label+' · '+new Date(point.t).toISOString())
  return
 }
 if(!ready){
  if(mini){
   draw('path',{stroke:'var(--line)','stroke-dasharray':'4 4',d:'M0 '+h/2+'H'+w})
  }else{
   const x=(x0+x1)/2
   draw('rect',{x:x-Math.min(121,(x1-x0)/2),y:(y0+y1)/2-15,width:Math.min(242,x1-x0),height:30,rx:7,fill:'var(--card)'})
   draw('text',{x,y:(y0+y1)/2+4,'text-anchor':'middle'},empty)
  }
  return
 }
 const gradient='fade'+svg.id
 const grad=draw('linearGradient',{id:gradient,x2:0,y2:1},null,draw('defs',{}))
 for(const [offset,opacity] of [[0,.22],[1,.01]])draw('stop',{offset,'stop-color':color,'stop-opacity':opacity},null,grad)
 let cy
 const path=points.map(({t,value},i)=>{
  const x=x0+(x1-x0)*(t-start)/(end-start)
  cy=lo===hi?(y0+y1)/2:y1-(y1-y0)*Number((value-lo)*1000000n/(hi-lo))/1e6
  return (i?'L':'M')+x.toFixed(2)+' '+cy.toFixed(2)
 }).join('')
 draw('path',{fill:'url(#'+gradient+')',d:path+'V'+y1+'H'+x0+'Z'})
 draw('path',{d:path,stroke:color,'stroke-width':mini?1.6:2.3,fill:'none','stroke-linejoin':'round','data-series':'observed'})
 if(!mini){
  draw('circle',{cx:x1,cy,r:4,fill:color})
  draw('title',{},axis(lo,dp)+' to '+axis(hi,dp)+' · '+points.length+' observations · UTC')
 }
}
function mount(checkQuote){
 const $=id=>document.getElementById(id)
 const put=(id,value)=>$(id).textContent=value
 const modal=$('settingsDialog')
 let current,archive,coin,projection,waiting='',hours=24,selected='pool',buy=false,requestId=0,quoteTimer
 function settings(){
  $('forgePanel').open=true
  $('settingsResult').append($('responses'))
  if(!modal.open)modal.showModal()
 }
 modal.addEventListener('close',()=>$('deskResult').append($('responses')))
 $('protocolSettings').onclick=$('loadMarket').onclick=settings
 $('closeSettings').onclick=()=>modal.close()
 $('marketRefresh').onclick=$('quickRefresh').onclick=()=>projection||waiting?window.dispatchEvent(new Event('balanca-refresh-data')):current||$('forgeManifest').files.length?$('forgeVerify').click():settings()
 $('earlierEvents').onclick=()=>$('nextEvents').click()
 const steady=require('./intent-route239.cjs').stable?require('./renew2311a.cjs').mount({$,state:()=>({projection,buy}),display,price}):null
 function resetQuote(preserve=false){
  steady?.reset(true,preserve)
  if(preserve&&steady){preview();return}
  clearTimeout(quoteTimer);clearTimeout(expiry2311);requestId++
  projection=current=archive=null;waiting=''
  $('deskAmount').value=''
  $('forgeSize').value=''
  buy=false;flip()
 }
 function clear(){
  resetQuote()
  if(modal.open)modal.close()
  $('deskResult').append($('responses'))
  hours=24;selected='pool'
  for(const id of ['positionPanel','liveHedge','livePricing'])$(id).open=false
 }
 function details(open){
  $('deskDecisionDetail').hidden=!open
  $('deskDecisionMore').setAttribute('aria-expanded',String(open))
  put('deskDecisionMore',open?'Hide details ↑':'View details ↗')
 }
 $('riskShortcut').onclick=()=>{
  $('riskTab').click()
  $('positionPanel').open=true
  $('positionPanel').scrollIntoView({block:'center'})
  $('positionPanel').querySelector('summary').focus({preventScroll:true})
 }
 $('deskDecisionMore').onclick=()=>details($('deskDecisionDetail').hidden)
 function tab(key){
  details(key==='riskTab')
  $('liquidityActions').hidden=key!=='readTab'
  $('riskActions').hidden=key!=='riskTab'
  $('tradingActions').hidden=key!=='tradeTab'
  $('deskOperations').hidden=!['readTab','riskTab','tradeTab'].includes(key)
  $('activityFeed').hidden=!['tradeTab','eventsTab','riskTab'].includes(key)
  $('marketSummary').hidden=key==='balanceTab'||key==='eventsTab'
  put('activityHeading',key==='tradeTab'?'Swap history':key==='riskTab'?'Risk activity':document.documentElement.lang==='pt-BR'?'Atividade do protocolo':'Protocol activity')
  // Keep trading and reconciliation adjacent to their context even with long histories.
  const dock=$('summaryDock')
  if(key==='eventsTab')dock.append($('marketSummary'),$('activityFeed'),$('deskOperations'))
  else dock.append($('marketSummary'),$('deskOperations'),$('activityFeed'))
 }
 function charts(){
  if(!$('deskStrategy').getClientRects().length)return
  const ledger=projection?.market
  const history=ledger?{unit:10n**18n,summary:ledger,core:{coin:'HYPE',rows:projection.fills?.rows||[]}}:current
  const points=series(history,archive,hours)
  if(ledger&&!projection.atomic&&projection.nav!=null&&projection.freshInfo&&projection.stamp>=(points.pool.at(-1)?.t||0)&&
    Math.abs(ledger.stamp-projection.stamp)<=15000){
   if(projection.stamp===points.pool.at(-1)?.t)points.pool.pop()
   points.pool.push({t:projection.stamp,value:projection.nav})
  }
  if(!points[selected])selected='pool'
  const pnl=projection?MarketView.realized(projection,hours):points.hedge.at(-1)?.value
  put('deskPnl',dollars(pnl,18))
  put('pnlScope',pnl!=null?' · Hedge fills':'')
  $('deskPnl').title='Gross realized P&L from returned Hyperliquid fills over '+hours+'h. Excludes funding, fees, pool returns and open P&L.'
  $('deskPnl').classList.toggle('loss',pnl<0n)
  for(const [key,id] of [['pool','plotPool'],['hedge','plotHedge']])$(id).setAttribute('aria-pressed',String(selected===key))
  for(const b of $('deskPeriods').children)b.setAttribute('aria-pressed',String(parseInt(b.textContent)===hours))
  const green='var(--green)',purple='var(--lilac)'
  plot($('deskPoolMini'),points.pool,6,green)
  plot($('deskPnlMini'),points.hedge,18,purple)
  const chart={net:['Net exposure · HYPE',18,(x,d)=>display(x,d,6)],coverage:['Hedge ratio · %',2,(x,d)=>display(x,d,2)+'%']}[selected]
  const desc=chart?chart[0]:selected==='pool'?'Pool value · USDC including capital flows and indicative Hyperliquid marks':'Realized P&L · returned hedge fills only, before fees and funding'
  $('deskStrategyPlot').setAttribute('aria-label',desc+' · '+hours+'h · UTC')
  plot($('deskStrategyPlot'),points[selected],chart?chart[1]:selected==='pool'?6:18,selected==='pool'?green:purple,
   projection&&!ledger?(projection.atomic?'V5 ledger pending':projection.key==='mainnet'?'No V4 deployment':'Pool data unavailable'):!history?waiting||'No verified market':
   selected==='coverage'?(projection?.risk?.held===0n?'No inventory to hedge':'Waiting for verified hedge ratio'):
   selected==='net'?'Waiting for verified exposure':selected==='pool'?'Waiting for pool history':pnl===0n&&!points.hedge.length?'No settled fills':'Waiting for fill history',chart?.[2])
 }
 for(const [id,metric,label] of [['deskExposure','net','Net exposure'],['deskRatio','coverage','Hedge ratio']]){
  const el=$(id)
  el.onclick=()=>{if(projection?.atomic){selected=metric;charts()}}
  el.onkeydown=e=>{if(projection?.atomic&&['Enter',' '].includes(e.key)){e.preventDefault();el.click()}}
  el.dataset.chartLabel=label
 }
 $('plotPool').onclick=()=>{selected='pool';charts()}
 $('plotHedge').onclick=()=>{selected='hedge';charts()}
 for(const b of $('deskPeriods').children)b.onclick=()=>{hours=parseInt(b.textContent);charts()}
 new ResizeObserver(charts).observe($('deskStrategyPlot'))
 function flip(){
  const atomicBuy=projection?.atomic&&buy
  const incoming=$(atomicBuy?'quoteBox':'baseBox').querySelector('div')
  const outgoing=$(atomicBuy?'baseBox':'quoteBox').querySelector('div')
  if(!$('deskAmount').parentNode.isSameNode(incoming)){
   incoming.prepend($('deskAmount'));outgoing.prepend($('deskReceive'))
  }
  $('deskAmount').setAttribute('aria-label',atomicBuy?'You pay · USDC maximum':buy?'You receive · WHYPE':'You pay · WHYPE')
  if(projection?.atomic){
   $('forgeDirection').value=buy?'buy':'sell'
   $('forgeSize').parentNode.firstChild.textContent=buy?'USDC maximum ':'WHYPE amount '
  }else $('forgeSize').parentNode.firstChild.textContent='WHYPE amount '
  const pt=projection?.atomic&&document.documentElement.lang==='pt-BR'
  const pay=pt?'Você paga':'You pay',receive=pt?'Você recebe':'You receive'
  put('baseSide',buy?receive:pay)
  put('quoteSide',buy?pay:receive)
  put('deskReview',pt?'Revisar swap':'Review swap')
  const arrow=$('deskDownArrow')
  const first=$(buy?'quoteBox':'baseBox'),last=$(buy?'baseBox':'quoteBox')
  if(arrow.previousElementSibling!==first||arrow.nextElementSibling!==last){arrow.before(first);arrow.after(last)}
 }
 function breakdown(q){
  const s=current, {fresh,exposure}=valuation(s)
  put('deskReceive',q?formatUnits(buy?q.input:q.output,6):dash)
  const cost=$('deskCosts')
  cost.replaceChildren()
  const rows=[['Reference price',fresh?dollars(s.mark,6):dash],
   ['Gross value',q?display(buy?q.input-q.fee:q.output+q.fee,6,6)+' USDC':dash],
   ['Pool fee',q?display(q.fee,6,6)+' USDC':dash],
   ['Available '+(buy?coin:'USDC'),s?display(buy?s.summary.base.available:s.summary.quote.available,buy?s.dp:6):dash],
   ['Max swap',s?display(s.summary.rolesAndLimits.maxSize,s.dp)+' '+coin:dash],
   ['Effective price',q?display((buy?q.input:q.output)*s.unit/amount(),6,6)+' USDC':dash]]
  for(const [k,v] of rows){
   const dt=document.createElement('dt'),dd=document.createElement('dd')
   dt.textContent=k;dd.textContent=v;cost.append(dt,dd)
  }
  put('deskRiskText',!s?'Unverified':s.summary.paused?'Paused':s.guard.riskBreach?'Review limits':exposure?'See Risk':'Unconfirmed')
 }
 const amount=()=>parseUnits($('deskAmount').value.trim().replace(',','.'),current.dp)
 let expiry2311
 function indicate(){
  clearTimeout(expiry2311)
  const output=$('deskReceive')
  if(output.dataset?.frameOnly)delete output.dataset.frameOnly
  const x=projection,s=x.market,br=document.documentElement.lang==='pt-BR'
  let q,invalid=false,n,net
  const input=$('deskAmount').value.trim().replace(',','.')
  if(input)try{
   if(!/^\d+(?:\.\d{1,18})?$/.test(input)||input.length>70)throw Error()
   if(x.atomic)net=require('./intent-route239.cjs').display(x,input,buy,()=>{
    if(projection===x&&$('deskAmount').value.trim().replace(',','.')===input)indicate()
   },br)
   if(net?.estimate){
    const {value,fee,until}=net.estimate
    output.dataset.frameOnly='true'
    output.removeAttribute('title')
    put('deskReceive',display(value,6,6))
    $('deskCosts').replaceChildren()
    put('deskRiskText',br?'Profundidade pendente':'Depth pending')
    put('liveQuoteStatus',(br?'Estimativa V5 · conferindo livro e risco · executor incluído ':'V5 estimate · checking depth and risk · executor included ')+formatUnits(fee,18)+' WHYPE')
    expiry2311=setTimeout(()=>{
     if(projection!==x||buy||output.dataset.frameOnly!=='true'||$('deskAmount').value.trim().replace(',','.')!==input)return
     delete output.dataset.frameOnly
     put('deskReceive',dash)
     put('liveQuoteStatus',br?'Estimativa vencida':'Estimate expired')
    },Math.max(0,until-Date.now()-500))
    return
   }
   if(net?.waiting||net?.overBudget)throw Error('FEE')
   n=net?.size??(x.atomic?require('./payment236.cjs').input(input,buy,x).size:parseUnits(input,18))
   if(n<=0n)throw Error()
   q=net?.pool?{...net.book,...net.pool}:MarketView.indicative(x,n,buy)??require('./valuation237.cjs').valuation(x,n,buy)
  }catch(error){
   invalid=true
   if(typeof PROMMX_PARALLEL2311!=='undefined'&&PROMMX_PARALLEL2311&&x.atomic&&error.message==='DEPTH')
    net={overBudget:br?'Aguardando profundidade verificada do livro.':'Waiting for verified book depth.'}
  }
  put('deskReceive',q?buy&&x.atomic?formatUnits(n,18):display(q.value,6,6):dash)
  if(typeof PROMMX_PARALLEL2311!=='undefined'&&PROMMX_PARALLEL2311&&net?.until){
   const side=buy
   expiry2311=setTimeout(()=>{
    if(projection!==x||buy!==side||$('deskAmount').value.trim().replace(',','.')!==input)return
    put('deskReceive',dash)
    $('deskReceive').removeAttribute('title')
    $('deskCosts').replaceChildren()
    put('liveQuoteStatus',br?'Cotação vencida. Atualize antes de revisar.':'Quote expired. Refresh before reviewing.')
    if(!document.hidden&&$('homeTab').getAttribute('aria-pressed')==='true'&&document.activeElement===$('deskAmount'))indicate()
   },Math.max(0,net.until-Date.now()-495))
  }
  const b=MarketView.valid(x.book?.time,Date.now())?x.book:null,ref=q?.markOnly?q.price:buy?b?.ask:b?.bid
  const fee=s?.fee!=null?display(s.fee,2,2)+'%':dash
  const available=s?display(buy?s.base.available:s.quote.available,buy?18:6):dash
  const cost=$('deskCosts')
  cost.replaceChildren()
  const rows=[[q?.markOnly?'Mark only':'Reference price',price(ref)],['Gross value',q?'$'+display(q.gross,6,6):dash],
   ['Pool fee',q?.fee!=null?display(q.fee,6,6)+' USDC':fee],['Available '+(buy?'WHYPE':'USDC'),available],
   ['Max swap',s?.cap!=null?display(s.cap,18)+' WHYPE':dash],
   [q&&!q.markOnly?'Slip / impact':'Mark / oracle',q&&!q.markOnly?String(q.slippage)+' bps / '+price(q.impact):price(x.mark)+' / '+price(x.oracle)]]
  if(net?.pool){
   rows[1]=[br?'Para o AMM':'To AMM',net.costs.tradedText]
   rows[2][0]=br?'Taxa da pool':'Pool fee'
   rows[0]=[br?'Preço V5':'V5 price',price(net.pool.price)]
   rows[rows.length-1]=[br?'Deslizamento / impacto':'Slippage / impact','0.50% / '+require('../automation/live239/execution-price.cjs').impact(net.pool)]
   rows.push([br?'Livro externo com taxa':'External book with fee',formatUnits(net.book.value,6)+' USDC'])
   rows.push([br?'Diferença V5 e livro':'V5 minus book',(net.difference>0n?'+':'')+formatUnits(net.difference,6)+' USDC'])
  }
  if(net?.label)rows.splice(2,0,[br?'Executor incluído':'Executor included',
   net.label+(net.costs?' · '+net.costs.percentage:'')])
  if(net?.costs){
   rows.push([br?'Gas est. do executor':'Est. executor gas',net.costs.gasText])
   rows.push([br?'Débito total est.':'Est. total debit',net.costs.totalText])
  }
  for(const [name,v] of rows){
   const dt=document.createElement('dt'),dd=document.createElement('dd')
   dt.textContent=name;dd.textContent=v;cost.append(dt,dd)
  }
  const reason=!s?'No verified pool':s.paused?'Paused':s.cap!=null&&n>s.cap?'Above cap':x.atomic?'Check V5 quote':'Check V4 quote'
  if(x.atomic&&buy&&q&&!net?.costs){
   const dt=document.createElement('dt'),dd=document.createElement('dd')
   dt.textContent='USDC budget';dd.textContent='Only the signed input is spent'
   cost.append(dt,dd)
  }
  const margin=x.atomic&&n&&x.matched&&x.position!=null&&x.free!=null&&s?.minimum!=null&&
   MarketView.valid(x.accountTime,Date.now())&&x.free<s.minimum
  let warning=reason
  if(!s?.paused&&margin&&typeof s.base?.reserves==='bigint'){
   const before=s.base.reserves+x.position,after=before+(buy?-n:n)
   if(before*after<0n||abs(after)>=abs(before))warning='Insufficient margin for increased exposure'
  }
  put('deskRiskText',warning)
  const source=net?.pool?'V5 · WHYPE/USDC':q?.markOnly?'Indicative mark only · insufficient depth · '+x.quality:!q?'Indicative':q.fee!=null?'Indicative · L2 + fee':'Indicative · L2 only'
  const costWarning=net?.costs?.warning
  put('liveQuoteStatus',net?.overBudget||costWarning&&costWarning+' · '+warning|| (net?.waiting?(document.documentElement.lang==='pt-BR'?'Aguardando taxa verificada do executor':'Waiting for verified executor fee'):invalid?x.atomic&&buy?'Enter a USDC budget (6 decimals). Waiting for a fresh V5 price and fee.':'Enter a positive WHYPE amount.':input&&!q?require('./depth237a.cjs').issue(x,n,buy):
   source+' · '+warning+(x.atomic?'':' · No gas estimate')))
  $('deskReceive').title=net?.pool?'V5 · '+formatUnits(net.pool.value,6)+' USDC':q?.markOnly?'Mark valuation only. Depth unavailable. Not executable.':q?'Hyperliquid perpetual depth, separate from AMM reserves. VWAP '+display(q.price,18,6)+' USD. Not executable.':'No executable quote'
 }
 function preview(){
  const id=++requestId,s=current
  clearTimeout(quoteTimer)
  clearTimeout(expiry2311)
  if($('deskReceive').dataset?.frameOnly)delete $('deskReceive').dataset.frameOnly
  if(steady?.render())return
  if(projection)return indicate()
  $('deskReceive').removeAttribute('title')
  breakdown()
  if(!s){
   put('liveQuoteStatus','Load a verified market to quote.')
   // The default side before projection is pay WHYPE. Never infer that a
   // pre-projection buy input (receive WHYPE) is a USDC spending limit.
   if(typeof PROMMX_PARALLEL2311!=='undefined'&&PROMMX_PARALLEL2311&&!buy){
    const raw=$('deskAmount').value.trim().replace(',','.')
    const same=()=>requestId===id&&!projection&&!current&&!buy&&!document.hidden&&
     $('netSelect').value==='mainnet'&&location.search==='?v5=99901'&&location.hash==='#mainnet/overview'&&
     $('deskAmount').value.trim().replace(',','.')===raw
    if(same()&&/^\d+(?:\.\d{1,18})?$/.test(raw)&&raw.length<=70){
     const pt=document.documentElement.lang==='pt-BR'
     const out=$('deskReceive')
     put('liveQuoteStatus',pt?'Consultando o V5…':'Reading V5…')
     require('./intent-route239.cjs').firstSale(raw).then(v=>{
      if(!same()||!v||v.until<=Date.now()+500)return
      out.dataset.frameOnly='true'
      put('deskReceive',display(v.value,6,6))
      put('liveQuoteStatus',(pt?'Estimativa V5 · conferindo livro e risco · executor incluído ':'V5 estimate · checking depth and risk · executor included ')+formatUnits(v.fee,18)+' WHYPE')
      expiry2311=setTimeout(()=>{
       if(id!==requestId||out.dataset.frameOnly!=='true')return
       delete out.dataset.frameOnly
       put('deskReceive',dash)
       put('liveQuoteStatus',pt?'Estimativa vencida':'Estimate expired')
      },v.until-Date.now()-500)
     }).catch(()=>{if(same())put('liveQuoteStatus',pt?'Aguardando dados verificados':'Waiting for verified market data')})
    }
   }
   return
  }
  const text=$('deskAmount').value.trim().replace(',','.')
  if(!text){put('liveQuoteStatus','Enter the base amount to preview.');return}
  if(!/^\d+(?:\.\d+)?$/.test(text)||text.length>70){put('liveQuoteStatus','Enter a positive decimal amount.');return}
  if(s.summary.paused){put('liveQuoteStatus','Market paused.');return}
  try{checkQuote(s)}catch(e){put('liveQuoteStatus',e.message);return}
  if(!valuation(s).fresh||Date.now()>s.block.time+15000||Date.now()>s.depthUntil){put('liveQuoteStatus','Refresh the market before quoting.');return}
  put('liveQuoteStatus','Reading the AMM quote…')
  quoteTimer=setTimeout(async()=>{
   try{
    const n=amount()
    if(n<=0n||n>s.summary.rolesAndLimits.maxSize)throw Error()
    const [q]=await s.contracts.BalancaAMM.read('quote',[buy,n])
    if(id!==requestId||s!==current)return
    checkQuote(s)
    if(!valuation(s).fresh||Date.now()>s.block.time+15000||Date.now()>s.depthUntil)throw Error()
    breakdown(q);put('liveQuoteStatus','Preview at block '+s.block.height+' · Review in Trading.')
   }catch{if(id===requestId)put('liveQuoteStatus','Quote unavailable. Check amount, prices and risk limits.')}
  },300)
 }
 function quoteInput(){
  preview()
  if($('homeTab').getAttribute('aria-pressed')==='true'&&$('netSelect').value!=='simulation'){
   $('forgeDirection').value=buy?'buy':'sell'
   $('forgeSize').value=$('deskAmount').value
  }
 }
 $('deskAmount').oninput=quoteInput
 $('deskDownArrow').onclick=()=>{
  if(projection?.atomic)$('deskAmount').value=''
  buy=!buy;flip();quoteInput()
 }
 $('forgeDirection').addEventListener('input',()=>{
  if(!projection?.atomic)return
  buy=$('forgeDirection').value==='buy'
  $('deskAmount').value=$('forgeSize').value=''
  flip();preview()
 })
 $('forgeSize').addEventListener('input',()=>{
  if(!projection?.atomic)return
  buy=$('forgeDirection').value==='buy'
  $('deskAmount').value=$('forgeSize').value
  flip();preview()
 })
 $('deskReview').onclick=()=>{
  if(steady&&!steady.canReview())return
  if(!current&&!projection&&!$('forgeManifest').files.length){
   const key=$('netSelect').value
   if(!['testnet','mainnet'].includes(key)||!require('./atomic232.cjs').selected(ChainRegistry.get(key))){settings();return}
  }
  $('forgeDirection').value=buy?'buy':'sell'
  $('forgeSize').value=$('deskAmount').value
  if($('forgeSize').value.trim()&&ChainRegistry.get($('netSelect').value).family==='Elysium'){
   $('forgeQuote').click()
   return
  }
  $('tradeTab').click()
  $('swapPreview').scrollIntoView({block:'center'})
  $($('forgeSize').value?'forgeTrader':'forgeSize').focus({preventScroll:true})
 }
 function project(x,c){
  waiting='';current=null;projection=x;archive=x.archive;coin='WHYPE'
  const s=x.market,r=x.risk,b=MarketView.valid(x.book?.time,Date.now())?x.book:null,ratio=r?.coverageInventoryBps
  put('pairHeading','WHYPE / USDC');put('baseName','WHYPE')
  for(const id of ['baseGlyph','swapGlyph'])put(id,'W')
  put('settingsNetwork',c.family+' '+c.name+' · Chain '+c.chain)
  put('marketState',s?s.paused?'Paused':'Open':x.key==='mainnet'?'Market data only':'Pool unavailable')
  for(const id of ['deskExposure','deskRatio']){
   const el=$(id)
   if(x.atomic){el.tabIndex=0;el.setAttribute('role','button');el.title='Show history · '+el.dataset.chartLabel;el.style.cursor='pointer'}
   else for(const a of ['role','tabindex','title','style'])el.removeAttribute(a)
  }
  put('deskPool',dollars(x.nav,6))
  put('deskExposure',r?.net!=null?display(r.net,18)+' HYPE':dash)
  put('deskRatio',ratio!=null?display(ratio,2,2)+'%':r?.held===0n?'N/A':dash)
  $('deskDonut').setAttribute('aria-label',ratio!=null?'Hedge ratio '+$('deskRatio').textContent:r?.held===0n?'No inventory to hedge':'Hedge ratio unavailable')
  for(const id of ['deskDonut','deskRiskBars'])$(id).style.setProperty('--ratio',Math.min(100,Number(ratio??0n)/100)+'%')
  put('swapCap',s?.cap!=null?display(s.cap,18)+' WHYPE':dash)
  put('deskDepth',b?display(b.bidSize+b.askSize,18,2)+' HYPE':dash)
  put('deskResidualValue',r?.net!=null?display(r.net,18)+' HYPE':dash)
  put('deskResidual',r?.net!=null?'Spot + observed perp':'Position unavailable')
  put('deskDecisionNote',!s?'Market data only · no verified pool':x.position==null?'Hold · no current position':s.paused?'Hold · paused · '+x.quality:'Read only · '+x.quality)
  put('deskDecisionText',(s?'Inventory '+display(r.held,18)+' WHYPE · target '+display(r.target,18)+' WHYPE · residual vs target '+display(r.residual,18)+' HYPE. ':'')+
   'Only observed positions affect net exposure. Pending orders do not count as fills. Open Risk to review sources.')
  flip();charts();preview()
 }
 function update(s,history,c,reading=''){
  waiting=reading;projection=null
  current=s;archive=history
  const v=valuation(s)
  const r=v.exposure
  coin=s?H.coinFor(c,s.summary.base.token,s.unit)?'WHYPE':s.summary.base.token.slice(0,6)+'…'+s.summary.base.token.slice(-4):
    c.family==='Arc'?'Base':'WHYPE'
  put('pairHeading',coin+' / USDC')
  put('baseName',coin)
  for(const id of ['baseGlyph','swapGlyph'])put(id,coin==='WHYPE'?'W':'•')
  put('settingsNetwork',c.family+' '+c.name+' · Chain '+c.chain)
  put('marketState',s?s.summary.paused?'Paused':'Block '+s.block.height:waiting||'No market loaded')
  put('deskPool',dollars(v.nav,6))
  put('deskExposure',r?display(r.residual,s.dp)+' HYPE':dash)
  put('deskRatio',r?.ratio||dash)
  const ratio=r&&r.absolute?Number(-s.core.position*10000n/r.absolute)/100:0
  for(const id of ['deskDonut','deskRiskBars'])$(id).style.setProperty('--ratio',Math.min(100,Math.max(0,ratio))+'%')
  $('deskDonut').setAttribute('aria-label',r?'Hedge ratio '+r.ratio:'Hedge ratio unavailable')
  put('swapCap',s?display(s.summary.rolesAndLimits.maxSize,s.dp)+' '+coin:dash)
  put('deskDepth',s?.depth!=null&&Date.now()<=s.depthUntil?display(s.depth,s.dp)+' '+coin:dash)
  put('deskResidualValue',r?display(r.residual,s.dp)+' HYPE':dash)
  put('deskResidual',r?'After observed fills':'Awaiting verification')
  put('deskDecisionNote',!s?waiting||'Load a verified market in Protocol Settings.':v.status&&!v.status.matches?v.status.label:
   !r?'Position unavailable or expired. Check Risk.':s.guard.riskBreach?'Review the mandate limits in Risk.':'Based on confirmed position data.')
  put('deskDecisionText',!s?'Import a manifest or recover the pool in Protocol Settings. Confirm the dedicated account, position and free margin before trading. Pending orders never count as protection. Compare both sources after a liquidation.':
    'Position and margin are checked independently. Pending orders never reduce exposure. Open Risk for verification and recovery.')
  flip();charts();preview()
 }
 return {clear,tab,update,settings,resetQuote,project}
}
module.exports={mount,series,valuation,display,dollars,snapshotRow}
