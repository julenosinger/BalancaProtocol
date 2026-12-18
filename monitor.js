;(()=>{
 const $=id=>document.getElementById(id)
 const put=(id,value)=>$(id).textContent=value
 let address=null,net=null,depth=null,active=false,epoch=0,busy=false,due=0
 const trading=Trading.mount(Networks.testnet)
 const walletHint=$('walletHint').textContent
 let onTrade=false
 function view(trade){
   onTrade=trade&&adapter===Networks.testnet
   $('testTabs').hidden=adapter!==Networks.testnet
   $('readTab').setAttribute('aria-pressed',String(!onTrade))
   $('tradeTab').setAttribute('aria-pressed',String(onTrade))
   $('gasHint').hidden=!onTrade
   $('readView').hidden=$('readControls').hidden=onTrade
   $('trading').hidden=!onTrade
   $(onTrade?'tradeWallet':'readGrid').append($('browserWallet'))
   put('walletTag',onTrade?'Test tokens':'Read only')
   put('walletHint',onTrade?'Connect on chain 99801. Review each approval and trade separately in your wallet.':walletHint)
   if(adapter)put('networkId','Chain ID '+adapter.chain+' · HYPE · '+(onTrade?'Trading':'Read only'))
   if(onTrade){
     $('autoRead').checked=false
     invalidate()
   }else if(active&&document.body.dataset.env==='testnet')refresh()
   trading.session(onTrade,address)
 }
 $('tradeTab').onclick=()=>{if(!onTrade)view(true)}
 $('readTab').onclick=()=>{if(onTrade)view(false)}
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
   put('walletState',info.status)
   put('address',info.address||'')
   $('unlink').hidden=['Disconnected','Request declined','Wallet unavailable'].includes(info.status)||info.status.startsWith('No injected')
   $('connect').disabled=!$('unlink').hidden
   address=info.address||null
   if(onTrade)trading.session(true,address)
   if(net)net.balance=null
   if(active){invalidate();paint();if(!onTrade&&(address||!net))refresh()}
 }
 $('connect').onclick=()=>wallet.connect(window.ethereum)
 $('unlink').onclick=()=>wallet.disconnect()
 function message(e){
   if(e.name==='AbortError')return 'Request timed out'
   if(e instanceof TypeError)return 'Network unavailable · retry'
   return e.message
 }
 async function refresh(){
   if(!active||busy)return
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
       save(null);put(id,message(e))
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
   if(epoch===run){busy=false;due=Date.now()+5000;ready()}
 }
 function ready(){$('refresh').disabled=false;put('refresh','Refresh')}
 const age=time=>Math.max(0,Math.floor((Date.now()-time)/1000))+'s ago'
 const dollars=v=>v==null?'—':usd(v)
 function paint(){
   if(!active)return
   const ok=net?.chain===adapter.chain&&adapter.fresh(net.time)
   const valid=depth?.chain===adapter.chain&&depth.coin===spec.base&&adapter.fresh(depth.time)
   put('block',ok?net.height.toLocaleString('en-US'):'—')
   put('arb',ok?'Chain '+adapter.chain+' · ArbOS '+net.version+' · '+age(net.time):net?'Block expired':'Awaiting verified block')
   put('badge',ok?'ArbSys verified':'Unverified')
   $('badge').classList.toggle('down',!ok)
   if(!onTrade)put('balance',ok&&address&&net.balance!==null?net.balance+' HYPE':'—')
   put('feed',valid?'Snapshot · '+age(depth.time):depth?'Expired · refresh required':'No snapshot')
   put('midpoint',valid?dollars(depth.mid):'—')
   put('top',valid?'Bid '+usd(depth.bids[0].price)+' · Ask '+usd(depth.asks[0].price):'Depth unavailable')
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
   const next=key==='simulation'?null:Networks[key]
   if(next===adapter||!['simulation','testnet','mainnet'].includes(key))return
   pause()
   active=false
   invalidate()
   onTrade=false
   wallet?.disconnect()
   wallet=null
   address=net=depth=null
   $('autoRead').checked=false
   for(const id of ['block','balance','midpoint','top','arb','feed','badge','walkStatus','liveRows','netError','bookError','address'])put(id,'')
   adapter=next
   view(false)
   active=!!adapter
   document.body.dataset.env=key
   controls.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.env===key)))
   $('overview').hidden=active
   $('monitor').hidden=!active
   document.querySelector('.links').hidden=active
   put('mode',key.toUpperCase())
   window.scrollTo(0,0)
   if(!active){document.title='Balança · Market simulator';plot();return}

   const {name,chain,rpcURL,infoURL,explorer}=adapter
   const title='Elysium '+name
   document.title='Balança · '+title
   put('networkTitle',title)
   put('networkId','Chain ID '+chain+' · HYPE · Read only')
   put('networkType',key==='mainnet'?'Mainnet · Real balances':'Testnet · Test balances')
   put('networkNote',key==='mainnet'?'View real HYPE balances. No signatures, approvals or trades.':'Test tokens only. This environment does not access mainnet balances.')
   put('walletChain',title+' · '+chain+' (0x'+chain.toString(16)+') · HYPE')
   put('rpc',rpcURL)
   put('feedTitle','Hyperliquid '+name+' API')
   put('apiHost',new URL(infoURL).hostname)
   $('explorer').href=explorer
   $('explorer').textContent=name+' explorer ↗'
   $('connect').textContent='Connect to '+name
   wallet=adapter.wallet(walletChanged)
   selectFeed(m.spec.base)
   refresh()
 }
 controls.forEach(btn=>btn.onclick=()=>enter(btn.dataset.env))
 $('autoRead').checked=false
 setInterval(()=>{
   if(!active||document.hidden)return
   paint()
   if($('autoRead').checked&&Date.now()>=due)refresh()
 },500)
 document.addEventListener('visibilitychange',()=>{if(active&&!document.hidden)paint()})
})()
