;(()=>{
 const $=id=>document.getElementById(id)
 const put=(id,value)=>$(id).textContent=value
 let address=null,net=null,depth=null,active=false,epoch=0,busy=false,due=0
 const trading=Trading.mount(Networks.testnet)
 const unified=UnifiedBalance.mount({onScope:MultiView.account,identity:async session=>{
   if(session.mode==='public')return active&&onBalance&&document.body.dataset.env===session.env
   const source=window.ethereum
   if(!source||!onBalance||!active)return false
   const [accounts,chain]=await Promise.all(['eth_accounts','eth_chainId'].map(method=>source.request({method})))
   return source===window.ethereum&&onBalance&&active&&document.body.dataset.env===session.env&&
     accounts?.[0]?.toLowerCase()===session.address&&BigInt(chain)===BigInt(adapter.chain)
 }})
 let onBalance=false
 const walletHint=$('walletHint').textContent
 let onTrade=false
 const nav=[...document.querySelectorAll('#deskNav button')]
 function menu(open){
   $('browserWallet').hidden=!open
   $('accountMenu').setAttribute('aria-expanded',String(open))
 }
 $('accountMenu').onclick=()=>menu($('browserWallet').hidden)
 document.addEventListener('click',e=>{if(!e.target.closest('#globalWallet'))menu(false)})
 document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)})
 function view(key,scroll=true){
   MultiView.tab(key)
   const wasTrade=onTrade,wasBalance=onBalance
   onTrade=key==='tradeTab'&&adapter===Networks.testnet
   onBalance=key==='balanceTab'
   nav.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.id===key)))
   $('gasHint').hidden=!onTrade
   $('deskStrategy').hidden=key!=='homeTab'
   $('riskBoard').hidden=key!=='riskTab'
   $('chartArea').hidden=key==='riskTab'
   $('liveMonitor').hidden=key!=='homeTab'&&key!=='readTab'
   if(key==='readTab')$('liquidityDock').append($('liveMonitor'))
   else $('monitor').append($('liveMonitor'))
   window.dispatchEvent(new CustomEvent('balanca-tab',{detail:key}))
   $('unifiedBalance').hidden=!onBalance
   unified.context(adapter?.name.toLowerCase(),address,onBalance)
   $('trading').hidden=!onTrade

   put('walletTag',onTrade?'Test tokens':'Balance reads')
   put('walletHint',onTrade?'Connect on chain 99801. Review each approval and trade separately in your wallet.':walletHint)
   if(onBalance){
     $('autoRead').checked=false;invalidate()
     put('balance','—')
   }
   if(adapter)put('networkId','Chain ID '+adapter.chain+' · '+adapter.symbol+' · '+(onTrade?'Trading':key==='readTab'&&adapter.family==='Elysium'?'Manual operations':'Read only'))
   if(onTrade!==wasTrade){
     if(onTrade){
       $('autoRead').checked=false
       invalidate()
     }else if(active&&!onBalance){paint();refresh()}
     trading.session(onTrade,address)
   }
   if(wasBalance&&!onBalance&&!onTrade&&active){paint();refresh()}
   if(scheduled())$('autoRead').checked=true
   if(scroll){
     const target={balanceTab:'unifiedBalance',readTab:$('liquidityManager').hidden?'liveMonitor':'liquidityManager',riskTab:'riskBoard',
       eventsTab:'activityFeed',tradeTab:onTrade?'trading':'swapPreview'}[key]
     const block='start'
     if(target)$(target).scrollIntoView({block,behavior:'instant'})
     else window.scrollTo({top:0,behavior:'instant'})
   }
 }
 nav.forEach(btn=>btn.onclick=()=>{view(btn.id);remember(btn.id)})
 let spec=Pricing.asset('ETH')
 let adapter=null,wallet=null,controller=null
 function invalidate(){
   epoch++
   controller?.abort()
   controller=null
   busy=false
   ready()
 }
 function walletChanged(info){
   if(address&&address!==info.address)window.dispatchEvent(new Event("balanca-wallet-change"))
   put('walletState',info.status)
   put('address',info.address||'')
   $('unlink').hidden=['Disconnected','Request declined','Wallet unavailable'].includes(info.status)||info.status.startsWith('No injected')
   $('connect').hidden=!$('unlink').hidden
   $('accountMenu').hidden=$('unlink').hidden
   const wrong=info.status.startsWith('Wrong network')
   $('accountMenu').classList.toggle('wrong',wrong)
   put('accountMenu',info.address?info.address.slice(0,6)+'…'+info.address.slice(-4):wrong?'Wrong network':'Checking…')
   menu(!$('accountMenu').hidden?wrong:info.status!=='Disconnected')
   if(active&&info.address){
     try{sessionStorage.setItem('balanca-wallet-'+adapter.chain,'yes')}catch{}
   }
   put('balance','—')
   address=info.address||null
   window.dispatchEvent(new Event('balanca-wallet-session'))
   unified.context(adapter?.name.toLowerCase(),address,onBalance)
   if(onTrade)trading.session(true,address)
   if(net)net.balance=null
   if(active){invalidate();paint();if(!onTrade&&!onBalance&&(address||!net))refresh()}
 }
 $('switchChain').onclick=async()=>{
   const original=adapter
   const c=ChainRegistry.get(original.key),provider=window.ethereum
   const valid=()=>original===adapter&&provider===window.ethereum
   if(!await TxReview.ask({title:'Review network change',rows:{Action:'Switch or add network',Network:c.family+' '+c.name,Chain:c.chain,RPC:c.rpcURL},
    valid,label:'Continue in wallet',notice:'Check the network in your extension. No transaction.'}))return
   try{
    if(!valid())throw Error('Provider changed')
    await ChainRegistry.switchChain(c,provider)
    TxReview.close()
   }
   catch(e){TxReview.failure(e);if(original===adapter)put('walletState',e.message)}
 }
 $('connect').onclick=()=>wallet.connect(window.ethereum)
 $('unlink').onclick=()=>{
   try{sessionStorage.removeItem('balanca-wallet-'+adapter.chain)}catch{}
   wallet.disconnect()
 }
 function message(e){
   if(e.name==='AbortError')return 'Request timed out'
   if(e instanceof TypeError)return 'Network unavailable · retry'
   return e.message
 }
 async function refresh(){
   if(!active||busy||onBalance)return
   const run=++epoch, source=adapter
   controller=new AbortController()
   const signal=controller.signal
   busy=true
   $('refresh').disabled=true
   put('refresh','Reading…')
   async function update(id,read,save){
     try{
       const value=await read()
       if(epoch!==run)return
       if(value.chain!==source.chain)throw Error('Unexpected environment')
       save(value);put(id,'')
     }catch(e){
       if(epoch!==run)return
       if(!/^https?:$/.test(location.protocol))save(null)
       put(id,message(e))
     }
     paint()
   }
   await Promise.all([update('netError',()=>source.network(undefined,address,signal),v=>{
     if(v&&net&&v.height<net.height)throw Error('Block height moved backwards')
     net=v
   }),update('bookError',()=>source.book(spec.base,signal),v=>{
     if(v&&depth&&v.time<depth.time)throw Error('Older snapshot rejected')
     depth=v
   })])
   if(epoch===run){busy=false;due=Date.now()+($('netError').textContent||$('bookError').textContent?15000:5000);ready()}
 }
 function ready(){$('refresh').disabled=false;put('refresh','Refresh')}
 const age=time=>Math.max(0,Math.floor((Date.now()-time)/1000))+'s ago'
 const dollars=v=>v==null?'—':usd(v)
 const scheduled=()=>/^https?:$/.test(location.protocol)&&!onTrade&&!onBalance&&
   ($('readTab').getAttribute('aria-pressed')==='true'||$('homeTab').getAttribute('aria-pressed')==='true')&&
   adapter?.family==='Elysium'&&!manualRefresh
 let manualRefresh=false
 $('autoRead').onchange=()=>{manualRefresh=!$('autoRead').checked}
 function paint(){
   if(!active)return
   const keep=scheduled()||$('autoRead').checked
   const ok=net?.chain===adapter.chain&&adapter.fresh(net.time)
   const valid=depth?.chain===adapter.chain&&depth.coin===spec.base&&adapter.fresh(depth.time)
   put('block',ok||keep&&net?net.height.toLocaleString('en-US'):'—')
   put('arb',ok?'Chain '+adapter.chain+(net.version?' · ArbOS '+net.version:' · RPC')+' · '+age(net.time):net?keep?'Last block · '+age(net.time):'Block expired':'Awaiting verified block')
   put('badge',ok?(net.version?'ArbSys verified':'RPC verified'):keep&&net?'Stale':'Unverified')
   $('badge').classList.toggle('down',!ok)
   if(!onTrade&&!onBalance)put('balance',ok&&address&&net.balance!==null?net.balance+ ' '+adapter.symbol:'—')
   put('feed',valid?'Snapshot · '+age(depth.time):depth?keep?'Last snapshot · '+age(depth.time):'Expired · refresh required':'No snapshot')
   put('midpoint',valid||keep&&depth?dollars(depth.mid):'—')
   put('top',valid||keep&&depth?'Bid '+usd(depth.bids[0].price)+' · Ask '+usd(depth.asks[0].price):'Depth unavailable')
   const size=$('liveQty').valueAsNumber
   if(!valid||!(size>=spec.min&&size<=1000*spec.unit)){
     put('liveRows','');put('walkStatus',valid?'Enter '+spec.min+' to '+1000*spec.unit+' '+spec.base+'.':'Estimate suspended.')
     return
   }
   const rows=[1,-1].map(sign=>{
     const fill=Pricing.walk(depth,size*sign,depth.mid)
     const bps=fill.impact/(Math.abs(fill.qty)*depth.mid)*10000
     return '<tr><td>'+(sign===1?'Buy':'Sell')+'</td><td>'+dollars(fill.vwap)+'</td><td>'+Math.abs(fill.qty).toFixed(4)+'</td><td>'+bps.toFixed(2)+'</td><td>'+fill.unfilled.toFixed(4)+'</td></tr>'
   })
   $('liveRows').innerHTML=rows.join('')
   put('walkStatus',depth.bids.length+' bids · '+depth.asks.length+' asks · Impact vs. midpoint, excluding fees. Unfilled size stays open.')
 }
 function selectFeed(base){
   MultiView.resetMarket()
   spec=Pricing.asset(base)
   $('feedPair').value=base
   document.querySelectorAll('#monitor [data-base]').forEach(node=>node.textContent=base)
   $('liveQty').min=$('liveQty').step=spec.min
   $('liveQty').max=1000*spec.unit
   $('liveQty').value=2*spec.unit
   invalidate();depth=null
   put('bookError','')
   paint()
 }
 $('feedPair').onchange=()=>{selectFeed($('feedPair').value);refresh()}
 $('liveQty').oninput=paint
 $('refresh').onclick=refresh
 const controls=document.querySelectorAll('#environments button')
 function enter(key){
   const selected=key
   const next=selected==='simulation'?null:Networks[selected]
   if(next)key=ChainRegistry.get(selected).env
   if(next===adapter||!['simulation','testnet','mainnet'].includes(key))return
   manualRefresh=false
   pause()
   active=false
   invalidate()
   if(onTrade)trading.session(false,null)
   onTrade=false
   onBalance=false
   unified.context(null,null,false)
   menu(false)
   wallet?.disconnect()
   wallet=null
   address=net=depth=null
   $('autoRead').checked=false
   for(const id of ['block','balance','midpoint','top','arb','feed','badge','walkStatus','liveRows','netError','bookError','address'])put(id,'')
   adapter=next
   MultiView.select(selected)
   view('homeTab',false)
   active=!!adapter
   document.body.dataset.env=key
   controls.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.env===key)))
   $('protocolSettings').hidden=$('globalWallet').hidden=$('deskNav').hidden=$('netSelect').hidden=!active
   $('environments').hidden=active
   $('netSelect').value=selected
   window.dispatchEvent(new Event('balanca-network'))
   $('overview').hidden=active
   $('monitor').hidden=!active
   document.querySelector('.links').hidden=active
   put('mode',key.toUpperCase())
   window.scrollTo(0,0)
   if(!active){document.title='PROMMX Protocol · Market simulator';plot();return}

   $('paperMode').open=false
   put('tradeTab','Trading')
   const {name,chain,rpcURL,infoURL,explorer}=adapter
   const title=adapter.family+' '+name
   const el=adapter.family==='Elysium'
   put('blockTitle',adapter.family+' block')
   put('arbTitle',el?'ArbSys':'RPC verification')
   put('rpcHint',el?'Three calls at 0x64 check the block height, chain ID and ArbOS version against the same RPC block.':'Chain ID, block height, hash and timestamp checked on the selected RPC.')
   put('readHint',el?'EL1Read · Pending verified network address and ABI.':adapter.family==='Arc'?'Arc uses external Hyperliquid data only.':'HyperEVM L1Read · Use Read market for a separate price check.')
   document.title='PROMMX Protocol · '+title
   put('networkTitle',title)
   put('networkId','Chain ID '+chain+' · '+adapter.symbol+' · Read only')
   put('networkType',key==='mainnet'?'Mainnet · Real balances':'Testnet · Test balances')
   put('networkNote',key==='mainnet'?'Real balances · Wallet actions require separate confirmation.':'Test tokens only. This environment does not access mainnet balances.')
   put('walletChain',title+' · '+chain+' (0x'+chain.toString(16)+') · '+adapter.symbol)
   put('rpc',rpcURL)
   put('feedTitle','Hyperliquid '+name+' API')
   put('apiHost',new URL(infoURL).hostname)
   $('explorer').href=explorer
   $('explorer').textContent=name+' explorer ↗'
   $('connect').textContent='Connect wallet'
   wallet=adapter.wallet(walletChanged)
   selectFeed(/^https?:$/.test(location.protocol)&&el?'HYPE':m.spec.base)
   let restore=false
   try{restore=sessionStorage.getItem('balanca-wallet-'+chain)==='yes'}catch{}
   if(restore&&window.ethereum)wallet.connect(window.ethereum,false)
   else refresh()
 }
 // Optional direct links use the same environment and tab handlers as navigation.
 const pages={overview:'homeTab',balance:'balanceTab',liquidity:'readTab',trading:'tradeTab',risk:'riskTab',activity:'eventsTab'}
 // The isolated 2311B app starts on the live V5 network, with no manual query.
 // Preserve explicit network destinations, including the validation network.
 const fallback=location.origin==='https://prommx-2311b-preview.julenosinger.workers.dev'?
   (new URLSearchParams(location.search).get('v5')==='99801'?'#testnet/overview':'#mainnet/overview'):
   location.hostname==='prommx-237-preview.julenosinger.workers.dev'?'#mainnet/overview':
   location.hostname==='balanca-automation-preview.julenosinger.workers.dev'?'#testnet/overview':''
 function remember(key,replace=false){
   const network=$('netSelect').value,page=Object.keys(pages).find(p=>pages[p]===key)
   if(!page||!['mainnet','testnet'].includes(network)||!/^https?:$/.test(location.protocol))return
   const url=new URL(location.href)
   url.hash=network+'/'+page
   if(['99801','99901'].includes(url.searchParams.get('v5')))url.searchParams.set('v5',String(adapter.chain))
   if(url.href!==location.href)history[replace?'replaceState':'pushState'](null,'',url)
 }
 function restorePage(){
   const route=/^#(testnet|mainnet)\/(overview|balance|liquidity|trading|risk|activity)$/.exec(location.hash||fallback)
   if(!route)return
   const key=pages[route[2]]
   if(active&&$('netSelect').value===route[1]&&$(key).getAttribute('aria-pressed')==='true')return
   enter(route[1])
   view(key)
   remember(key,true)
 }
 window.addEventListener('DOMContentLoaded',restorePage,{once:true})
 window.addEventListener('popstate',restorePage)
 window.addEventListener('hashchange',restorePage)
 function selectNetwork(next){
   const activity=active&&$('eventsTab').getAttribute('aria-pressed')==='true'
   enter(next)
   if(activity&&active)view('eventsTab')
   if(active)remember(activity?'eventsTab':'homeTab')
 }
 $('netSelect').onchange=()=>selectNetwork($('netSelect').value)
 controls.forEach(btn=>btn.onclick=()=>selectNetwork(btn.dataset.env))
 $('autoRead').checked=false
 setInterval(()=>{
   unified.tick()
   if(!active||document.hidden||onBalance)return
   paint()
   if(scheduled()&&!$('autoRead').checked)$('autoRead').checked=true
   if($('autoRead').checked&&!$('txReview').open&&Date.now()>=due)refresh()
 },500)
 document.addEventListener('visibilitychange',()=>{unified.tick();if(active&&!document.hidden&&!onBalance)paint()})
})()

