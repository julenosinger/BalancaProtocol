// Presentation only. Wallet access and source acquisition stay outside this view.
const UnifiedBalance=(()=>{
 const node=typeof module!=='undefined'
 const base=node?require('./balances/common.js'):BalanceData
 const engine=node?require('./balances/engine.js'):UnifiedEngine
 const routes=node?require('./balances/routes.js'):CapitalRouting
 const {display}=base
 const colors=['#77e8b2','#cca8ff','#83ccff','#efb485','#aab8ee','#f1a3c3','#70e4df','#f6dc89','#aecb77','#7db2f4','#bcbaff','#ffc8ab']
 function mount(options={}){
   const $=id=>document.getElementById(id)
   const put=(id,value)=>$(id).textContent=value
   const states={elysium:'ubElysiumState',hyper:'ubHyperState',core:'ubCoreState',gateway:'ubGatewayState'}
   const fields=['ubElysium','ubHyper','ubGateway','ubGateGas','ubWrap','ubHyperGas','ubCoreEquity','ubCoreMargin','ubCoreWithdrawable','ubExposure','ubPending','ubCount']
   const containers=['ubDomains','ubSegments','ubLegend','ubPositions']
   function state(key,value,level=''){
     put(states[key],value)
     $(states[key]).className='ubState '+level
   }
   function clear(loading){
     fields.forEach(id=>put(id,'—'))
     containers.forEach(id=>$(id).replaceChildren())
     Object.keys(states).forEach(key=>state(key,loading?'Reading…':'Not read'))
     $('ubEmpty').hidden=$('ubPositionDetails').hidden=true
     $('ubPositionDetails').open=false
     put('ubPlaceholder',loading?'Reading deposits…':'No snapshot')
     $('ubPlaceholder').hidden=false
     $('ubExpand').hidden=true
     $('ubExpand').setAttribute?.('aria-expanded','false')
     put('ubDistribution','Confirmed deposits by network')
   }
   function walletResult(key,v){
     const isE=key==='elysium'
     put(isE?'ubElysium':'ubHyper',display(v.values[0])+' USDC')
     put(isE?'ubGateGas':'ubHyperGas',display(v.native,18)+' HYPE')
     if(isE)put('ubWrap',display(v.values[1],18)+' WHYPE')
     state(key,'Block '+v.height.toLocaleString('en-US'),'ok')
   }
   function coreResult(v){
     put('ubCoreEquity',display(v.equity,8)+' USD')
     put('ubCoreMargin',display(v.margin,8)+' USD')
     put('ubCoreWithdrawable',display(v.withdrawable,8)+' USD')
     state('core',v.positions===null?'Positions unavailable':'Default perp account',v.positions===null?'warn':'ok')
     if(v.positions===null)return
     put('ubExposure',display(v.notional,8)+' USD')
     put('ubPositionCount',v.positions.length+(v.positions.length===1?' open position':' open positions'))
     $('ubPositionDetails').hidden=false
     for(const p of v.positions){
       const row=$('ubPositions').insertRow()
       for(const value of [p.coin,p.size<0n?'Short':'Long',display(p.size<0n?-p.size:p.size,8),display(p.notional,8)])
         row.insertCell().textContent=value
     }
   }
   function item(tag,text,cls=''){
     const e=document.createElement(tag)
     e.textContent=text;e.className=cls
     return e
   }
   function gatewayResult(v){
     put('ubGateway',v.complete?display(v.total)+' USDC':'Incomplete')
     put('ubCount',v.complete?v.funded.length+' / '+v.rows.length+' funded':'Partial data')
     put('ubPending',v.pending===null?'Unavailable':display(v.pending)+' USDC')
     state('gateway',v.complete?'Gateway · USDC':'Missing domains · total withheld',v.complete?'ok':'warn')
     $('ubPlaceholder').hidden=true
     $('ubEmpty').hidden=!!v.funded.length||!v.complete
     const shown=v.funded.slice(0,3)
     if(v.complete&&v.funded.length>3){
       const rest=v.funded.slice(3)
       shown.push({name:'Other',tenths:rest.reduce((a,r)=>a+r.tenths,0n),amount:rest.reduce((a,r)=>a+r.amount,0n)})
     }
     if(v.complete)shown.forEach((r,i)=>{
       const pct=(r.tenths/10n)+'.'+(r.tenths%10n)+'%'
       const bar=item('span',r.tenths>=105n?pct:'')
       bar.style.width=pct;bar.style.backgroundColor=colors[i];bar.title=r.name+' · '+pct
       const entry=item('span',r.name+' · '+display(r.amount))
       entry.style.setProperty('--dot',colors[i])
       entry.title=r.name+' · '+pct+' · '+display(r.amount)+' USDC'
       $('ubSegments').append(bar);$('ubLegend').append(entry)
     })
     if(!v.complete)put('ubDistribution','Distribution unavailable · incomplete response')
     const rows=[...v.funded,...v.rows.filter(r=>r.amount===null),...v.rows.filter(r=>r.amount===0n)]
     for(const r of rows){
       const row=$('ubDomains').insertRow()
       const label=row.insertCell()
       const mark=item('span',r.name==='HyperEVM'?'H':r.name.slice(0,1),'ubCoin')
       mark.style.backgroundColor=colors[rows.indexOf(r)]
       label.append(mark,r.name)
       label.title='Circle domain '+r.id
       const amount=row.insertCell()
       amount.textContent=r.amount===null?'—':display(r.amount)
       if(r.tenths!==undefined)amount.title=(r.tenths/10n)+'.'+(r.tenths%10n)+'% of confirmed Gateway balance'
       row.insertCell().append(item('span',r.amount===null?'Missing':r.amount===0n?'Zero':'Confirmed',r.amount>0n?'ubConfirmed':'dim'))
       if(r.pending>0n)label.append(item('small','Batch pending '+display(r.pending)+' USDC'))
     }
     const count=Math.max(3,rows.findLastIndex(r=>r.amount>0n||r.amount===null||r.pending>0n)+1)
     const expand=open=>{
       Array.from($('ubDomains').rows).forEach((row,i)=>row.hidden=!open&&i>=count)
       $('ubExpand').hidden=count>=rows.length
       $('ubExpand').setAttribute('aria-expanded',String(open))
       put('ubExpand',open?'Show less':'Show all '+rows.length+' networks')
     }
     $('ubExpand').onclick=()=>expand($('ubExpand').getAttribute('aria-expanded')!=='true')
     expand(false)
   }
   function render(e){
     const {type,session:s,key,value}=e
     if(type==='result'){
       if(key==='gateway')gatewayResult(value)
       else if(key==='core')coreResult(value)
       else walletResult(key,value)
       return
     }
     if(type==='error'){
       state(key,'Unavailable · '+e.message,'warn')
       if(key==='gateway')put('ubPlaceholder','Gateway unavailable')
       return
     }
     const loading=type==='loading'
     if(type!=='done')clear(loading)
     $('ubRefresh').disabled=loading||!s?.address
     $('unifiedBalance').setAttribute?.('aria-busy',String(loading))
     put('ubEnv',s?.env==='mainnet'?'Mainnet · Real balances':'Testnet · Test tokens')
     const status={
       clear:s?.address?'Ready to read · '+s.address:'Connect a wallet on the selected Elysium network.',
       loading:'Reading independent sources…',
       expired:'Snapshot expired · Refresh balances to update.',
       identity:'Wallet or network changed. Check your connection.',
       done:type==='done'?e.ok+' of 4 sources read'+(e.partial?' · Partial data':'')+' · '+new Date(e.at).toLocaleTimeString('en-US'):''
     }
     put('ubStatus',status[type])
   }
   routes.routes.forEach((r,i)=>put('ubRoute'+i,r.status))
   const controller=engine.create(render,options)
   $('ubRefresh').onclick=controller.refresh
   return controller
 }
 return {...base,...engine,mount,
   gatewayRows:(node?require('./balances/reconciliation.js'):BalanceReconciliation).gatewayRows,
   readWallet:(node?require('./balances/evm.js'):BalanceEVM).readWallet,
   coreSummary:(node?require('./balances/hypercore.js'):HyperCoreBalances).coreSummary}
})()
if(typeof module!=='undefined')module.exports=UnifiedBalance
