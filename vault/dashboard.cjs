// Live views only. The Strategy simulator owns a different DOM tree and data source.
const {formatUnits,parseUnits}=require('ethers')
const H=require('./hypercore.cjs')
const Position=require('./positions.cjs')
const dash='—'
const abs=n=>n<0n?-n:n
function display(n,dp,places=4){
 if(n==null)return dash
 const [integer,frac='']=formatUnits(abs(n),dp).split('.')
 const tail=frac.slice(0,places).replace(/0+$/,'')
 return (n<0n?'−':'')+(n&&integer==='0'&&!tail?'<0.'+'0'.repeat(places-1)+'1':
  integer.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(tail?'.'+tail:''))
}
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
  if(d.nav!=null&&(BigInt(d.mark)<=0n||BigInt(d.base.reserves)*BigInt(d.mark)/s.unit+BigInt(d.quote.reserves)!==BigInt(d.nav)))return
  return d
 }catch{ return }
}
function series(snapshot,archive,hours,now=Date.now()){
 const pool=[],hedge=[],cutoff=now-hours*3600000
 if(!snapshot)return {pool,hedge}
 for(const row of [...(archive?.history||[])].reverse()){
  const t=row?.stamp
  if(!Number.isSafeInteger(t)||t<cutoff||t>now||t<pool.at(-1)?.t)continue
  const data=snapshotRow(row,snapshot)
  if(data?.nav==null)continue
  // D1 is ordered by height descending. Keep the highest block in each second.
  if(t===pool.at(-1)?.t)pool.pop()
  pool.push({t,value:BigInt(data.nav)})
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
 return {pool,hedge}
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
function plot(svg,points,dp,color,empty){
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
    const label=dollars(price,dp)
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
  draw('title',{},dollars(lo,dp)+' to '+dollars(hi,dp)+' · '+points.length+' observations · UTC')
 }
}
function mount(checkQuote){
 const $=id=>document.getElementById(id)
 const put=(id,value)=>$(id).textContent=value
 const modal=$('settingsDialog')
 let current,archive,coin,hours=24,selected='pool',buy=false,requestId=0,quoteTimer
 function settings(){
  $('forgePanel').open=true
  $('settingsResult').append($('responses'))
  if(!modal.open)modal.showModal()
 }
 modal.addEventListener('close',()=>$('deskResult').append($('responses')))
 $('protocolSettings').onclick=$('loadMarket').onclick=settings
 $('closeSettings').onclick=()=>modal.close()
 $('marketRefresh').onclick=$('quickRefresh').onclick=()=>current||$('forgeManifest').files.length?$('forgeVerify').click():settings()
 $('earlierEvents').onclick=()=>$('nextEvents').click()
 function resetQuote(){
  clearTimeout(quoteTimer);requestId++
  current=archive=null
  $('deskAmount').value=''
  $('forgeSize').value=''
  buy=false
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
  $('deskOperations').hidden=!['readTab','riskTab','tradeTab','eventsTab'].includes(key)
  $('activityFeed').hidden=!['tradeTab','eventsTab','riskTab'].includes(key)
  $('marketSummary').hidden=key==='balanceTab'
  put('activityHeading',key==='tradeTab'?'Swap history':key==='riskTab'?'Risk activity':'Strategy activity')
  // Keep trading and reconciliation adjacent to their context even with long histories.
  const dock=$('summaryDock')
  if(key==='eventsTab')dock.append($('marketSummary'),$('activityFeed'),$('deskOperations'))
  else dock.append($('marketSummary'),$('deskOperations'),$('activityFeed'))
 }
 function charts(){
  if(!$('deskStrategy').getClientRects().length)return
  const points=series(current,archive,hours)
  const pnl=points.hedge.at(-1)?.value
  put('deskPnl',dollars(pnl,18))
  put('pnlScope',pnl!=null?' · Hedge fills':'')
  $('deskPnl').title='Gross realized P&L from returned Hyperliquid fills over '+hours+'h. Excludes funding, fees, pool returns and open P&L.'
  $('deskPnl').classList.toggle('loss',pnl<0n)
  for(const [key,id] of [['pool','plotPool'],['hedge','plotHedge']])$(id).setAttribute('aria-pressed',String(selected===key))
  for(const b of $('deskPeriods').children)b.setAttribute('aria-pressed',String(parseInt(b.textContent)===hours))
  const green='var(--green)',purple='var(--lilac)'
  plot($('deskPoolMini'),points.pool,6,green)
  plot($('deskPnlMini'),points.hedge,18,purple)
  const desc=selected==='pool'?'Pool value · USDC including capital flows':'Realized P&L · returned hedge fills only, before fees and funding'
  $('deskStrategyPlot').setAttribute('aria-label',desc+' · '+hours+'h · UTC')
  plot($('deskStrategyPlot'),points[selected],selected==='pool'?6:18,selected==='pool'?green:purple,
   !current?'No verified market':selected==='pool'?'Waiting for pool history':'Waiting for fill history')
 }
 $('plotPool').onclick=()=>{selected='pool';charts()}
 $('plotHedge').onclick=()=>{selected='hedge';charts()}
 for(const b of $('deskPeriods').children)b.onclick=()=>{hours=parseInt(b.textContent);charts()}
 new ResizeObserver(charts).observe($('deskStrategyPlot'))
 function flip(){
  put('baseSide',buy?'You receive':'You pay')
  put('quoteSide',buy?'You pay':'You receive')
  const arrow=$('deskDownArrow')
  arrow.before($(buy?'quoteBox':'baseBox'));arrow.after($(buy?'baseBox':'quoteBox'))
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
 function preview(){
  const id=++requestId,s=current
  clearTimeout(quoteTimer);breakdown()
  if(!s){put('liveQuoteStatus','Load a verified market to quote.');return}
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
 $('deskAmount').oninput=preview
 $('deskDownArrow').onclick=()=>{buy=!buy;flip();preview()}
 $('deskReview').onclick=()=>{
  if(!current){settings();return}
  $('forgeDirection').value=buy?'buy':'sell'
  $('forgeSize').value=$('deskAmount').value
  $('tradeTab').click()
  $('swapPreview').scrollIntoView({block:'center'})
  $($('forgeSize').value?'forgeTrader':'forgeSize').focus({preventScroll:true})
 }
 function update(s,history,c){
  current=s;archive=history
  const v=valuation(s)
  const r=v.exposure
  coin=s?H.coinFor(c,s.summary.base.token,s.unit)?'WHYPE':s.summary.base.token.slice(0,6)+'…'+s.summary.base.token.slice(-4):
    c.family==='Arc'?'Base':'WHYPE'
  put('pairHeading',coin+' / USDC')
  put('baseName',coin)
  for(const id of ['baseGlyph','swapGlyph'])put(id,coin==='WHYPE'?'W':'•')
  put('settingsNetwork',c.family+' '+c.name+' · Chain '+c.chain)
  put('marketState',s?s.summary.paused?'Paused':'Block '+s.block.height:'No market loaded')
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
  put('deskDecisionNote',!s?'Load a verified market in Protocol Settings.':v.status&&!v.status.matches?v.status.label:
   !r?'Position unavailable or expired. Check Risk.':s.guard.riskBreach?'Review the mandate limits in Risk.':'Based on confirmed position data.')
  put('deskDecisionText',!s?'Import a manifest or recover the pool in Protocol Settings. Confirm the dedicated account, position and free margin before trading. Pending orders never count as protection. Compare both sources after a liquidation.':
    'Position and margin are checked independently. Pending orders never reduce exposure. Open Risk for verification and recovery.')
  flip();charts();preview()
 }
 return {clear,tab,update,settings,resetQuote}
}
module.exports={mount,series,valuation,display,dollars,snapshotRow}
