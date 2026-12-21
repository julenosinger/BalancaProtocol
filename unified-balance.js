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
   const fields={elysium:['ubElysium','ubGateGas','ubWrap'],hyper:['ubHyper','ubHyperGas'],
     core:['ubCoreEquity','ubCoreMargin','ubCoreWithdrawable','ubExposure'],gateway:['ubGateway','ubPending','ubCount']}
   const times={}
   let linked={},watch=null
   function state(key,value,level=''){
     const time=times[key]?new Date(times[key]).toLocaleTimeString('en-GB'):''
     put(states[key],value+(time?' · '+(value.startsWith('Unavailable')||value==='Stale data'||value==='Reading…'?'Last ':'')+time:''))
     $(states[key]).className='ubState '+level
   }
   function clear(key,loading){
     fields[key].forEach(id=>put(id,'—'))
     state(key,loading?'Reading…':'Not read')
     if(key==='core'){
       $('ubPositions').replaceChildren()
       $('ubPositionDetails').hidden=true
       $('ubPositionDetails').open=false
       put('ubPositionCount','')
     }
     if(key!=='gateway')return
     for(const id of ['ubDomains','ubSegments','ubLegend'])$(id).replaceChildren()
     $('ubEmpty').hidden=true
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
     put('ubCoreEquity',display(v.equity,v.places)+' USD')
     put('ubCoreMargin',display(v.margin,v.places)+' USD')
     put('ubCoreWithdrawable',display(v.withdrawable,v.places)+' USD')
     state('core',v.positions===null?'Positions unavailable':'Default perp account',v.positions===null?'warn':'ok')
     if(v.positions===null)return
     put('ubExposure',display(v.notional,v.places)+' USD')
     put('ubPositionCount',v.positions.length+(v.positions.length===1?' open position':' open positions'))
     $('ubPositionDetails').hidden=false
     for(const p of v.positions){
       const row=$('ubPositions').insertRow()
       for(const value of [p.coin,p.size<0n?'Short':'Long',display(p.size<0n?-p.size:p.size,v.places),display(p.notional,v.places)])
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
     if(type==='clear'||type==='identity')options.onScope?.(type==='clear'?s:null,options.identity)
     if(type==='clear'||type==='identity'||type==='loading'){
       for(const k of key?[key]:Object.keys(states)){
         if(type!=='loading')delete times[k]
         clear(k,type==='loading')
       }
     }
     if(type==='result'){
       times[key]=e.at
       if(key==='gateway')gatewayResult(value)
       else if(key==='core')coreResult(value)
       else walletResult(key,value)
     }
     if(type==='expired'||type==='error'){
       clear(key,false)
       const stale=type==='expired'
       state(key,stale?'Stale data':'Unavailable · '+e.message,'warn')
       if(key==='gateway')put('ubPlaceholder',stale?'Snapshot expired':'Gateway unavailable')
     }
     $('ubRefresh').disabled=e.busy||!s?.address
     $('unifiedBalance').setAttribute?.('aria-busy',String(e.busy))
     for(const [k,id] of Object.entries(states)){
       const el=$(id),enabled=s?.address&&!e.loading.includes(k)
       el.tabIndex=enabled?0:-1
       if(enabled)el.setAttribute?.('role','button')
       else el.removeAttribute?.('role')
       el.title=enabled?'Refresh '+({core:'HyperCore',gateway:'Circle Gateway',elysium:'Elysium',hyper:'HyperEVM'})[k]:''
     }
     put('ubEnv',s?.env==='mainnet'?'Mainnet · Real balances':'Testnet · Test tokens')
     const publicMode=s?.mode==='public'
     put('ubWatch',publicMode?'Back to wallet':'Public address')
     const scope=publicMode?'Public address · '+s.address:'Wallet · '+s?.address
     const status=type==='identity'?'Wallet or network changed. Check your connection.':
       !s?.address?'Disconnected · Connect a wallet or view a public address.':
       scope+' · '+e.status+(type==='clear'?'':' · '+e.ok+' of 4 sources read · Arc tracked separately')
     put('ubStatus',status)
   }
   routes.routes.forEach((r,i)=>put('ubRoute'+i,r.status))
   const controller=engine.create(render,options)
   $('ubRefresh').onclick=()=>{options.onScope?.refresh?.();return controller.refresh()}
   for(const [key,id] of Object.entries(states)){
     const el=$(id)
     el.onclick=()=>controller.refresh(key)
     el.onkeydown=e=>{
       if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click()}
     }
   }
   let sessionKey='',autoTimer
   function select(){
     controller.context(linked.env,watch||linked.address,linked.visible,watch?'public':'wallet')
     const owner=watch||linked.address
     const key=linked.visible&&owner?[linked.env,owner,!!watch].join('/'):''
     if(key===sessionKey)return
     sessionKey=key
     clearTimeout(autoTimer)
     if(!key||typeof location==='undefined'||!/^https?:$/.test(location.protocol))return
     async function update(){
       if(key!==sessionKey)return
       const start=Date.now()
       if(!document.hidden){
        options.onScope?.refresh?.()
        await controller.refresh()
       }
       if(key===sessionKey)autoTimer=setTimeout(update,Math.max(3500,21000-(Date.now()-start)))
     }
     autoTimer=setTimeout(update,0)
   }
   const dialog=$('ubDialog'),input=$('ubAddress')
   $('ubWatch').onclick=()=>{
     if(watch){watch=null;select();return}
     input.value=''
     input.setCustomValidity('')
     dialog.showModal()
   }
   $('ubCancel').onclick=()=>dialog.close()
   input.oninput=()=>input.setCustomValidity('')
   $('ubLookup').onsubmit=e=>{
     e.preventDefault()
     if(!base.validAddress(input.value)){
       input.setCustomValidity('Enter a non-zero EVM address.')
       input.reportValidity()
       return
     }
     watch=input.value.toLowerCase()
     dialog.close()
     select()
   }
   dialog.onclose=()=>{input.value=''}
   return {...controller,context(env,address,visible){
     if(!visible||linked.env!==env||linked.address!==address){
       if(dialog.open)dialog.close()
       watch=null
     }
     linked={env,address,visible}
     select()
   }}
 }
 return {...base,...engine,mount,
   gatewayRows:(node?require('./balances/reconciliation.js'):BalanceReconciliation).gatewayRows,
   readWallet:(node?require('./balances/evm.js'):BalanceEVM).readWallet,
   coreSummary:(node?require('./balances/hypercore.js'):HyperCoreBalances).coreSummary}
})()
if(typeof module!=='undefined')module.exports=UnifiedBalance
