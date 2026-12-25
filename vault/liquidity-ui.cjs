'use strict'
const {getAddress,parseUnits}=require('ethers')
const O=require('./operations.cjs'),L=require('./operation-log.cjs')
const {assess}=require('../automation/operational19.cjs')
const {display,dollars}=require('./dashboard.cjs')
const H=require('./hypercore.cjs'),Position=require('./positions.cjs')
const {ensure,fmt}=O
const R=require('./review235.cjs')
const $=id=>document.getElementById(id)
const put=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=v}
const compact=a=>a.slice(0,6)+'…'+a.slice(-4)
const stamp=t=>new Date(t).toISOString().replace('T',' ').slice(0,19)+' UTC'
const lim=['minInventory','maxInventory','maxGrossExposure','maxSkew','dailyVolumeLimit']
const inputs=['lpFloor','lpCeiling','lpGross','lpSkew','lpDaily']
function pairs(id,rows){
 const box=$(id)
 box.replaceChildren()
 for(const [key,value] of Object.entries(rows)){
  const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd')
  dt.textContent=key;dd.textContent=value;row.append(dt,dd);box.append(row)
 }
}
function mount({context,manifest,after,lock,update}){
 const Swap=require('./swap20.cjs'),panel=Swap.mount(execute)
 let tab,network,from,selection,selected,s,w,action,controller=new AbortController(),run=0
 let checking=false,busy=false,updating=false,following=false,edited=false,lastPoll=0,backoff=0,notice='',dirty=false
 const side=()=>$('lpToken').value
 const grants=require('./permit-ui234a.cjs').mount(()=>{
  const c=network,account=from,provider=window.ethereum,signal=controller.signal,id=run
  return {c,account,provider,signal,plan:s?.plan,paint,valid:()=>c&&id===run&&c===network&&from===account&&
   provider===window.ethereum&&selection==='V5'&&!signal.aborted&&!busy&&tab==='readTab'}
 },read,execute)
 let quoteTimer,quoteEpoch=0,lastQuote=0,atomicQuote,sized
 const pay=require('./payment236.cjs')
 function input(){
  if(selection!=='V5')return panel.input()
  const view=context().view,buy=$('forgeDirection').value==='buy',text=$('forgeSize').value
  const key=[network?.chain,from,buy,text,view?.market?.address].join('/')
  if(sized?.key===key)return sized.order
  ensure(view?.chain===network?.chain,'Waiting for the selected V5 network.')
  const order=pay.input(text,buy,view)
  sized={key,order}
  return order
 }
 function cancelQuote(){
  clearTimeout(quoteTimer);quoteEpoch++;atomicQuote=sized=null;panel.clear()
 }
 function schedule(delay=650){
  clearTimeout(quoteTimer)
  const generation=++quoteEpoch,id=run
  const refresh=()=>{
   if(id!==run||generation!==quoteEpoch||!['homeTab','tradeTab'].includes(tab)||network?.family!=='Elysium')return
   if(document.hidden||busy||updating||$('txReview').open){
    quoteTimer=setTimeout(refresh,1200);return
   }
   try{
    if(from&&log().pending())return
    input()
   }catch(e){
    if(selection==='V5'&&$('forgeSize').value.trim()){
     if(/Waiting|Fresh/.test(e.message))quoteTimer=setTimeout(refresh,3000)
     if(tab==='tradeTab'){panel.reveal(false);put('v4Message',e.message)}
    }
    return
   }
   // Only the existing read path can run without a user gesture. Preserve legacy handling.
   if(!context().verified||context().verified.pin===require('./forge-build.json'))execute('forgeQuote')
  }
  quoteTimer=setTimeout(refresh,delay)
 }
 for(const id of ['deskAmount','deskDownArrow','forgeSize','forgeDirection','forgeTrader']){
  $(id).addEventListener(id==='deskDownArrow'?'click':'input',()=>{
   cancelQuote();schedule()
  })
 }
 const active=()=>tab==='readTab'&&network?.family==='Elysium'
 const log=()=>from?L.journal(localStorage,network.chain,from):null
 const history=()=>{
  const box=$(tab==='eventsTab'?'manualHistory':tab==='tradeTab'?'swapHistory':'lpActivity')
  for(const el of [$('manualHistory'),$('swapHistory'),$('lpActivity')]){el.hidden=true;el.replaceChildren()}
  if(!from||!network)return
  let rows
  try{rows=log().list()}catch{return}
  for(const row of rows.slice(0,tab==='eventsTab'?30:4)){
   const line=document.createElement('div'),text=document.createElement('span')
   const target=row.amm===s?.a.address||row.amm===context().view?.market?.address
   const scope=selection==='V5'||row.atomic||row.version===5?(row.atomic||row.version===5||target&&selection==='V5'?'V5 · ':'Other market · '):''
   text.textContent=scope+L.status(row)+(row.included?' · #'+Number(row.block)+' · '+stamp(row.stamp):' · '+stamp(row.created))
   if(row.cost?.chargedWei)text.textContent+=' · paid '+fmt(BigInt(row.cost.chargedWei))+' HYPE'+(row.cost.deviation?' · wallet limits changed':'')
   else if(row.included&&row.fees)text.textContent+=' · fee verification pending'
   line.append(text)
   if(L.validHash(row.hash)){
    const a=document.createElement('a')
    a.href=(network.key==='testnet'?'https://testnet.elysium.kinetiq.xyz':network.key==='mainnet'?'https://elysium.kinetiq.xyz':network.explorer)+'/tx/'+row.hash;a.target='_blank';a.rel='noopener noreferrer';a.textContent=compact(row.hash)+' ↗'
    line.append(a)
   }else{
    const btn=document.createElement('button')
    btn.textContent='Recover by hash';btn.onclick=()=>recover(row);line.append(btn)
   }
   box.append(line)
  }
  box.hidden=!box.childElementCount
 }
 const P=require('./projection231.cjs')
 function projectForm(add){
  const {view,verified}=context(),snap=selected
  const obs=P.observation(view,network.chain)
  const core=verified?.c===network&&verified?.unit===10n**18n&&verified.core
  if(!obs.price&&core?.coin==='HYPE'&&Position.fresh(core.observedAt)){
   Object.assign(obs,{price:core.mark,position:core.position,time:core.observedAt,source:'Hyperliquid Info',
    quality:H.withinBand(core.oracle,core.mark)?'Info only':'Mark / oracle > 1%'})
  }
  const method=$('lpMethod').value,gap=P.target(snap),dual=add&&method==='dual',target=add&&method==='target'
  $('lpMethodRow').hidden=!add
  $('lpMethodNote').hidden=!dual&&!target
  $('lpTarget').hidden=!target
  $('lpTarget').disabled=!gap
  put('lpMethodNote',dual?'Two independent deposits. Review one token at a time. The first deposit stands even if you cancel the second.':
   target?gap==null?'Verify the inventory target first.':gap===0n?'Spot inventory is at or above target. No deposit required.':
   'To reach the target: '+fmt(gap)+' WHYPE. The strategy sets no matching USDC amount.':'')
  let n,invalid
  try{if($('lpAmount').value)n=O.amount($('lpAmount').value,side()==='base'?18:6)}catch(e){invalid=e.message}
  const value=n?P.equivalent(n,side(),obs.price):null,dp=side()==='base'?6:18
  put('lpEquivalent',invalid||(!n?'Estimated value · —':value==null?'Estimated value unavailable':'≈ '+
   (value===0n?'< '+fmt(1n,dp):display(value,dp,12))+(dp===6?' USDC':' WHYPE')))
  put('lpRate',(obs.price?'Reference '+display(obs.price,18,8)+' USDC / WHYPE · '+obs.source+' mark · '+stamp(obs.time)+' · '+obs.quality:
   'Waiting for a fresh price on '+network.name)+'. Estimate only. No conversion or second transfer.')
  const p=n&&P.preview(snap,side(),action,n,obs)
  $('lpProjected').hidden=!p
  if(!p)return
  const pair=k=>display(p.base[k],18,10)+' WHYPE / '+display(p.quote[k],6,6)+' USDC'
  put('lpAfterTitle',add?'After deposit':'After withdrawal')
  pairs('lpFuture',{'WHYPE reserve':fmt(p.base.reserves),'USDC reserve':fmt(p.quote.reserves,6),
   'Available liquidity':pair('available'),'Committed liquidity':pair('committed'),
   'Estimated pool value':p.value==null?'—':display(p.value,6,6)+' USDC',
   'Spot inventory':fmt(p.base.reserves)+' WHYPE','Net exposure':p.net==null?'Unverified':fmt(p.net)+' HYPE',
   'Deviation from target':p.deviation==null?'—':fmt(p.deviation)+' WHYPE'})
  put('lpBasis','Projection · '+(Date.now()-snap.stamp>=30000?'historical reserves':'reserves')+' at #'+snap.height+
   '. Includes only the selected token. Net exposure uses observed positions, excluding open orders.')
 }
 function calculate(){
  if(!action)return
  const add=action==='deposit',v=s?.[side()]
  projectForm(add)
  $('lpWrapPanel').hidden=!(side()==='base'&&from&&(s?.plan||from===s?.treasury))
  $('lpUnwrap').disabled=busy||checking||updating||!w||!w.balance
  $('lpWrap').disabled=busy||checking||updating||$('lpWrapPanel').hidden
  put('lpNative',s?.native!=null?'Wallet '+display(s.native,18,8)+' HYPE':'Native balance unavailable')
  const show=x=>fmt(x,v.dp)+' '+v.symbol
  const allow=add&&w?.allowance!=null&&v?'Allowance '+show(w.allowance):add?'Allowance —':'No approval required'
  put('lpAllowance',allow)
  put('lpBalance',w&&v?'Wallet '+show(w.balance):'Wallet balance —')
  $('lpMax').disabled=!w||busy||checking
  $('lpSubmit').disabled=true
  put('lpSubmit',add?'Review deposit':'Review withdrawal')
  const limit=w?O.maximum(s,side(),action,w.balance):null
  put('lpMaxAmount',limit==null?'':'Max '+show(limit))
  let reason=!from?'Connect your Treasury wallet.':checking?'Checking balance…':!s||!w?'Waiting for verified balances.':O.permission(s,from,action)
  const fallback=selected?.[side()]
  const t=v||fallback
  const rows=t?{'Current reserve':display(t.reserves,side()==='base'?18:6,8),
   'Committed':display(t.committed,side()==='base'?18:6,8),'Hedge reserve':display(t.hedge,side()==='base'?18:6,8),
   'Available':display(t.available,side()==='base'?18:6,8)}:{}
  if(s&&w&&$('lpAmount').value){
   try{
    const n=O.amount($('lpAmount').value,v.dp),p=O.preview(s,side(),action,w,n)
    if(p.after>=0n&&p.walletAfter>=0n){
     rows['Reserve after']=show(p.after);rows['Wallet after']=show(p.walletAfter)
     rows['WHYPE inventory']=fmt(p.inventory)
     rows['Delta vs target']=fmt(p.delta)+' WHYPE'
     rows['Net after · HYPE']=p.residual==null?'Unverified':fmt(p.residual)
     rows['Hedge impact']='No hedge trade'
    }
    reason=reason||p.reason
    const tokenOnly=s.plan&&s.paused&&from===s.treasury&&p.approval&&n<=p.ceiling&&!checking
    if(!reason||tokenOnly){
     $('lpSubmit').disabled=busy||updating
     if(p.approval){
      put('lpSubmit',w.allowance?'Review allowance reset':'Approve '+v.symbol)
      reason=(tokenOnly?'Approval only · deposit requires an open market. ':'Approval required · ')+(w.allowance?'Reset the current allowance first.':'Review the exact amount separately.')
     }else reason='Gas and simulation are checked before wallet confirmation.'
    }
   }catch(e){reason=reason||e.message}
  }
  if(add&&w?.balance===0n)reason=[reason,v.symbol==='WHYPE'?'Your WHYPE balance is zero. Native HYPE pays gas only.':'Your USDC balance is zero.'].filter(Boolean).join(' ')
  put('lpHint',reason||'Enter an amount to preview the change.')
  pairs('lpEstimate',rows)
 }
 function paint(){
  for(const id of ['forgeQuote','approveSwap','sendSwap','deskReview']){
   $(id).disabled=busy||updating
  }
  if(!active())return
  const {view,verified}=context(),x=view?.key===network.key?view:null
  const a=x?.market,summary=verified?.summary
  let r=a||summary&&{...summary,height:verified.block.height,stamp:verified.block.time,target:summary.rolesAndLimits.target,fee:verified.limits?.FEE,state:summary.rolesAndLimits}
  if(s&&(!r||r.height<=s.b.height))r={...s,height:s.b.height,stamp:s.b.time,fee:s.FEE,state:s}
  selected=r
  const g=r?.state,role=g?.treasury||s?.treasury,guardian=g?.guardian||s?.guardian
  const owner=from&&from===role,stop=from&&from===guardian
  const stale=r&&Date.now()-r.stamp>=30000
  const value=(k,d)=>r?display(r[k][d],k==='base'?18:6,6):'—'
  put('lpNetwork','WHYPE / USDC · '+network.family+' '+network.name+(selection==='V5'?' · V5':''))
  for(const [id,key] of [['Total','reserves'],['Available','available'],['Committed','committed']]){
   put('lp'+id,r?value('base',key)+' WHYPE':'—')
   put('lp'+id+'Usd',r?value('quote',key)+' USDC':'—')
  }
  put('lpWHYPE',value('base','reserves'));put('lpUSDC',value('quote','reserves'))
  put('lpHedge',r?value('quote','hedge')+' USDC':'—')
  const nav=!r?null:!r.base.reserves?r.quote.reserves:x?.freshInfo&&x.mark?r.base.reserves*x.mark/10n**30n+r.quote.reserves:null
  put('lpValue',dollars(nav,6));$('lpValue').title='Reserves only · WHYPE at Hyperliquid mark, excluding accrued fees.'
  put('lpFee',r?.fee!=null?display(BigInt(r.fee),2)+'%':'—')
  put('lpStatus',r?(r.paused?'Paused':'Open')+(stale?' · stale':''):'Unavailable')
  put('lpBlock',r?(stale?'Last known · ':'')+'#'+r.height+' · '+stamp(r.stamp):selection==='V5'?'Awaiting V5 verification.':network.key==='mainnet'?'No verified V4 deployment · import a manifest in Settings.':'Waiting for a verified V4 market.')
  put('lpRole',owner?'Treasury':stop?'Guardian':from?compact(from):'Wallet not connected')
  $('lpConnect').hidden=!!from
  put('lpConnect',$('accountMenu').classList.contains('wrong')?'Switch network':'Connect wallet')
  put('lpTreasury',role?'Treasury · '+role:'Treasury verified on contract read')
  put('lpAdminNote',!r?'A verified market is required for reserve operations.':r.paused?
   'Resume to enable Treasury deposits and withdrawals. Swaps still need fresh prices, liquidity and risk checks. Automation stays unchanged.':
   'Only the Treasury manages reserves. Pausing stops deposits, withdrawals and swaps.')
  const ready=!!r&&!!from&&!busy&&!updating
  grants.paint(!!(selection==='V5'&&s?.plan),!!owner,r?.paused,ready)
  $('lpResume').disabled=!ready||!owner||!r.paused||!!s&&!!O.permission(s,from,'resume')
  $('lpPause').disabled=!ready||!(owner||stop)||r.paused
  const editable=!!(ready&&owner&&r.paused)
  $('lpLimits').disabled=!editable||!edited
  inputs.forEach((id,i)=>{
   $(id).disabled=!editable
   if(!edited)$(id).value=g?.[lim[i]]!=null?fmt(BigInt(g[lim[i]])):''
  })
  put('lpLimitStatus',editable?'All five limits will be reviewed together.':'Requires the Treasury and a paused market.')
  const plan=assess(x)
  pairs('lpChecks',{'Reserve management':!r?'Unavailable':r.paused?'Paused':owner?'Treasury review':'Treasury only',
   'Reconciliation':g?.marginFresh===true?'Current at snapshot':g?.marginFresh===false?'Renewal required':'Unverified',
   'Swap':!r?'Unavailable':r.paused?'Paused':!r.base.available&&!r.quote.available?'No liquidity':'Contract quote required',
   'Finality lag':x?.finalityLag!=null?x.finalityLag+' s at snapshot':'Unavailable',
   'Hedge':plan.hedge.includes('FLAT')?'Flat · no order':plan.hedge.includes('OPERATOR_REVOKED')?'Operator revoked':'Requires verification',
   'Margin shortfall':plan.marginNeeded==null?'Unconfirmed':display(plan.marginNeeded,6)+' USDC',
   'Automation':x?.controls?.enabled?'Enabled':x?.controls?.dryRun?'Dry run':'Unverified'})
  put('lpNotice',notice)
  calculate()
 }
 function reset(){
  grants.clear()
  controller.abort();controller=new AbortController();run++
  s=w=action=selected=null;edited=checking=dirty=updating=false;lastPoll=backoff=0;notice=''
  $('lpMethod').value='single';$('lpUnwrapAmount').value=''
  $('lpWrapPanel').open=false;$('lpWrapAmount').value=''
  $('lpForm').hidden=true;$('lpSettings').open=false;$('lpAmount').value='';$('lpToken').value='base'
  for(const id of ['lpAdd','lpRemove'])$(id).setAttribute('aria-expanded','false')
  for(const id of inputs)$(id).value=''
  put('lpNotice','');put('priceStatus','');$('priceStatus').hidden=true
  for(const k of ['Reference','Oracle','Mark','Depth','Spread','Volatility','Slippage','Funding'])$('feed'+k).value=''
 }
 async function read(c,signal,progress){
  const m=await manifest(c,signal)
  ensure(!signal.aborted,'Selection changed.')
  const fallback=window.ethereum
  try{return await O.open(ChainRegistry,c,signal,m,progress)}
  catch(e){
   if(!e.temporary||!from||signal.aborted||!fallback?.request)throw e
   progress?.('Public RPC delayed · rechecking through the connected wallet')
   // No fallback across environments or for a failed identity check.
   const rpc=()=>async(method,params=[])=>{
    ensure(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call','eth_estimateGas','eth_getBalance',
     'eth_getStorageAt','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getTransactionCount','eth_gasPrice'].includes(method),'Read-only request.')
    ensure(!signal.aborted&&fallback===window.ethereum,'Wallet changed.')
    let timeout
    try{return await Promise.race([fallback.request({method,params}),new Promise((_,reject)=>{
     timeout=setTimeout(()=>reject(Error('Wallet RPC timeout.')),10000)
    })])}finally{clearTimeout(timeout)}
   }
   return O.open({rpc,block:ChainRegistry.block},c,signal,m,progress)
  }
 }
 async function poll(force=false){
  if(!active()||busy||updating||checking||document.hidden)return
  const observed=context().view?.market
  // A stale monitor snapshot must not require wallet connection or interaction.
  if(selection==='V5'&&!from)return // shared public ledger, no second RPC fanout
  if(selection!=='V5'&&!from&&(!observed||selection||Date.now()-(s?.b.time??observed.stamp)<20000))return
  if(!selection&&!selected&&network.key!=='testnet')return
  if(!force&&Date.now()-lastPoll<Math.min(60000,(from?12000:20000)*2**backoff))return
  const id=run,token=side(),signal=controller.signal,withdrawOnly=action==='withdraw'
  checking=true;calculate()
  try{
   const next=await read(network,signal)
   const [balance,native]=from?await Promise.all([O.wallet(next,token,from,!withdrawOnly).catch(()=>null),
    next.call('eth_getBalance',[from,next.b.tag]).then(BigInt).catch(()=>null)]):[null,null]
   next.native=native
   if(id!==run)return
   ensure(!s||next.b.height>=s.b.height,'Older checkpoint.')
   s=next;w=token===side()&&!(withdrawOnly&&action==='deposit')?balance:null;backoff=0
   await update(next,signal).catch(()=>{})
   if(id!==run)return
   if(notice.startsWith('Read delayed')||notice.startsWith('Balance unavailable'))notice=''
   if(from&&!balance)notice='Balance unavailable · checking again shortly.'
  }catch(e){
   if(id!==run)return
   backoff++;w=null;notice='Read delayed · '+e.message+' · retrying automatically.'
  }finally{
   if(id===run){
    lastPoll=Date.now();checking=false;paint()
    if(token!==side()||withdrawOnly&&action==='deposit')poll(true)
   }
  }
 }
 function sync(){
  const ctx=context(),key=$('netSelect').value
  const c=key&&key!=='simulation'?ChainRegistry.get(key):null
  const next=$('address').textContent.trim()
  const who=next&&/^0x[0-9a-f]{40}$/i.test(next)?getAddress(next):null
  if(network!==c||who!==from||selection!==ctx.selection){
   if(who||from)$('forgeTrader').value=who||''
   $('forgeTrader').readOnly=!!who
   $('forgeTrader').parentElement.hidden=!!who
   cancelQuote()
   reset();network=c;from=who;selection=ctx.selection
  }
  const different=tab!==ctx.tab
  if(different)cancelQuote()
  tab=ctx.tab
  $('liquidityManager').hidden=!active()
  if(different&&!active()&&!busy&&!updating){controller.abort();controller=new AbortController();run++;checking=false}
  history();paint()
  if(active())poll()
 }
 function showForm(next){
  if(next==='deposit'&&w?.allowance===null){w=null;lastPoll=0}
  $('lpMethod').value='single';$('lpUnwrapAmount').value=''
  $('lpWrapPanel').open=false;$('lpWrapAmount').value=''
  action=next
  $('lpForm').hidden=!next
  $('lpAdd').setAttribute('aria-expanded',String(next==='deposit'))
  $('lpRemove').setAttribute('aria-expanded',String(next==='withdraw'))
  put('lpTitle',next==='withdraw'?'Remove Liquidity':'Add Liquidity')
  $('lpAmount').value=''
  if(next){paint();poll();$('lpAmount').focus()}
 }
 $('lpAdd').onclick=()=>showForm('deposit')
 $('lpRemove').onclick=()=>showForm('withdraw')
 $('lpClose').onclick=()=>{showForm(null);$('lpAdd').focus()}
 $('lpConnect').onclick=()=>$($('accountMenu').classList.contains('wrong')?'switchChain':'connect').click()
 $('lpToken').onchange=()=>{w=null;$('lpAmount').value='';calculate();poll(true)}
 $('lpAmount').oninput=calculate
 $('lpMethod').onchange=calculate
 $('lpTarget').onclick=()=>{
  const n=P.target(selected)
  if(!n)return
  if(side()!=='base'){$('lpToken').value='base';$('lpToken').onchange()}
  $('lpAmount').value=fmt(n);calculate()
 }
 setInterval(()=>{if(active()&&action&&!document.hidden)projectForm(action==='deposit')},1500)
 $('lpMax').onclick=()=>{
  if(!w)return
  $('lpAmount').value=fmt(O.maximum(s,side(),action,w.balance),s[side()].dp);calculate()
 }
 inputs.forEach(id=>$(id).oninput=()=>{edited=true;$('lpLimits').disabled=false})
 async function reconcile(row,hash,id,manual=false){
  const c=network,account=from,j=log()
  return navigator.locks.request(j.key,async()=>{
   const current=j.list().find(r=>r.nonce===row.nonce)
   if(!current||current.finalized||id!==run||account!==from)return
   const check=await L.receipt(ChainRegistry.rpc(c,controller.signal),current,hash).catch(e=>{
    if(current.included&&/reorg|Block changed|Inconsistent receipt/.test(e.message))j.put({...current,included:false,finalized:false})
    throw e
   })
   if(id!==run)return
   j.put(check);history()
   if(current.included&&!check.included){notice='Inclusion lost · recover the receipt before signing.';dirty=true;w=null}
   if(!current.included&&check.included){
    if(!check.reverted){
     if(check.kind==='swap'||check.kind==='approve')cancelQuote()
     if(check.kind==='approve'&&['homeTab','tradeTab'].includes(tab))schedule(1200)
     if(check.kind==='setLimits')edited=false
     if(['wrap','unwrap'].includes(check.kind)){$('lpWrapPanel').open=false;$('lpWrapAmount').value=$('lpUnwrapAmount').value=''}
     if(check.kind==='deposit'&&$('lpMethod').value==='dual'&&action==='deposit'){
      $('lpToken').value=side()==='base'?'quote':'base'
      $('lpMethod').value='single'
     }
     if(['withdraw','deposit'].includes(check.kind))$('lpAmount').value=''
     w=null;lastPoll=0;dirty=check.kind!=='approve'
     window.dispatchEvent(new Event('balanca-refresh-data'))
    }
    notice=L.status(check)
   }
   if(manual)notice=L.status(check)
   paint()
   return check
  })
 }
 async function recover(row){
  const id=run
  if(busy||!navigator.locks)return
  try{
   const hash=await TxReview.ask({title:'Recover transaction',rows:{Action:'Recover by hash',Signer:row.tx.from,Destination:row.tx.to,Nonce:row.nonce,Chain:row.chain},
    data:row.tx,label:'Check receipt',input:true,valid:()=>run===id,notice:'Paste the transaction hash from your wallet. No resend or signature.'})
   if(!hash||id!==run){TxReview.close();return}
   const checked=await reconcile(row,hash.trim(),id,true)
   TxReview.finish(checked?L.status(checked):'Check Activity.')
  }catch(e){TxReview.failure(e)}
 }
 let nextCheck=0
 async function tick(){
  if(document.hidden||!network||busy||updating||following)return
  if(!from||!navigator.locks){poll();return}
  if(dirty){
   dirty=false
   const version=run
   updating=true;paint()
   try{await after()}finally{if(version===run){updating=false;paint()}}
   if(version!==run)return
  }
  poll()
  if(Date.now()<nextCheck)return
  nextCheck=Date.now()+12000
  const id=run
  following=true
  try{
   const rows=log().list().filter(r=>!r.finalized&&r.hash)
   const row=rows.find(r=>!r.included)||rows[Math.floor(Date.now()/12000)%rows.length]
   if(row)await reconcile(row,row.hash,id)
  }catch(e){
   if(id===run){notice='Receipt check delayed · '+e.message;paint()}
  }finally{following=false}
 }
 async function swapPlan(fresh,mode,who,signal,prior){
  const payment=input(),{buy,size}=payment
  let q
  if(fresh.plan){
   const blockers=require('../automation/v5/readiness233.cjs').constraints(fresh,buy,size,context().view)
   ensure(!blockers.length,'V5 · '+blockers.join(' · ')+'.')
   const A=require('./atomic232.cjs')
   const key=[fresh.c.chain,fresh.plan.planHash,who,buy,size,fresh.revision].join('/')
   if(!atomicQuote||atomicQuote.key!==key||atomicQuote.proof.expires<=Date.now()+4500){
    const proof=await A.fetchProof(fresh,who,buy,size,signal)
    ensure(!signal.aborted,'Selection changed.')
    atomicQuote={key,proof}
   }
   q=await A.trade(fresh,who,buy,size,atomicQuote.proof)
   const unspent=pay.bound(payment,q)
   if(buy)Object.assign(q.detail,{'Maximum budget':fmt(payment.budget,6)+' USDC','Not spent':fmt(unspent,6)+' USDC'})
  }else q=await O.trade(fresh,who,buy,size,prior)
  ensure(Date.now()<q.until,'Quote expired. Request a fresh quote.')
  if(mode==='forgeQuote'){
   const enough=q.w.balance>=q.required&&q.w.allowance>=q.required
   const [gas,price]=enough?await Promise.all([fresh.raw('eth_estimateGas',[q.tx]),fresh.raw('eth_gasPrice')]).catch(()=>[]):[]
   if(fresh.plan&&enough){
    const simulation=await fresh.raw('eth_call',[q.tx,'latest'])
    ensure(/^0x[0-9a-f]{64}$/i.test(simulation)&&BigInt(simulation)>0n,'V5 simulation failed.')
   }
   q.detail['Network fee']=gas&&price?fmt(BigInt(gas)*BigInt(price))+' HYPE':enough?'Unavailable':'Rechecked after approval'
   return {unsigned:true,atomic:!!fresh.plan,expires:q.until,
    next:q.w.balance<q.required?null:enough?'sendSwap':'approveSwap',detail:q.detail,gas:gas?String(BigInt(gas)):null,request:q.tx,block:fresh.b.height,
    status:q.w.balance<q.required?'Insufficient balance':!enough?'Approval required':!gas?'Contract quote · simulation pending':'Contract quote · rechecked at review'}
  }
  ensure(q.w.balance>=q.required,'Insufficient token balance.')
  if(fresh.plan){
   // An exact allowance is a separate transaction, never an extension of the proof.
   if(mode==='approveSwap')return O.approval(fresh,who,q.v,q.w.allowance,q.required)
   ensure(q.w.allowance>=q.required,'Approval required.')
   return q
  }
  const view=context().view
  let evidence
  if(view?.market?.address===fresh.a.address&&view.market.account===fresh.h.values.account&&view.freshInfo&&
    Position.fresh(view.accountTime)&&view.position!=null&&view.free!=null){
   evidence={observedAt:Math.min(view.accountTime,view.stamp),position:view.position,margin:view.free*10n**12n,oracle:view.oracle,mark:view.mark}
  }else{
   evidence=await H.observe(fresh.c,BalanceData.post,fresh.h.values.account,'HYPE',signal)
   ensure(evidence.index===(fresh.c.env==='testnet'?135:159)&&evidence.lot===10n**16n,'Verify the HYPE instrument and lot size.')
  }
  ensure(H.withinBand(evidence.oracle,evidence.mark),'Mark deviates from oracle by over 1%.')
  ensure(evidence.position===fresh.position&&fresh.marginFresh&&fresh.nativeAligned,'Reconcile the position before swapping.')
  ensure(evidence.margin>=fresh.minMargin*10n**12n||fresh.marginDeficit,'Reconcile the margin change before swapping.')
  ensure(Position.fresh(evidence.observedAt),'Exchange evidence expired.')
  const plan=mode==='approveSwap'?O.approval(fresh,who,q.v,q.w.allowance,q.required):q
  if(mode==='sendSwap')ensure(q.w.allowance>=q.required,'Approval required.')
  return {...plan,evidenceTime:evidence.observedAt,until:q.until}
 }
 async function execute(mode,again=false){
  const c=network,id=run,account=from,provider=window.ethereum
  const swap=['forgeQuote','approveSwap','sendSwap'].includes(mode),quote=mode==='forgeQuote'
  const prices=['loadPrices','sendReference','sendObservation'].includes(mode)
  const home=tab==='homeTab',target=prices?'priceStatus':swap?'v4Message':'lpNotice'
  if(busy||updating)return
  if(swap){clearTimeout(quoteTimer);quoteEpoch++}
  if(quote)lastQuote=Date.now()
  const ticket=swap?panel.reveal(home):null
  const signal=quote?AbortSignal.any([controller.signal,panel.signal()]):controller.signal
  const retry=(delay=12000)=>{if(panel.current(ticket))schedule(Math.max(delay,3000-Date.now()+lastQuote))}
  const valid=()=>(!swap||panel.current(ticket))&&id===run&&account===from&&network===c&&provider===window.ethereum&&!signal.aborted
  if(!lock(true)){notice='Verification in progress. Please wait.';put(target,notice);if(quote)retry(2000);return}
  let started=false,renew=false,proposal,pinned
  busy=true;paint()
  try{
   ensure(c&&c.family==='Elysium','Choose the deployed market.')
   const who=account||(quote&&$('forgeTrader').value.trim()?getAddress($('forgeTrader').value.trim()):null)
   if(prices){
    ensure(selection!=='V5','V5 uses independent atomic proofs. No V4 oracle transactions are required.')
    $('priceStatus').hidden=false
    put(target,'Checking Hyperliquid Info and HyperEVM L1Read…')
    const view=await Swap.remote(c,false,1n,signal)
    if(!valid())return
    Swap.showFeed(view)
    if(mode==='loadPrices')return
    ensure(view.oracle?.ready,'No publishable observation · '+view.oracle?.issues.join(' · '))
    proposal=view
   }
   if(quote&&!selection&&['testnet','mainnet'].includes(c.key)){
    const payment=input(),{buy,size}=payment
    const view=await Swap.remote(c,buy,size,signal).catch(()=>null)
    if(!valid())return
    const st=view?.state
    if(st&&st.amm===(context().view?.market?.address||(c.chain===require('../automation/config.cjs').postRotation.chain?require('../automation/config.cjs').postRotation.amm:null))&&
       Position.fresh(Number(st.block.timestamp)*1000)){
     if(st.paused){put(target,'Market paused · no executable swap.');retry(30000);return}
     const why=Swap.rejection(st,view.oracle)
     if(why){
      put(target,why);retry(20000)
      if(who){
       const w=await O.wallet({call:ChainRegistry.rpc(c,signal),b:{tag:st.block.number},a:{address:st.amm},
        base:{token:c.wrapped},quote:{token:c.usdc}},buy?'quote':'base',who).catch(()=>null)
       if(valid())put(target,why+' Wallet balance '+(w?fmt(w.balance,buy?6:18)+(buy?' USDC':' WHYPE'):'unavailable'))
      }
      return
     }
     if(!who&&st.quote.value){
      const q=st.quote.value
      put(target,'V4 · block '+Number(st.block.number)+' · '+fmt(BigInt(q.input),buy?6:18)+(buy?' USDC':' WHYPE')+
       ' → '+fmt(BigInt(q.output),buy?18:6)+(buy?' WHYPE':' USDC')+' · Connect your wallet to review.')
      const expires=1000*Math.min(+st.referenceTime+30,+st.market.time+30)
      if(Number.isSafeInteger(expires))panel.countdown(expires,()=>retry(300))
      return
     }
    }
   }
   if(quote&&selection==='V5'&&!who){
    const payment=input(),{buy,size}=payment
    const current=s&&s.b.time>Date.now()-15000?s:await read(c,signal)
    const reasons=require('../automation/v5/readiness233.cjs').constraints(current,buy,size,context().view)
    if(valid())put(target,'V5 · '+(reasons.length?reasons.join(' · '):'Connect a wallet for a trader-bound quote.'))
    retry(20000);return
   }
   ensure(who,'Connect the required wallet.')
   if(swap&&!quote)ensure(!$('forgeTrader').value.trim()||getAddress($('forgeTrader').value.trim())===account,'Use the connected trader address.')
   if(!quote){
    ensure(provider?.request&&navigator.locks,'Connect a wallet in a secure browser.')
    TxReview.start('Review transaction',again);started=true
    ensure(!log().pending(),'Submission pending. Recover it in Activity before making another transaction.')
    const [accounts,chain]=await Promise.all(['eth_accounts','eth_chainId'].map(method=>provider.request({method})))
    ensure(valid()&&getAddress(accounts[0])===account&&BigInt(chain)===BigInt(c.chain),'Switch to the selected wallet and network.')
   }
   const progress=text=>{if(valid()){put(target,text);if(started)TxReview.stage(text)}}
   async function prepare(prior){
   const held=prior?.proof||(swap&&selection==='V5'?atomicQuote?.proof:null)
   if(held)await R.nextRound(held,prior?.until,signal,progress,valid)
   let fresh=await read(c,signal,progress)
   ensure(valid(),'Wallet or market changed.')
   // Verification of all bytecodes, roles, permissions and balances takes
   // multiple RPC envelopes. Refresh that snapshot during proof collection.
   const collect=async task=>{
    let timer,refresh
    try{
     timer=setTimeout(()=>{refresh=read(c,signal).catch(()=>null)},4500)
     const proof=await task()
     const next=await refresh
     if(next){
      ensure(next.plan?.planHash===fresh.plan.planHash&&next.revision===fresh.revision&&next.sequence===fresh.sequence&&
       next.b.height>=fresh.b.height,'Market changed. Review again.')
      fresh=next
     }
     return proof
    }finally{clearTimeout(timer)}
   }
   let plan
   if(prices){
    plan=Swap.pricing(fresh,who,mode,proposal)
   }else if(swap){
    pinned=fresh.b.height
    const trade=()=>swapPlan(fresh,mode,who,signal,prior&&!fresh.plan&&prior.until>Date.now()?prior.until/1000:undefined)
    plan=fresh.plan&&!quote?await collect(trade):await trade()
    if(quote){if(valid()){ensure(plan.expires>Date.now(),'Quote expired. Request a new quote.');panel.present(plan,home,()=>retry(300))};return {}}
   }else if(mode==='reconcileAtomic'){
    progress('Checking the Witness and Reconciler proofs')
    if(prior?.proof&&prior.until>Date.now()+5000){
     const [nonce]=await fresh.a.read('nonces',[who])
     require('./reconcile234a.cjs').verify(fresh,who,prior.proof,nonce,Date.now())
     plan=prior
    }else plan=await collect(()=>require('./reconcile234a.cjs').reconcile(fresh,who,signal))
   }else if(mode==='wrap'||mode==='unwrap'){
    ensure(action&&side()==='base'&&$('lpWrapPanel').open,'Open the separate wrap form.')
    plan=await O[mode](fresh,account,O.amount($(mode==='wrap'?'lpWrapAmount':'lpUnwrapAmount').value,18))
   }else if(['deposit','withdraw','approve'].includes(mode)){
    const n=O.amount($('lpAmount').value,fresh[side()].dp)
    plan=await O.reserve(fresh,account,side(),action,n,mode==='approve')
   }else{
    const args=mode==='setLimits'?inputs.map(k=>{
     const v=$(k).value.trim().replace(',','.')
     ensure(/^\d+(\.\d{1,18})?$/.test(v)&&v.length<78,'Check the market configuration.')
     return parseUnits(v,18)
    }):[]
    plan=O.manual(fresh,account,mode,args)
   }
   progress('Simulating · checking balance, nonce and gas')
   const snapshot=fresh.b.time<Date.now()-10500?await read(c,signal,progress):fresh
   ensure(snapshot.a.address===fresh.a.address&&snapshot.revision===fresh.revision,'Market changed. Review again.')
   const p=await O.simulate(snapshot,plan)
   ensure(valid(),'Wallet or market changed.')
   return {p,fresh:snapshot}
   }
   let {p,fresh}=await prepare()
   if(quote)return
   const j=log()
   let row,changes
   while(!row){
    if(changes)TxReview.start('Review updated transaction',true)
    const rows={Action:L.title[p.kind],Changes:changes,Network:c.family+' '+c.name+' · '+c.chain,Signer:account,Destination:p.tx.to,
     ...p.detail,'Estimated gas':BigInt(p.gas),'Estimated network fee':fmt(BigInt(p.gas)*BigInt(p.price))+' HYPE',
     'Native value':fmt(BigInt(p.tx.value))+' HYPE','Pending nonce':BigInt(p.nonce),'Block / revision':p.block.height+' / '+p.revision,Simulation:'Passed · eth_call'}
    if(p.fees)Object.assign(rows,require('./fees234.cjs').display(p.fees))
    const expires=Date.now()+R.duration(p.kind)
    const approved=await TxReview.ask({prepared:true,rows,visual:true,
     notice:p.proof?'Proof validity is separate. Evidence refreshes automatically. Confirm in your wallet before the inclusion deadline.':
      'Balances, fees, nonce and simulation will be checked again before the wallet request.',
     data:{...p.tx,...p.fees?.fields,chainId:c.chain,nonce:p.nonce},valid,expires,renewable:true})
    if(approved===TxReview.refresh){renew=true;return}
    if(!approved)return
    row=await navigator.locks.request(j.key,async()=>{
     ensure(valid()&&Date.now()<expires,'Review expired. Start a new review.')
     ensure(!j.pending(),'Submission pending. Recover it in Activity before making another transaction.')
     let next=await prepare(p)
     if(next.p.proof&&(!R.current(next.p)||R.inclusionHeadroom(next.p)<8000)){
      progress('Renewing short-lived proofs before opening your wallet')
      await R.nextRound(next.p.proof,0,signal,progress,valid)
      atomicQuote=null
      next=await prepare()
     }
     const original=await next.fresh.raw('eth_getBlockByNumber',[p.block.tag,false])
     ensure(original?.hash===p.block.hash&&next.fresh.b.height>=p.block.height,'Review block changed. Check canonical history.')
     changes=R.compare(p,next.p)
     if(p.fees&&!changes)next.p.fees=p.fees
     p=next.p;fresh=next.fresh
     if(changes)return null
     if(p.proof)await require('./reconcile234a.cjs').active(fresh,p.proof,signal)
     if(p.proof)ensure(R.inclusionHeadroom(p)>5000,'Insufficient inclusion time. No transaction sent. Review a fresh proof.')
     const safe=()=>valid()&&R.current(p)&&(p.evidenceTime==null||Position.fresh(p.evidenceTime))
     ensure(safe(),'Evidence expired before wallet request. No transaction sent.')
     return L.dispatch({s:fresh,p,provider,log:j,valid:safe,handoff:TxReview.handoff})
    })
   }
   if(!valid()){TxReview.finish('Submitted · check Activity on the original network.');return}
   history();put(target,'Transaction pending · '+row.hash)
   let result
   for(let i=0;i<4&&valid();i++){
    await new Promise(resolve=>setTimeout(resolve,1200+i*500))
    if(!valid())break
    try{result=await reconcile(row,row.hash,id)}catch(e){notice='Receipt check delayed · '+e.message;break}
    if(result?.included)break
   }
   const text=L.status(result||row)+' · '+row.hash
   if(valid()||swap&&result?.included&&id===run){
    put(target,text);notice=text
    if(swap)panel.receipt(home,c,row.hash)
   }
   TxReview.finish(text,!!result?.reverted)
  }catch(e){
   if(started)TxReview.failure(swap&&e.revertData?Error(Swap.readable(e)):e)
   if(valid()){
    const msg=(Number(e.code)===4001?'Transaction rejected · ':quote?'':'Transaction failed or unconfirmed · ')+(quote?Swap.quoteError(e,pinned):swap?Swap.readable(e):e.message)
    if(!swap&&!prices)notice=msg
    put(target,msg);history()
    if(quote&&/expired|stale|unavailable|rejected|timeout|rate limit/i.test(msg))retry(15000)
   }
  }finally{
   busy=false;lock(false)
   if(valid()){
    if(renew)return execute(mode,true)
    tick()
   }
   // Editing the amount invalidates the old ticket, but must release the quote controls.
   paint()
  }
 }
 $('lpSubmit').onclick=()=>{
  if(!s||!w||!action)return
  const n=O.amount($('lpAmount').value,s[side()].dp)
  execute(O.preview(s,side(),action,w,n).approval?'approve':action)
 }
 $('lpWrap').onclick=()=>execute('wrap')
 $('lpUnwrap').onclick=()=>execute('unwrap')
 $('lpPause').onclick=()=>execute('pause')
 $('lpResume').onclick=()=>execute('resume')
 $('lpLimits').onclick=()=>execute('setLimits')
 setInterval(tick,2000)
 window.addEventListener('balanca-wallet-session',sync)
 window.addEventListener('storage',history)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){lastPoll=0;tick()}})
 return {sync,execute}
}
module.exports={mount}
