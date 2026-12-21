const MultiView=(()=>{
 const $=id=>document.getElementById(id), put=(id,v)=>$(id).textContent=v
 const {check,decimal,display,validAddress,fresh}=BalanceData
 const fmt=(n,p=18)=>n==null?'—':display(n,p)
 const Q=10n**18n, G=CapitalGateway, C=ChainRegistry, L=ProtocolLab
 const value=id=>$(id).value.trim()
 function figures(id,data){
  $(id).replaceChildren()
  for(const [name,v] of Object.entries(data)){
   const label=document.createElement('span'),strong=document.createElement('strong')
   label.textContent=name
   strong.textContent=v??'—'
   label.append(strong)
   $(id).append(label)
  }
 }
 let signing=false,chain=null,scope=null,identity=null,arc,operation,tracking,plan,marketAbort,expiry,arcExpiry
 const market=MarketSession.session()
 let snapshot
 function resetMarket(){
  snapshot=null
  market.cancel()
  marketAbort?.abort()
  clearTimeout(expiry)
  $('readIntel').disabled=false
  put('intelData','')
  put('intelState','Live on request · Independent of pool reserves')
 }
 async function movement(asset,signal){
  const endTime=Math.floor(Date.now()/60000)*60000-1
  const rows=await MarketSession.pool(chain.infoURL,{type:'candleSnapshot',req:{coin:asset,interval:'1m',startTime:endTime-599999,endTime}},signal)
  check(Array.isArray(rows)&&rows.length>=3&&rows.at(-1).T===endTime,'Incomplete candle history')
  const history=rows.map((r,i)=>{
   check(r.s===asset&&r.i==='1m'&&r.T===endTime-(rows.length-1-i)*60000,'Invalid candle')
   return {time:r.T,mid:decimal(r.c,18),env:chain.env,asset,source:'Hyperliquid.candleSnapshot'}
  })
  return MarketAnalysis.candleVolatility(history)
 }
 $('readIntel').onclick=async()=>{
  resetMarket()
  const a=marketAbort=new AbortController(), asset=value('feedPair'), c=chain
  $('readIntel').disabled=true
  put('intelState','Reading market…')
  try{
   const size=decimal(value('liveQty'),18)
   check(size>0n,'Enter a positive size')
   const [read,prices,vol]=await Promise.all([market.read(c.env,asset,c),
    c.l1Read?C.l1(c,asset,a.signal,MarketSession.pool).catch(()=>null):null,
    Promise.race([movement(asset,a.signal).catch(()=>null),new Promise(r=>setTimeout(()=>r(null),10000))])])
   if(a.signal.aborted)return
   const report=read({side:'sell',size})
   const {book,context,rpc}=report.observed, d=report.derived, x=report.estimates.execution
   const l1=prices&&MarketSources.fresh(prices.time,Date.now())?prices:null
   const vals={['Open interest · '+asset]:fmt(context.value?.openInterest),'Oracle · USD':fmt(context.value?.oracle),'Mark · USD':fmt(context.value?.mark),
    'Bid / ask':fmt(d.bid)+' / '+fmt(d.ask),'Spread · bps':d.spreadBps,'Mark basis · bps':d.basisBps,
    'Funding · hourly':context.value?.funding!=null?fmt(context.value.funding*100n)+'%':'—',
    ['Bid / ask depth · '+asset]:fmt(d.liquidity?.bid)+' / '+fmt(d.liquidity?.ask),
    'Sell impact · bps':x?.slippageBps,'Impact cost · USD':fmt(x?.impactCost),
    'Filled / open':fmt(x?.filled)+' / '+fmt(x?.remaining),'Historical RMS · 1m bps':vol?.rmsBps}
   if(c.l1Read){
    vals['L1Read · oracle / mark']=fmt(l1?.oracle)+' / '+fmt(l1?.mark)
    vals['HyperEVM block']=l1?.height
    if(l1&&context.value?.oracle)vals['Oracle gap · L1 − REST']=fmt(l1.oracle-context.value.oracle)
   }
   figures('intelData',vals)
   const notes=[asset,c.name,'Hyperliquid API',report.quality,...report.issues,
    book.value?'Book '+new Date(book.value.time).toLocaleTimeString():'No current book',
    rpc.value?c.family+' block '+rpc.value.height:'RPC unverified',
    c.l1Read?(l1?'Asynchronous samples · comparison only':'L1Read unavailable'):c.domain?'External data':'EL1Read unverified',
    'Sell estimate excludes fees · no execution']
   notes.push(...[context,book,rpc].map(r=>r.source+' · '+(r.value?r.latency+' ms · age at read '+(Date.now()-(r.value.time??r.start))+' ms':r.error)))
   put('intelState',notes.join(' · '))
   const until=Math.min(...[book,context,rpc].map(r=>r.expires??Infinity),l1?l1.time+15000:Infinity,Date.now()+15000)
   snapshot={report,asset,key:c.key,chain:c.chain,env:c.env,at:Date.now(),until,vol:vol?.rmsBps,l1}
   expiry=setTimeout(()=>{put('intelData','');put('intelState','Snapshot expired · Read market again')},Math.max(0,until-Date.now()))
  }catch(e){if(!a.signal.aborted)put('intelState',e.message)}
  finally{if(!a.signal.aborted)$('readIntel').disabled=false}
 }
 $('liveQty').addEventListener('input',resetMarket)

 function clearArc(){
  arc?.abort();clearTimeout(arcExpiry)
  put('arcAmount','—');put('arcInfo','Same balance in both interfaces · separate refresh')
  $('arcRefresh').disabled=!scope?.address
 }
 $('arcRefresh').onclick=async()=>{
  clearArc()
  const a=arc=new AbortController(),s=scope
  if(!s?.address)return
  const c=C.get('arc-'+s.env)
  $('arcRefresh').disabled=true
  put('arcInfo','Reading Arc…')
  try{
   check(await identity(s)&&!a.signal.aborted,'Account changed')
   const data=await BalanceData.scoped(s.env,'arc',s.address,a.signal,()=>C.balances(c,s.address,C.rpc(c,a.signal)))
   check(data.chain===c.chain&&data.native/10n**12n===data.usdc,'Inconsistent Arc USDC')
   check(await identity(s)&&fresh(data.time,Date.now()),'Expired or changed account')
   if(a.signal.aborted)return
   put('arcAmount',fmt(data.native)+' USDC')
   put('arcInfo','ERC-20 view · '+fmt(data.usdc,6)+' USDC · counted once · '+new Date(data.time).toLocaleTimeString())
   arcExpiry=setTimeout(()=>{clearArc();put('arcInfo','Stale data · refresh')},data.time+30000-Date.now())
  }catch(e){if(!a.signal.aborted)put('arcInfo','Unavailable · '+e.message)}
  finally{if(!a.signal.aborted)$('arcRefresh').disabled=false}
 }
 function invalidate(){
  operation?.abort();plan=null
  $('opReview').hidden=true
  $('opPreview').disabled=false
  put('opResult',chain?.domain?'Preview first · No automatic transactions':'Select Arc or HyperEVM for Gateway · Other routes in the simulator')
 }
 function account(next,verify){
  if(!next?.address||!chain||next.mode!=='wallet'||!JournalCloud.active(chain.key,next.address))JournalCloud.clear()
  scope=next;identity=verify;selectedRow=null;$('burnId').value=''
  clearArc();invalidate();tracking?.abort()
  $('recipient').value=$('txId').value=''
  put('txResult','');$('txLink').hidden=true
  put('capitalIdentity',next?.address?(next.mode==='public'?'Public lookup · Preview only':'Wallet · Review each action separately'):'Connect or view a public address for estimates')
  history()
 }
 account.refresh=()=>{if($('includeArc').checked&&scope?.address)$('arcRefresh').click()}
 const storageKey=(key,owner)=>'balanca:capital:'+key+':'+owner.toLowerCase()
 function entries(key,owner){
  try{return JSON.parse(localStorage.getItem(storageKey(key,owner))||'[]').filter(r=>r.key===key&&r.owner===owner)}
  catch{return []}
 }
 const journal=(sync=false)=>OperationJournal.create(localStorage,navigator.locks,sync?JournalCloud.push:null)
 JournalCloud.mount(()=>({scope,c:chain}),(key,owner)=>journal().list(key,owner),history,()=>selectedRow)
 let selectedRow=null
 window.addEventListener('storage',e=>{if(e.key?.startsWith(OperationJournal.prefix))history()})
 function history(){
  put('txHistory','')
  put('transferTotals','Gateway and wallet balances are separate · Protocol hedge allocation unavailable')
  if(!chain||scope?.mode!=='wallet'||!scope.address)return
  try{
   let pending=0n,commit=0n
   for(const r of journal().list(chain.key,scope.address)){
    if(r.state==='Quoted'&&Date.now()-r.at<30000)continue
    if(r.state==='Quoted')r.state='Expired quote'
    if(!OperationJournal.closed(r)){
     if(r.intent)pending+=BigInt(r.amount)
     else if(r.stage==='deposit')commit+=BigInt(r.amount)
    }
    const b=document.createElement('button')
    b.textContent=new Date(r.updated).toLocaleString()+' · '+r.stage+' · '+fmt(BigInt(r.amount),6)+' USDC · '+r.state+' · '+r.id
    b.onclick=()=>{
     tracking?.abort()
     selectedRow=r
     $('txId').value=r.transferId||r.hash||''
     $('burnId').value=r.source?.hash||''
     put('txResult',r.history.map(h=>h.state).join(' → ')+' · '+(r.specHash||r.hash||r.id)+' · Verify again to refresh')
    }
    $('txHistory').append(b)
   }
   put('transferTotals','Unresolved deposits '+fmt(commit,6)+' USDC · Pending transfers (including uncertain) '+fmt(pending,6)+' USDC · Excluded from totals · Protocol hedge allocation unavailable')
  }catch(e){put('transferTotals',e.message)}
  for(const r of entries(chain.key,scope.address)){
   const b=document.createElement('button'),id=r.hash||r.transferId
   b.textContent=new Date(r.at).toLocaleString()+' · '+r.stage+' · '+fmt(BigInt(r.amount),6)+' USDC · '+(id||'Submission uncertain · check Circle before retrying · '+r.salt)
   if(id)b.onclick=()=>{$('txId').value=id;$('trackTx').click()}
   $('txHistory').append(b)
  }
 }
 for(const id of ['operation','opAmount','recipient'])$(id).oninput=invalidate
 $('opPreview').onclick=async()=>{
  invalidate()
  const a=operation=new AbortController(),s=scope,c=chain
  try{
   check(s?.address,'Connect a wallet or use Public address')
   const kind=value('operation'),recipient=value('recipient')||s.address
   check(validAddress(recipient),'Invalid recipient')
   const amount=decimal(value('opAmount'),kind==='gas'?18:6)
   put('opResult','Checking network, tokens and amount…')
   $('opPreview').disabled=true
   check(await identity(s)&&!a.signal.aborted,'Account changed')
   if(kind==='quote'){
    const spec=G.specFor(c,s.address,recipient,amount)
    const typed=await G.quote(c,spec,a.signal)
    if(!a.signal.aborted&&await identity(s)&&!a.signal.aborted)
     put('opResult','Circle estimate · '+c.family+' → '+G.pair(c).family+' · '+fmt(amount,6)+' USDC · Maximum fee '+fmt(BigInt(typed.message.maxFee),6)+' USDC · Valid through source block '+typed.message.maxBlockHeight+' · No funds reserved')
    return
   }
   const p=await G.preview(c,s.address,recipient,amount,kind,a.signal)
   check(await identity(s)&&fresh(p.time,Date.now()),'Expired · refresh preview')
   if(a.signal.aborted)return
   const action=p.stage+' · '+fmt(p.stage==='reset allowance'?0n:amount,kind==='gas'?18:6)+' '+(kind==='gas'?c.symbol:'USDC')
   const desc=p.typed?' → '+G.pair(c).family+' · Gateway available '+fmt(p.available,6)+' · fee cap '+fmt(p.fee,6)+' USDC · Forwarder · expires at block '+p.typed.message.maxBlockHeight+(p.ready?'':' · Insufficient confirmed Gateway funds')
    :' · Simulated gas '+p.gas+' · ≈ '+fmt(p.gasCost)+' '+c.symbol+(p.stage==='approve'||p.stage==='reset allowance'?' · Recheck after confirmation before depositing':'')
   p.text=c.family+' '+c.name+' · '+action+desc+' · Recipient '+recipient+(p.stage==='approve'||p.stage==='reset allowance'?' · Spender '+c.wallet:'')
   put('opResult',p.text)
   if(p.ready&&s.mode==='wallet')p.record=journal().prepare(p)
   plan=p
   $('opReview').hidden=s.mode!=='wallet'||!p.ready
   put('opReview',p.typed?'Review transfer signature':'Review '+p.stage)
  }catch(e){if(!a.signal.aborted)put('opResult',e.message)}
  finally{if(!a.signal.aborted)$('opPreview').disabled=false}
 }
 $('opReview').onclick=async()=>{
  const p=plan,a=operation
  if(signing||!p||scope?.mode!=='wallet')return
  const provider=window.ethereum
  const valid=()=>p===plan&&!a.signal.aborted&&provider===window.ethereum
  if(!await TxReview.ask({title:'Review transaction',rows:{Action:p.stage,Chain:chain.chain,Signer:p.owner,Destination:p.tx?.to,
   Terms:p.text},data:p.typed||p.tx,valid,expires:p.time+30000,
   notice:p.typed?'Signing authorizes Circle to burn Gateway USDC and forward to the recipient.':'Real wallet transaction · review the contract and gas.'}))return
  if(!valid()){TxReview.finish('Cancelled · context changed',true);return}
  signing=true
  plan=null
  $('opReview').hidden=true;$('opPreview').disabled=true
  try{
   check(!entries(p.key,p.owner).some(r=>r.salt&&!r.transferId&&r.recipient.toLowerCase()===p.recipient.toLowerCase()&&r.amount===String(p.amount)),'Unresolved legacy transfer · verify with Circle')
   check(JournalCloud.active(p.key,p.owner),'Sign in to Owner journal before authorizing')
   const row=await journal(true).submit(p.record,save=>G.authorize(p,provider,a.signal,save,TxReview.handoff))
   TxReview.finish('Submitted · '+(row.hash||row.transferId)+' · verify settlement in history')
   if(!a.signal.aborted)selectedRow=row
   if(a.signal.aborted)return
   put('opResult','Submitted · Verify status before any further action')
   $('txId').value=row.hash||row.transferId
   $('trackTx').click()
  }catch(e){TxReview.failure(e);if(!a.signal.aborted)put('opResult',e.message+' · Check wallet and history before retrying')}
  finally{signing=false;history();if(!a.signal.aborted)$('opPreview').disabled=false}
 }
 $('recoverOp').onclick=async()=>{
  tracking?.abort()
  const a=tracking=new AbortController()
  try{
   const selected=selectedRow
   check(selected&&scope?.mode==='wallet'&&selectedRow.key===chain.key&&await identity(scope)&&selectedRow===selected&&!a.signal.aborted,'Select your operation in history first')
   put('txResult','Checking canonical events and finality…')
   const r=await journal(JournalCloud.active(chain.key,scope.address)).recover(selectedRow,a.signal,value('burnId'),value('txId'))
   if(!a.signal.aborted)put('txResult',r.state+' · '+r.id+(r.fee?' · Fee '+fmt(BigInt(r.fee),6)+' USDC':'')+(r.destination?' · Mint '+r.destination.hash:'')+(r.source?' · Source '+r.source.hash:''))
  }catch(e){if(!a.signal.aborted)put('txResult',e.message+' · Do not resubmit')}
  finally{history()}
 }
 $('trackTx').onclick=async()=>{
  tracking?.abort()
  const a=tracking=new AbortController(),id=value('txId'),c=chain
  $('txLink').hidden=true
  put('txResult','Checking…')
  try{
   const hash=id.startsWith('0x')
   const result=hash?{hash:id,status:await G.receipt(c,id,a.signal)}:await G.track(c,id,a.signal)
   if(a.signal.aborted)return
   put('txResult',result.status+' · Lookup only · Use Verify selected operation for reconciliation')
   if(/^0x[0-9a-f]{64}$/i.test(result.hash)){
    $('txLink').href=(hash?c:G.pair(c)).explorer+'/tx/'+result.hash
    $('txLink').hidden=false
   }
  }catch(e){if(!a.signal.aborted)put('txResult',e.message)}
 }
 $('burnId').oninput=()=>tracking?.abort()
 $('txId').oninput=()=>{tracking?.abort();put('txResult','');$('txLink').hidden=true}
 const lab=document.createElement('section')
 lab.className='tools'
 lab.id='protocolLab'
 lab.innerHTML=`<div class="row"><h2>Protocol inventory &amp; hedge</h2><span class="tag">Simulation only</span></div>
 <p class="dim">Scenario inventory · Independent of personal balances. No orders or funds move.</p>
 <details id="hedgeInputs"><summary>Inventory, pending orders &amp; market assumptions</summary><div class="fields" id="lotFields"></div></details>
 <div class="row"><label>Market <select id="labAsset"><option>HYPE</option><option>WHYPE</option><option>BTC</option><option>ETH</option><option>SOL</option></select></label>
 <label>EL1Read model <select id="simMarket"><option>Normal</option><option>Thin</option><option>Crash</option><option>Unavailable</option></select></label>
 <label>Hedge <select id="labRatio"><option value="dynamic">Dynamic</option><option value="10000">100%</option><option value="8000">80%</option><option value="5000">50%</option><option value="0">0%</option></select></label>
 <button id="labRun" class="primary">Calculate hedge</button></div>
 <div class="figures" id="hedgeFigures"></div><small id="labResult" role="status"></small>
 <details id="router"><summary>Capital router &amp; transfer simulator</summary>
 <p class="dim">Illustrative USDC balances, fees, gas and times. Compare funding paths to HyperCore. Gateway balances are separate deposits.</p>
 <div class="fields" id="routeFields"></div><button id="compare">Compare routes</button>
 <div class="scroll"><table><thead><tr><th>Source</th><th>Available</th><th>Fees</th><th>Gas</th><th>Seconds</th><th>Risk / 5</th></tr></thead><tbody id="routeRows"></tbody></table></div>
 <p id="routeResult"></p><div class="row"><select id="simRoute" aria-label="Simulated route"></select>
 <button id="advance">Preview operation</button><button id="startOver">Reset scenario</button></div>
 <p id="progress" role="status"></p>
 <div class="row"><label>Gateway evidence · simulation<select id="proofCase"><option>Valid</option><option>Wrong domain</option><option>Wrong recipient</option><option>Short mint</option><option>Timeout</option><option>Reorg</option><option>Expired</option><option>Rejected</option></select></label><button id="runProof">Replay evidence</button></div>
 <p id="proofResult" role="status"></p></details>`
 const input=(parent,id,label,initial)=>{
  const el=document.createElement('label'),field=document.createElement('input')
  field.defaultValue=initial;field.value=initial;field.id=id;field.inputMode='decimal'
  el.textContent=label;el.append(field);lab.querySelector('#'+parent).append(el)
 }
 for(const [id,label,n] of [
  ['qtyArc','Arc · base units',0],['qtyHyper','HyperEVM · base units',4],['qtyEly','Elysium · base units',6],
  ['locked','Committed · Elysium',1],['goal','Target units',0],['position','Perp · signed units',-2],
  ['pending','Pending · signed units',0],['filled','Already filled units',0],['labPrice','Price · USD',65],
  ['labDepth','EL1Read demo · depth',6],['orderLimit','Order limit',10],['slip','Impact · bps',5],
  ['slipLimit','Max impact · bps',25],['carry','Funding · bps',0],['equity','Perp equity · USD',2500],['used','Margin used · USD',500]
 ])input('lotFields','lab'+id,label,n)
 for(const [id,n] of [['Arc',10000],['HyperEVM',2500],['Elysium',4500],['Gateway',1000],['HyperCore',0],['Required',100]])
  input('routeFields','fund'+id,id==='Required'?'Required USDC':id==='HyperCore'?'Free collateral':id+' USDC',n)
 const paths=[['Arc','Gateway','Deposit'],['HyperEVM','Gateway','Deposit'],['Gateway','HyperEVM','Arc deposit'],['Gateway','Arc','HyperEVM deposit'],['HyperEVM','Elysium','Bridge'],['Elysium','HyperEVM','Bridge'],['HyperEVM','HyperCore','Funding'],['HyperCore','HyperEVM','Withdrawal'],['Arc','HyperEVM','CCTP Standard'],['HyperEVM','Arc','CCTP Standard']]
 paths.forEach(([from,to,kind],i)=>lab.querySelector('#simRoute').add(new Option(from+' → '+to+' · '+kind,i)))
 const num=(id,p=18,signed=false)=>decimal(value('lab'+id),p,signed)
 function hedge(){
  try{
   const asset=value('labAsset'),position=num('position',18,true),pending=num('pending',18,true),filled=num('filled')
   check(pending!==0n||!filled,'Enter original order size for fills')
   const lots=[['Arc','qtyArc'],['HyperEVM','qtyHyper'],['Elysium','qtyEly']].map(([chain,k])=>({
    id:k,mode:'simulation',owner:'protocol',chain,asset,amount:num(k),locked:k==='qtyEly'?num('locked'):0n}))
   for(const name of ['Arc','HyperEVM','Elysium','Gateway'])lots.push({id:name,mode:'simulation',owner:'protocol',chain:name,asset:'USDC',amount:(state&&state.index<5?state.balances[name]:decimal(value('fund'+name),6))*10n**12n,locked:0n})
   const acct=L.inventory(lots,asset,num('goal'),position,num('used'),num('equity',18,true))
   const sample=L.simulatedMarket(num('labPrice'),num('labDepth'),num('slip',0),value('simMarket'))
   check(sample.mark!==null,'EL1Read simulation unavailable · No price or depth. Hold and retry with a fresh reading.')
   const price=sample.mark,dynamic=value('labRatio')==='dynamic'
   const d=L.decide(acct,{price,depth:sample.depth,ratio:dynamic?10000n:numRatio(),
    maxSize:num('orderLimit'),impactBps:sample.impactBps,maxBps:num('slipLimit',0),funding:num('carry',0,true),dynamic,
    lot:asset==='BTC'?10n**13n:asset==='ETH'?10n**14n:10n**16n,orders:pending?[{id:'model',quantity:pending,filled}]:[]})
   figures('hedgeFigures',{'Demo oracle / mark':fmt(sample.oracle)+' / '+fmt(sample.mark),
    'Depth / impact':fmt(sample.depth)+' / '+sample.impactBps+' bps','Inventory':fmt(acct.held),'Available / committed':fmt(acct.available)+' / '+fmt(acct.locked),
    'USDC reserves':fmt(acct.reserves),'Model equity · USD':fmt(acct.reserves+acct.equity+acct.held*price/Q),
    'Net / target':fmt(acct.net)+' / '+fmt(acct.target),'Free margin · USD':fmt(acct.freeMargin),
    'Perp / pending':fmt(position)+' / '+fmt(d.pending),'Target perp':fmt(d.desired),
    ['Order · '+L.underlying(asset)]:d.order===0n?'Hold':(d.order<0n?'Sell ':'Buy ')+fmt(d.order<0n?-d.order:d.order),
    'Projected residual':fmt(d.residual),'Execution cost · USD':fmt(d.cost),'Funding cost · USD':fmt(d.carry)})
   put('labResult',(d.flags.join(' · ')||'Within scenario limits')+' · 5× margin model · 3.5 bps fee · one funding interval. Position includes past fills.')
  }catch(e){put('hedgeFigures','');put('labResult',e.message)}
 }
 function numRatio(){return decimal(value('labRatio'),0)}
 const amount=()=>decimal(value('fundRequired'),6)
 function balances(){
  return Object.fromEntries(['Arc','HyperEVM','Elysium','Gateway','HyperCore'].map(n=>[n,decimal(value('fund'+n),6)]))
 }
 function compare(){
  put('routeRows','')
  try{
   const {cash,reserved}=center.reserve()
   const routes=L.routes({...cash,Elysium:cash.Elysium-reserved},amount())
   for(const r of routes){
    const row=$('routeRows').insertRow()
    for(const cell of [r.source+(r.path.includes('CCTP')?' · CCTP':'')+(r.eligible?'':' · Insufficient'),fmt(r.free,6),fmt(r.fee,6),fmt(r.gas,6),r.seconds,r.risk])row.insertCell().textContent=cell
   }
   put('routeResult',routes[0].eligible?'Model preference · '+routes[0].path:'No fully funded route')
  }catch(e){put('routeResult',e.message)}
 }
 let state
 const storeKey=()=>'balanca:scenario:v1:'+(chain?.key||'simulation')
 function reset(){
  state=null
  try{sessionStorage.removeItem(storeKey())}catch{}
  put('advance','Preview operation');put('progress','')
 }
 function progress(){
  put('progress',L.stages[state.index]+' · '+fmt(state.amount,6)+' USDC · '+state.from+' '+fmt(state.balances[state.from],6)+' → '+state.to+' '+fmt(state.balances[state.to],6)+' · In transit '+fmt(state.pending,6)+' · Fee '+fmt(state.fee,6)+' USDC · Simulation')
  put('advance',L.stages[state.index+1]||'New preview')
 }
 function step(){
  try{
   if(!state||state.index===5){
    const [from,to]=paths[value('simRoute')],cash=balances()
    check(amount()>0n,'Positive amount required')
    if(from==='Elysium')check(cash.Elysium-amount()>=center.reserve().reserved,'Reserved for hedge')
    const fee=paths[value('simRoute')][2]==='CCTP Standard'?95000n:from==='Gateway'?75000n:0n
    state={index:0,from,to,amount:amount(),balances:cash,pending:0n,fee,initial:Object.values(cash).reduce((a,b)=>a+b)}
   }else state=L.advance(state)
   if(state.index===5){
    for(const [name,v] of Object.entries(state.balances))$('fund'+name).value=fmt(v,6).replaceAll(',','')
    compare();hedge()
   }
   progress();compare();hedge();center.refresh()
   try{sessionStorage.setItem(storeKey(),JSON.stringify({state,cash:balances(),route:value('simRoute')},(_,v)=>typeof v==='bigint'?String(v)+'n':v))}catch{}
  }catch(e){put('progress',e.message)}
 }
 function capital(){
  const busy=state&&state.index<5
  return {busy,cash:busy?state.balances:balances(),transit:busy?state.pending:0n}
 }
 function settleSwap(cost,reserved){
  check(!state||state.index===5,'Finish or reset the simulated transfer first')
  const remaining=decimal(value('fundElysium'),6)-cost
  check(remaining>=reserved,'Insufficient unreserved Elysium USDC')
  reset()
  $('fundElysium').value=fmt(remaining,6).replaceAll(',','')
  compare()
 }
 const center=HedgeCenter({lab,value,put,fmt,figures,num,hedge,settleSwap,capital,getChain:()=>chain,getMarket:()=>snapshot})
 function select(key){
  resetMarket()
  chain=key==='simulation'?null:C.get(key)
  account(null,null)
  $('includeArc').checked=chain?.family==='Arc'
  put('capitalNetwork',chain?chain.family+' '+chain.name:'Simulation')
  $(chain?'onlineLab':'offlineLab').append(lab)
  for(const el of lab.querySelectorAll('#lotFields input'))el.value=el.defaultValue
  $('labAsset').value='HYPE'
  $('simMarket').value='Normal'
  center.reset()
  put('proofResult','')
  for(const el of lab.querySelectorAll('#routeFields input'))el.value=el.defaultValue
  state=null;put('advance','Preview operation');put('progress','')
  try{
   const saved=JSON.parse(sessionStorage.getItem(storeKey()),(_,v)=>typeof v==='string'&&/^\d+n$/.test(v)?BigInt(v.slice(0,-1)):v)
   if(saved){
    state=saved.state
    $('simRoute').value=saved.route
    $('fundRequired').value=fmt(state.amount,6).replaceAll(',','')
    for(const [name,amount] of Object.entries(saved.cash)){
     if($('fund'+name))$('fund'+name).value=fmt(amount,6).replaceAll(',','')
    }
    progress()
   }
  }catch{reset()}
  hedge();compare();center.refresh()
 }
 function tab(key){
  if(key!=='readTab')resetMarket()
  if(key==='riskTab')$('hedgeInputs').open=true
 }
 select('simulation')
 $('labRun').onclick=hedge
 $('labAsset').onchange=()=>{
  $('lablabPrice').value={BTC:60000,ETH:3000,HYPE:65,WHYPE:65,SOL:150}[value('labAsset')]
  hedge()
 }
 lab.oninput=e=>{
  if(e.target.closest('#router')){reset();compare()}
  hedge()
 }
 $('runProof').onclick=()=>{
  const x=ProofReplay.run(chain?.key||'simulation',value('proofCase'))
  put('proofResult','Simulation · '+x.route+' · '+x.states.join(' → '))
 }
 $('compare').onclick=compare
 $('advance').onclick=step
 $('startOver').onclick=()=>{
  reset()
  for(const el of lab.querySelectorAll('#routeFields input'))el.value=el.defaultValue
  compare();hedge();center.refresh()
 }
 $('openRouter').onclick=()=>{
  $('readTab').click()
  $('paperMode').open=true
  $('router').open=true
  $('router').scrollIntoView({block:'center'})
 }
 return {select,account,tab,resetMarket}
})()
