function HedgeCenter({lab,value,put,fmt,figures,num,hedge,getChain,getMarket,settleSwap}){
 const $=id=>lab.querySelector('#'+id)
 const {check,decimal}=BalanceData,L=ProtocolLab,Q=10n**18n,abs=x=>x<0n?-x:x
 const section=document.createElement('section')
 section.className='tools'
 section.innerHTML=`
 <div class="row"><h2>Hedge Center</h2><span class="tag">Paper execution</span><button id="readCustody">Read custody</button></div>
 <p id="custody" class="dim"></p>
 <p>Simulate a swap using the inventory above. Live prices are optional. All orders, positions and margin here are simulated.</p>
 <div class="fields">
 <label>Market source<select id="hcSource"><option>EL1Read model</option><option>Last market snapshot</option></select></label>
 <label>Strategy<select id="hcStyle"><option>Full</option><option>Partial</option><option>Dynamic</option><option>Cost-Optimized</option><option>Manual</option></select></label>
 <label>Pool change · signed<input id="hcSwap" value="1"></label>
 <label>Execution<select id="hcMode"><option>Manual</option><option>Auto on simulated swap</option></select></label>
 </div>
 <details><summary>Risk limits, hedge ratio &amp; execution adapter</summary><div class="fields">
 <label>Adapter · dry run<select id="hcAdapter"><option>Simulation</option><option>Local</option><option>ElysiumCoreWriter</option><option>HyperEVM</option><option>Exchange API</option></select></label>
 <label>Partial / dynamic base %<input id="hcRatio" value="70"></label>
 <label>Manual perp target<input id="hcTarget" value="-3"></label>
 <label>Margin ceiling %<input id="hcMargin" value="85"></label>
 <label>Basis limit · bps<input id="hcBasis" value="100"></label>
 <label>Cost budget · bps<input id="hcBudget" value="15"></label>
 <label>Max volatility · bps<input id="hcVolLimit" value="150"></label>
 <label>Model volatility · bps<input id="hcVol" value="12"></label>
 <label>Min interval · seconds<input id="hcFreq" value="0"></label>
 <label>Adverse move · bps<input id="hcMove" value="0"></label>
 </div></details>
 <div class="row"><button id="hcApply">Simulate swap</button><button id="hcPlan">Prepare hedge</button>
 <button id="hcSend" class="primary">Submit simulation</button></div>
 <p id="hcState" role="status"></p><div id="hcMetrics" class="figures"></div>
 <h3>Execution Monitor</h3>
 <div class="row"><button id="hcPartial">Fill half</button><button id="hcFill">Fill remaining</button><button id="hcCancel">Cancel order</button><button id="hcReject">Reject order</button></div>
 <p id="hcOrder" role="status"></p><details><summary>Order history, fills &amp; unsigned payload</summary><div id="hcHistory"></div></details>`
 lab.querySelector('#router').before(section)
 let active,accountRead,expiry,history=[],last=0,engine=HedgeOrders.local(),scope
 const key=()=>getChain()?.key||'simulation'
 const market=()=>L.underlying(value('labAsset'))
 const n=(field,p=0,s=false)=>decimal(value('hc'+field),p,s)
 const set=(id,v)=>$(id).value=fmt(v).replaceAll(',','')
 const pending=()=>['Submitted','Partial'].includes(active?.status)
 function reset(){
  accountRead?.abort();clearTimeout(expiry)
  active=null;history=[];last=0;engine=HedgeOrders.local()
  $('hcMode').selectedIndex=0
  $('hcSource').selectedIndex=0
  put('hcState','Ready · No real orders')
  put('hcMetrics','');put('hcHistory','');put('hcOrder','No simulated fills')
  put('custody','Treasury, reserves and hedge account unverified · Personal balances excluded')
  $('readCustody').disabled=false
 }
 $('readCustody').onclick=async()=>{
  accountRead?.abort()
  clearTimeout(expiry)
  const a=accountRead=new AbortController(),c=getChain()
  try{
   check(c,'Select Elysium Testnet for the live order contract')
   $('readCustody').disabled=true
   put('custody','Verifying escrow…')
   const r=await InventoryReader.read(c,a.signal)
   if(a.signal.aborted)return
   put('custody',c.family+' '+c.name+' · '+r.status+(r.escrow?
    ' · Block '+r.height+' · '+fmt(r.wrapped)+' WHYPE · '+fmt(r.usdc,6)+' USDC · Committed '+fmt(r.committed)+' WHYPE · Open '+(r.open??'unavailable')+' · Maker assets excluded from protocol reserves':' · Use simulated inventory'))
   if(r.escrow)expiry=setTimeout(()=>put('custody','Historical custody · block '+r.height+' · Refresh to verify'),Math.max(0,r.time+30000-Date.now()))
  }catch(e){if(!a.signal.aborted)put('custody',e.message)}
  finally{if(!a.signal.aborted)$('readCustody').disabled=false}
 }
 function log(row){
  active=row
  const line=row.status+' · '+row.id+' · Requested '+fmt(row.order)+' · Filled '+fmt(row.filled)+' · Cancelled '+fmt(row.cancelled)+' · Avg '+fmt(row.average)+' · Fees $'+fmt(row.fees)+' · Actual paper residual '+fmt(row.actualResidual)
  put('hcOrder',line)
  history.unshift(line+' · '+JSON.stringify(row.status==='Prepared'?row.payload:row.fills,(_,v)=>typeof v==='bigint'?String(v):v))
  $('hcHistory').replaceChildren(...history.slice(0,50).map(s=>{const p=document.createElement('p');p.textContent=s;return p}))
 }
 function prepare(){
  check(!pending(),'Resolve the open order first')
  active=null;put('hcOrder','No prepared order');put('hcMetrics','')
  const now=Date.now(),asset=market(),pendingSize=num('pending',18,true),filled=num('filled')
  check(pendingSize||!filled,'Enter original pending size')
  const account=L.inventory(['qtyArc','qtyHyper','qtyEly'].map(id=>({id,owner:'protocol',mode:'simulation',
    chain:{qtyArc:'Arc',qtyHyper:'HyperEVM',qtyEly:'Elysium'}[id],asset,amount:num(id),locked:id==='qtyEly'?num('locked'):0n})),
    asset,num('goal'),num('position',18,true),num('used'),num('equity',18,true))
  let m
  if(value('hcSource')==='Last market snapshot'){
   m=AdaptiveHedge.market(getMarket(),key(),asset,now)
  }else{
   const model=L.simulatedMarket(num('labPrice'),num('labDepth'),num('slip',0),value('simMarket'))
   check(model.mark,'Price unavailable')
   m={...model,price:model.mark,spread:2n,vol:n('Vol'),funding:num('carry',0,true),until:now+15000,
    lot:asset==='BTC'?10n**13n:asset==='ETH'?10n**14n:10n**16n}
  }
  const d=AdaptiveHedge.plan(account,m,{style:value('hcStyle'),manual:n('Target',18,true),marginLimit:n('Margin')*100n,
   ratio:n('Ratio')*100n,maxBasis:n('Basis'),budget:n('Budget'),volLimit:n('VolLimit'),frequency:n('Freq'),
   elapsed:BigInt(Math.floor((now-last)/1000)),maxSize:num('orderLimit'),maxBps:num('slipLimit',0),
   orders:pendingSize?[{id:'pending',quantity:pendingSize,filled}]:[]})
  figures('hcMetrics',{'Inventory':fmt(account.held),'Net':fmt(account.net),'Perp / ideal':fmt(account.position)+' / '+fmt(d.desired),
   'Target hedge %':d.delta?fmt(abs(d.desired)*100n*Q/abs(d.delta)):'—','Free margin':fmt(account.freeMargin),
   'Funding · bps':m.funding,'Requested / eligible':fmt(d.requested)+' / '+fmt(d.eligible),'Unrouted':fmt(d.unrouted),'Limit / worst':fmt(d.limit)+' / '+fmt(d.worst),'Projected residual':fmt(d.residual),'Execution / carry':fmt(d.cost)+' / '+fmt(d.carry),
   'PropAMM bid / ask · model':fmt(d.bid)+' / '+fmt(d.ask),'Impact · bps':d.impact})
  put('hcState',asset+' · '+m.source+' · '+(d.flags.join(' · ')||'Within model limits'))
  if(!d.order){put('hcOrder','Hold · No order');return d}
  scope=key()+'/'+asset
  log(engine.prepare({...d,position:account.position},scope,value('hcAdapter')))
  return d
 }
 function send(){
  check(active?.status==='Prepared','Prepare a fresh hedge')
  const move=n('Move')
  const price=active.fillPrice+(active.order>0n?1n:-1n)*active.fillPrice*move/10000n
  if(active.source==='Hyperliquid API')check(getMarket()?.until===active.until,'Refresh market and prepare again')
  log(engine.submit(active.id,scope,price,true))
  last=Date.now()
 }
 function fillPart(qty,price){
  const fee=(qty*price*35n+100000n*Q-1n)/(100000n*Q)
  log(engine.update(active.id,scope,{id:crypto.randomUUID(),qty,price,fee}))
  const updated=active.position+(active.order>0n?active.filled:-active.filled)
  const previous=updated-(active.order>0n?qty:-qty)
  const used=num('used')+(abs(updated)-abs(previous))*price/(5n*Q)
  set('labused',used>0n?used:0n)
  set('labequity',num('equity',18,true)-fee)
  set('labposition',updated)
  hedge()
 }
 function fill(half){
  check(pending(),'No pending order')
  const left=abs(active.order)-active.filled
  let qty=half?left/(2n*active.lot)*active.lot:left,skip=active.filled
  check(qty,'Below one lot · use Fill remaining')
  if(!active.levels)return fillPart(qty,active.fillPrice)
  for(const l of active.levels){
   if(skip>=l.size){skip-=l.size;continue}
   const part=qty<l.size-skip?qty:l.size-skip
   fillPart(part,l.price)
   qty-=part;skip=0n
   if(!qty)break
  }
 }
 function action(id,fn){
  $(id).onclick=()=>{try{fn()}catch(e){put('hcState','Hold · '+e.message)}}
 }
 action('hcPlan',prepare)
 action('hcSend',send)
 action('hcPartial',()=>fill(true))
 action('hcFill',()=>fill(false))
 for(const [id,status] of [['hcCancel','Cancelled'],['hcReject','Rejected']])action(id,()=>{
  check(pending(),'No pending order')
  log(engine.update(active.id,scope,{status}))
 })
 action('hcApply',()=>{
  check(!pending(),'Resolve the open order first')
  const change=n('Swap',18,true),next=num('qtyEly')+change
  check(change&&next>=num('locked'),'Swap exceeds available inventory or is zero')
  active=null
  const previous=num('qtyEly')
  set('labqtyEly',next)
  try{
   const quote=prepare()
   const gross=abs(change)*(change>0n?quote.bid:quote.ask)
   const scale=10n**30n
   const cost=change>0n?gross/scale:-((gross+scale-1n)/scale)
   check(cost!==0n,'Below one micro-USDC')
   settleSwap(cost)
   hedge()
   put('hcState',$('hcState').textContent+' · Paper swap · Pool USDC change '+fmt(-cost,6))
  }catch(error){
   active=null;set('labqtyEly',previous);hedge();put('hcMetrics','');put('hcOrder','Swap rolled back')
   throw error
  }
  if($('hcMode').selectedIndex===1&&active){send();fill(false)}
 })
 lab.addEventListener('input',e=>{
  if(e.target.id==='labAsset'){reset();return}
  if(pending()&&e.target.id.startsWith('lab')&&e.target.id!=='labposition'){
   log(engine.update(active.id,scope,{status:'Cancelled'}))
   put('hcOrder','Paper remainder cancelled after changing inventory inputs')
  }
  if(e.target.id==='hcMode'&&e.target.selectedIndex===1&&!confirm('Allow automatic paper fills after each simulated swap? No wallet access.'))e.target.selectedIndex=0
  if(pending()&&e.target.id==='labposition'){
   set('labposition',active.position+(active.order>0n?active.filled:-active.filled))
   hedge()
  }
  if(!pending()&&e.target.id!=='hcMove'){
   active=null;put('hcOrder','No prepared order');put('hcMetrics','');put('hcState','Inputs changed · Prepare again')
  }
 })
 return {reset}
}
