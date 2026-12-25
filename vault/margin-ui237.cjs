'use strict'
const {formatUnits,getAddress}=require('ethers')
const Route=require('../automation/activation21/route237.cjs')
const Risk=require('../automation/activation21/risk237.cjs')
const Transfer=require('./margin-transfer237.cjs')
const $=id=>document.getElementById('hm'+id)
const put=(id,s)=>$(id).textContent=s
const money=n=>n==null?'—':formatUnits(n,6)+' USDC'
const base=n=>n==null?'—':formatUnits(n,18)+' HYPE'
const time=t=>t?new Date(+t).toLocaleString():'—'
const fresh=d=>!!d?.verified&&[d.at,d.l1At].every(x=>x<=Date.now()+1500&&Date.now()-x<15000)
const prompt='Account not registered. Verify the dedicated account on Hyperliquid before funding.'
function grid(node,fields,wrap=false){
 const rows=[]
 for(const [label,value] of Object.entries(fields)){
  const dt=document.createElement('dt'),dd=document.createElement('dd')
  dt.textContent=label;dd.textContent=value??'—'
  if(wrap){const box=document.createElement('div');box.append(dt,dd);rows.push(box)}
  else rows.push(dt,dd)
 }
 node.replaceChildren(...rows)
}
function view(r,s,d){
 if(!s||s.account!==r.user||s.amm!==r.amm||s.mandate!==r.mandate||s.treasury!==r.treasury||String(s.minMargin)!==r.min)return {}
 const floor=BigInt(s.minMargin),operator=BigInt(s.operator)===0n?'Revoked':s.operator===r.operator?'Configured':'Verify identity'
 if(!d?.verified||d.plan!==r.plan||d.account!==r.user||d.chain!==r.chain||d.hyper!==r.source)return {floor,operator}
 const gap=floor-BigInt(d.free)
 return {floor,operator,gap:gap>0n?gap:0n,
  liquidation:BigInt(d.maintenance)>0n?(BigInt(d.equity)<=BigInt(d.maintenance)?'Maintenance breach':'Above maintenance'):
   d.perp==='0'&&d.used==='0'?'No open position':'—'}
}
function mount(context){
 const section=document.getElementById('hedgeMargin'),dialog=$('Dialog')
 let r,d,who,mode,v,challenge,busy=false,reading,accountNo=0,version=0,active=false,recovering=false
 const allowed=()=>!!who&&!!r&&[r.user,r.treasury].includes(who)
 const control=()=>who===r.user||challenge?.plan===r.plan&&challenge.until>Date.now()
 const state=()=>context().direct?.chain===r?.chain?context().direct.state:null
 const get=async (ref,path='margin')=>{
  const resp=await fetch('/api/v5/'+path+'?network='+ref.network,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(13500)})
  const a=await resp.json()
  if(!resp.ok||a.account!==ref.user||a.chain!==ref.chain||a.plan!==ref.plan||a.hyper!==ref.source)throw Error('Unverified margin response.')
  return a
 }
 function log(){
  if(!allowed())return []
  return Transfer.journal(localStorage,r,who).read()
 }
 const pending=()=>allowed()?Transfer.journal(localStorage,r,who).open():null
 async function accounts(){
  const ticket=++accountNo,p=window.ethereum
  let a=null
  try{a=getAddress((await p.request({method:'eth_accounts'}))[0])}catch{}
  if(ticket!==accountNo||p!==window.ethereum||!r)return
  if(who!==a){
   who=a;v=null;version++
   if(dialog.open&&mode==='add')dialog.close()
  }
  paint()
 }
 function diagnostics(s,x){
  if(!x.floor||!fresh(d)||!context().direct?.base)return ''
  try{
   const q=Risk.calibrate({stock:BigInt(context().direct.base.reserves),position:BigInt(d.perp),price:BigInt(d.mark),
    lot:10n**16n,positionCap:BigInt(s.maxPosition),daily:BigInt(s.dailyLimit),usedDay:BigInt(s.dailyUsed),
    grossCap:BigInt(s.maxGrossExposure),residualCap:BigInt(s.maxResidual),floor:x.floor,free:BigInt(d.free),
    maintenance:BigInt(d.maintenance),equity:BigInt(d.equity),active:s.operator===r.operator,pending:BigInt(s.pending)!==0n})
   return 'Opening minimum '+base(q.openingMin)+' · remaining daily limit '+base(q.remaining)+' · net '+base(q.net)
  }catch{return 'Order sizing unavailable'}
 }
 function paint(){
  if(!r)return
  const s=state(),x=view(r,s,d),a=d?.verified?d:null,current=fresh(d),manager=context().publicView?.controls
  let status
  try{status=pending()?.state}catch{status='Recovery Required'}
  const role=d?.registered===true?'Registered':d?.registered===false?'Not registered':'Unverified'
  put('Health',!current||x.gap==null?'Awaiting verification':x.gap?'Margin deficit':'Floor covered')
  $('Health').dataset.ok=String(current&&x.gap===0n)
  put('Source',r.network+' · '+(a?a.source:'HyperCore verification pending')+' · '+time(a?.at)+(a&&!current?' · stale, refreshing':''))
  grid($('Metrics'),{'Available Margin':money(a?.free),'Total Equity':money(a?.equity),'Used Margin':money(a?.used),
   'Maintenance Margin':money(a?.maintenance),'Minimum Margin':money(x.floor),'Margin Deficit':money(x.gap),
   'Funding Status':status||(x.gap==null?'—':x.gap?'Unfunded deficit':'Covered'),'Hedge Position':base(a?.perp),
   'Liquidation Risk':x.liquidation,'Account Status':role,'Last Reconciliation':s?.positionAt!=null?(BigInt(s.positionAt)?time(Number(s.positionAt)*1000):'None recorded'):'—',
   'Operator':x.operator},true)
  put('Rule',diagnostics(s,x))
  const archived=context().publicView?.archive?.history?.[0]
  const condition=manager?.emergency?'Emergency stop':manager?.margin?'Monitoring · '+time(manager.at):
   archived?'Last checkpoint · '+time(archived.stamp):'Monitor unverified'
  put('Automation','Autonomous Margin Manager · '+condition+' · no capital grant')
  $('Add').hidden=!allowed()
  $('Refresh').disabled=!!reading
  $('Alert').hidden=!(current&&x.gap>0n&&context().tab==='homeTab')
  put('Shortcut','Hedge margin · '+money(x.gap)+' deficit ↗')
  put('Status',d?.registered===false?prompt:!current?'Checking current margin and independent account data.':!allowed()?'Public view · the Treasury and dedicated account can review funding.':'Funding is separate from pool liquidity.')
  if(dialog.open&&mode!=='history')describe()
 }
 function details(item){
  const a=d?.verified?d:null,x=view(r,state(),d)
  const amount=item?.amount
  return {'From':'HyperEVM '+r.network+' · '+r.source,'To':'HyperCore Perps · DEX 0',
   'Source wallet':allowed()?who:'No authorized source','Dedicated account':r.user,'USDC':r.token.address,
   'Route':'Circle CoreDepositWallet · depositFor','Contract':r.wallet.address,
   'Available USDC':money(item?.balance??v?.balance),'Allowance':money(item?.allowance??v?.allowance),
   ...(v?.block&&!item?.fees?{'Source block':'#'+Number(v.block.number)+' · '+time(Number(v.block.timestamp)*1000)}:{}),
   'Spot · dedicated':money(a?.spotFree),'Current Perps margin':money(item?.before??a?.free),
   'Minimum Margin':money(x.floor),'Margin Deficit':money(x.gap),
   'Amount':money(amount),'Projected free margin':money(item?.net),'Transfer fee':a?.registered===true&&v?.exists?'No creation fee · existing account':'Unverified',
   'Gas':item?'See fee estimate below':'Quoted after preflight','Confirmation':'HyperEVM finality + Perps ledger · variable',
   'Account Status':d?.registered===false?'Not registered':d?.registered===true?'Registered':'Unverified',
   'Account mode':d?.mode??'—','Operator agent':d?.operatorAgent==null?'—':d.operatorAgent?'Listed':'Not listed',
   'Accounting':'Separate capital · not pool income'}
 }
 function describe(){
  const add=mode==='add',a=add&&allowed()
  let open=null,msg='',plan
  try{open=pending()}catch{msg='Recovery Required'}
  $('Recovery').hidden=!open
  $('Hash').hidden=!!open?.hash
  $('Quote').hidden=!a
  $('Actions').hidden=!a||!!open
  $('Claim').hidden=who!==r.user
  let value
  try{value=Route.quantity($('Amount').value)}catch(e){if($('Amount').value)msg=e.message}
  if(open)msg=open.state+' · '+(open.hash||'Recover by verified hash. Never resend.')
  else if(d?.registered===false)msg=prompt
  else if(!fresh(d))msg='Waiting for matching Hyperliquid and HyperEVM data.'
  else if(!d?.registered||d.mode!=='default')msg='Verify registration and standard Perps account mode on Hyperliquid.'
  else if(!view(r,state(),d).floor)msg='Refresh the current V5 mandate.'
  else if(!control())msg='Connect the dedicated account to verify control before using Treasury funds.'
  else if(!v?.exists)msg='Verifying HyperEVM route and account registration.'
  else if(value){
   if(v.balance<value)msg='Insufficient HyperEVM USDC. AMM balances cannot fund this route.'
   else if(!v.native)msg='Source wallet requires HYPE on HyperEVM for network fees.'
   else if(v.allowance&&v.allowance<value)msg='Revoke the partial USDC allowance in your wallet before a new exact approval.'
   else plan={amount:value,net:BigInt(d.free)+value}
  }
  $('Review').disabled=!plan||busy
  put('Review',v&&value&&v.allowance<value?'Review USDC approval':'Review Margin Deposit')
  put('Message',msg||'Awaiting Review')
  grid($('Info'),details(plan??(add&&value?{amount:value}:null)))
 }
 async function history(){
  const ref=r,account=who,entries=[]
  put('Message','Checking HyperCore and finalized snapshots…')
  const [f,m]=await Promise.all(['funding','mandate-log'].map(name=>get(ref,name).catch(()=>null)))
  if(r!==ref||!dialog.open||who!==account||mode!=='history')return
  try{for(const i of log())entries.push([i.at,i.kind+' · '+money(i.amount)+' · '+i.state+(i.bill?' · '+formatUnits(i.bill.chargedWei,18)+' HYPE fee':'')+(i.hash?' · '+i.hash:'')])}catch{entries.push([Date.now(),'Local history unavailable'])}
  for(const e of f?.events||[])entries.push([e.time,e.kind+' · '+(e.size?e.size+' HYPE':money(e.amount))+' · '+e.hash])
  for(const e of m?.events||[])entries.push([e.time,'Finalized #'+e.height+' · '+e.kind+' · '+(e.operator||e.sequence||'')+' · '+e.hash])
  let last
  for(const row of [...(context().publicView?.archive?.history||[])].reverse()){
   const h=JSON.parse(row.body)
   if(h.account!==r.user||h.plan!==r.plan)continue
   if(!last||h.free!==last.free||h.position!==last.position||h.sequence!==last.sequence)
    entries.push([row.stamp,'#'+h.height+' · '+money(h.free)+' free · '+base(h.position)+' position · sequence '+h.sequence])
   last=h
  }
  const s=state()
  if(s?.positionAt&&BigInt(s.positionAt)>0n)entries.push([Number(s.positionAt)*1000,'Mandate reconciliation · sequence '+s.sequence])
  $('Log').replaceChildren(...entries.sort((a,b)=>b[0]-a[0]).map(([t,label])=>{
   const p=document.createElement('p');p.textContent=time(t)+' · '+label;return p
  }))
  put('Message','24h HyperCore ledger, fills and V5 checkpoints · wallet submissions stay on this device. '+
   (m?'Mandate #'+m.from+'–'+m.to+' · '+m.provider+'. ':'Recent mandate logs unavailable. ')+
   (!f?.ledgerAvailable||!f?.fillsAvailable?'Partial source coverage. ':'')+(entries.length?'':'No verified entries available.'))
 }
 async function balances(){
  const ref=r,from=who
  if(!allowed()||!dialog.open||mode!=='add')return
  try{
   const raw=ChainRegistry.rpc(Transfer.source(ref),AbortSignal.timeout(22500))
   const value=await Route.probe(raw,ref,await raw('eth_getBlockByNumber',['latest',false]),from)
   if(r===ref&&from===who){v=value;paint()}
  }catch{if(r===ref&&from===who){v=null;paint();if(d?.registered)put('Message','Route check failed. Refresh before funding.')}}
 }
 async function refresh(){
  if(!r||reading)return
  const ref=reading=r
  paint()
  try{const next=await get(ref)
   if(ref===r&&(next.verified||!fresh(d)))d=next
  }catch{}finally{if(ref===reading){reading=null;paint()}}
 }
 function show(which){
  if(!r)return
  mode=which
  $('Amount').value='';$('Hash').value=''
  put('Log','');put('Info','');put('Message','')
  put('Name',mode==='history'?'View Funding History':mode==='add'?'Add Hedge Margin':'View Hedge Account')
  $('Official').href=(r.network==='testnet'?'https://app.hyperliquid-testnet.xyz':'https://app.hyperliquid.xyz')+'/trade/HYPE'
  for(const id of ['Actions','Quote','Recovery','Official','Info'])$(id).hidden=mode==='history'
  dialog.showModal()
  dialog.scrollTop=0
  if(mode==='history')return void history()
  describe();refresh();balances()
 }
 async function recover(manual=false){
  if(!allowed()||!navigator.locks||recovering||busy)return
  const ref=r,from=who
  try{
   const i=pending()
   if(!i||!manual&&!i.hash)return
   recovering=true
   const status=await Transfer.recover(ref,from,manual?$('Hash').value.trim():null,()=>get(ref),()=>get(ref,'funding'))
   if(ref===r&&who===from){if(status==='Approval finalized'){v=null;balances()}paint();put('Status',status);if(dialog.open)put('Message',status)}
  }catch{if(ref===r)put(dialog.open?'Message':'Status','Recovery Required · verify the original transaction. Never resend.')}
  finally{recovering=false}
 }
 async function run(proof){
  if(busy||!allowed()||(!proof&&(!d?.registered||!fresh(d)))||!navigator.locks)return
  const ref=r,from=who,provider=window.ethereum
  busy=true
  try{
   const amount=proof?null:Route.quantity($('Amount').value)
   if(+await provider.request({method:'eth_chainId'})!==ref.source)await ChainRegistry.switchChain(Transfer.source(ref),provider)
   if(r!==ref||await Transfer.identity(provider,ref)!==from)throw Error('Account changed. Review again.')
   if(proof){challenge=await Transfer.claim(provider,ref);paint();put('Message','Verified control. You may reconnect the Treasury.');return}
   if(!dialog.open||mode!=='add'||Route.quantity($('Amount').value)!==amount)throw Error('Review the amount again.')
   dialog.close()
   const nonce=version
   await Transfer.send(ref,from,amount,challenge,provider,()=>get(ref),()=>r===ref&&version===nonce&&who===from&&provider===window.ethereum,details)
  }catch(e){put(dialog.open?'Message':'Status',+e.code===4001?'Wallet request rejected.':'Check the connected account and HyperEVM network before reviewing.')}
  finally{busy=false;paint()}
 }
 const sync=()=>{
  const c=context(),key=c.enabled&&c.network
  if(r?.network!==key){
   if(!r&&!key)return
   ++version;challenge=d=v=reading=who=null
   if(dialog.open)dialog.close()
   r=key?Route.scope(key):null
   $('Risk').hidden=$('Activity').hidden=$('Alert').hidden=section.hidden=true
   if(r){accounts();refresh()}
  }
  if(!r)return
  section.hidden=c.tab!=='readTab'
  $('Risk').hidden=c.tab!=='riskTab';$('Activity').hidden=c.tab!=='eventsTab'
  active=['homeTab','readTab','riskTab'].includes(c.tab)
  paint()
 }
 $('Amount').oninput=describe
 $('Refresh').onclick=()=>{refresh();accounts()}
 $('Risk').onclick=$('Shortcut').onclick=()=>{document.getElementById('readTab').click();section.scrollIntoView({block:'start'})}
 $('Activity').onclick=$('History').onclick=()=>show('history')
 $('Account').onclick=()=>show('account')
 $('Add').onclick=()=>show('add')
 $('Claim').onclick=()=>run(true)
 $('Review').onclick=()=>run(false)
 $('Recover').onclick=()=>recover(true)
 window.addEventListener('balanca-wallet-session',()=>{version++;if(r)accounts()})
 window.addEventListener('storage',e=>{if(r&&e.key?.startsWith('prommx.margin.'))paint()})
 setInterval(()=>{
  if(!r||document.hidden)return
  if(active||dialog.open)refresh()
  if(dialog.open&&mode==='add'&&(!v||Date.now()-Number(v.block.timestamp)*1000>30000))balances()
  if(dialog.open&&mode==='history')history()
  if(window.ethereum)accounts()
  recover()
 },12500)
 return {sync}
}
module.exports={mount,view,fresh}
