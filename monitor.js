;(()=>{
 const $=id=>document.getElementById(id)
 const put=(id,value)=>$(id).textContent=value
 let address=null,net=null,depth=null,active=false,epoch=0,busy=false,due=0
 let spec=Pricing.asset('ETH')
 const wallet=Testnet.wallet(info=>{
   put('walletState',info.status)
   put('address',info.address||'')
   $('unlink').hidden=['Disconnected','Request declined','Wallet unavailable'].includes(info.status)||info.status.startsWith('No injected')
   $('connect').disabled=!$('unlink').hidden
   address=info.address||null
   if(net)net.balance=null
   if(active){epoch++;busy=false;ready();paint();if(address||!net)refresh()}
 })
 $('connect').onclick=()=>wallet.connect(window.ethereum)
 $('unlink').onclick=wallet.disconnect
 function message(e){
   if(e.name==='AbortError')return 'Request timed out'
   if(e instanceof TypeError)return 'Network unavailable · retry'
   return e.message
 }
 async function refresh(){
   if(!active||busy)return
   const run=++epoch
   busy=true
   $('refresh').disabled=true
   put('refresh','Reading…')
   async function update(id,read,save){
     try{
       const value=await read()
       if(epoch!==run)return
       save(value);put(id,'')
     }catch(e){
       if(epoch!==run)return
       save(null);put(id,message(e))
     }
     paint()
   }
   await Promise.all([update('netError',()=>Testnet.network(undefined,address),v=>{
     if(v&&net&&v.height<net.height)throw Error('Block height moved backwards')
     net=v
   }),update('bookError',()=>Testnet.book(spec.base),v=>{
     if(v&&depth&&v.time<depth.time)throw Error('Older snapshot rejected')
     depth=v
   })])
   if(epoch===run){busy=false;due=Date.now()+5000;ready()}
 }
 function ready(){$('refresh').disabled=false;put('refresh','Refresh')}
 const age=time=>Math.max(0,Math.floor((Date.now()-time)/1000))+'s ago'
 const dollars=v=>v==null?'—':usd(v)
 function paint(){
   const ok=Testnet.fresh(net?.time),valid=depth?.coin===spec.base&&Testnet.fresh(depth?.time)
   put('block',ok?net.height.toLocaleString('en-US'):'—')
   put('arb',ok?'Chain 99801 · ArbOS '+net.version+' · '+age(net.time):net?'Block expired':'Awaiting verified block')
   put('badge',ok?'ArbSys verified':'Unverified')
   $('badge').classList.toggle('down',!ok)
   put('balance',ok&&address&&net.balance!==null?net.balance+' HYPE':'—')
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
   document.querySelectorAll('#testnet [data-base]').forEach(node=>node.textContent=base)
   $('liveQty').min=$('liveQty').step=spec.min
   $('liveQty').max=1000*spec.unit
   $('liveQty').value=2*spec.unit
   epoch++;busy=false;depth=null
   put('bookError','')
   paint()
 }
 $('feedPair').onchange=()=>{selectFeed($('feedPair').value);refresh()}
 $('liveQty').oninput=paint
 $('refresh').onclick=refresh
 $('monitorBtn').onclick=()=>{
   active=!active
   $('overview').hidden=active
   $('testnet').hidden=!active
   document.querySelector('.links').hidden=active
   put('mode',active?'TESTNET':'SIMULATION')
   put('monitorBtn',active?'Back to simulator':'Elysium Testnet')
   window.scrollTo(0,0)
   if(active){pause();if(spec.base!==m.spec.base)selectFeed(m.spec.base);paint();refresh()}
   else{epoch++;busy=false;ready();plot()}
 }
 setInterval(()=>{
   if(!active||document.hidden)return
   paint()
   if($('autoRead').checked&&Date.now()>=due)refresh()
 },500)
 document.addEventListener('visibilitychange',()=>{if(active&&!document.hidden)paint()})
})()
