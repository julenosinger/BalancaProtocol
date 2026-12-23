'use strict'
// Provider names are labels, never proof of identity. The same network wallet
// adapter used by Overview owns account validation and network selection.
const networks=require('../networks.js')
const {formatUnits}=require('../automation/readonly-ethers.mjs')
const $=id=>document.getElementById(id)
const same=(a,b)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase()
function attach(plan,invalidate,notify){
 const network=networks[plan.network],label=plan.network==='mainnet'?'Mainnet':'Testnet'
 if(network.chain!==plan.chain)throw Error('WRONG_CHAIN')
 const providers=new Map(),select=$('provider')
 const checked=new Set()
 let active,version=0,connected=false,engine,detach=()=>{},prompt=false,chosen=false
 const report=(label,ok=false)=>{
  connected=ok
  $('connection').textContent=(ok?'● ':'○ ')+label
  $('connection').style.color=ok?'var(--green)':''
  $('connect').textContent=ok?'Reconnect Treasury':'Connect Treasury'
 }
 const clear=()=>{
  version++;invalidate();connected=false
  $('gasBalance').textContent='Gas balance · —'
  $('connectedAccount').textContent='No account selected'
 }
 const switchWallet=(entry,ask)=>{
  detach();clear();active=entry;prompt=false
  if(!entry){report('No provider detected');notify('Unlock an EVM extension and reconnect.');return}
  const provider=entry.provider,id=version
  let address,reason
  select.value=entry.id;checked.add(provider)
  prompt=ask
  const sync=()=>{if(version===id)switchWallet(entry,false)}
  const offline=()=>{if(version===id){detach();clear();report('Disconnected');notify('Reconnect your wallet.')}}
  const listeners={accountsChanged:sync,chainChanged:sync,disconnect:offline}
  for(const [event,fn] of Object.entries(listeners))provider.on?.(event,fn)
  detach=()=>{for(const [event,fn] of Object.entries(listeners))provider.removeListener?.(event,fn)}
  // Disconnects in the shared engine normally detach. Keep the selection here
  // so a locked extension can report a subsequent accountsChanged.
  const adapter={on(){},removeListener(){},async request({method}){
   try{
    if(method==='eth_requestAccounts'){
     await provider.request({method})
     method='eth_accounts'
    }
    const answer=await provider.request({method})
    if(method==='eth_accounts'){
     address=answer?.[0]
     if(id===version&&/^0x[0-9a-f]{40}$/i.test(address))$('connectedAccount').textContent=address
     if(address&&!same(address,plan.roles.treasury)){reason='Select the '+label.toUpperCase()+' TREASURY shown in the plan.';throw Error('ROLE')}
    }
    return answer
   }catch(e){
    reason=reason||(e.code===4001?'Connection declined. Reconnect when ready.':e.code===-32002?'Request pending. Open the extension.':'Wallet unavailable. Unlock it and reconnect.')
    throw e
   }
  }}
  engine=network.wallet(state=>{
   if(id!==version)return
   if(state.status==='Checking wallet…'){report(state.status);return}
   if(!same(state.address,plan.roles.treasury)){
    report(reason||state.status)
    notify(reason||state.status)
    if(!chosen&&!ask){
     const other=[...providers.values()].find(v=>!checked.has(v.provider))
     if(other)switchWallet(other,false)
    }
    return
   }
   report('Treasury connected · Elysium '+label+' '+plan.chain,true)
   if(ask)notify('Treasury connected · '+plan.chain)
   else notify('Treasury connected · '+plan.chain+'. Check the plan before starting a review.')
   try{localStorage.setItem('balanca.v5.provider.'+plan.chain,entry.label)}catch{}
   balance()
  })
  engine.connect(adapter,ask).finally(()=>{if(version===id)prompt=false})
 }
 async function balance(){
  const id=version
  if(!connected)return
  try{
   const n=await active.provider.request({method:'eth_getBalance',params:[plan.roles.treasury,'latest']})
   if(id===version&&/^0x[0-9a-f]+$/i.test(n))$('gasBalance').textContent='Gas balance · '+formatUnits(BigInt(n),18)+' HYPE'
  }catch{if(id===version)$('gasBalance').textContent='Gas balance unavailable · retry at review'}
 }
 function discover(provider,label,announced=false){
  if(!provider?.request||providers.has(provider)||providers.size>=20)return
  const entry={id:String(providers.size),provider,announced,label:String(label||'Browser wallet').slice(0,50)}
  providers.set(provider,entry)
  select.add(new Option(entry.label,entry.id))
  let preferred
  try{preferred=localStorage.getItem('balanca.v5.provider.'+plan.chain)}catch{}
  if(!chosen&&!prompt&&(!active||!connected&&(preferred===entry.label||checked.has(active.provider)&&!$('connection').textContent.includes('Checking')))){
   active=entry
   if(provider.on||provider.selectedAddress||preferred===entry.label)switchWallet(entry,false)
   else report('Wallet detected · connect to continue')
  }
 }
 function scan(){
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  const injected=window.ethereum
  for(const provider of Array.isArray(injected?.providers)&&injected.providers.length?injected.providers:[injected])
   discover(provider,provider?.isRabby?'Rabby':provider?.isMetaMask?'MetaMask':'Browser wallet')
 }
 window.addEventListener('eip6963:announceProvider',e=>discover(e.detail?.provider,e.detail?.info?.name,true))
 window.addEventListener('ethereum#initialized',scan)
 select.onchange=()=>{chosen=true;switchWallet([...providers.values()].find(v=>v.id===select.value),false)}
 // Directly inside the click, with no async lock, timer or RPC before the prompt.
 $('connect').onclick=()=>{if(prompt)return;chosen=true;if(!active){chosen=false;scan();chosen=true}switchWallet(active,true)}
 scan()
 if(!active)report('No provider detected')
 // Modern announced wallets can accept typed transactions. Keep a manual
 // choice for extensions exposing only the legacy injected interface.
 return {balance,prefer1559:()=>!!(active?.announced||active?.provider.isRabby||active?.provider.isMetaMask),version:()=>version,ready:()=>connected,request:(method,params)=>active.provider.request({method,params})}
}
module.exports={attach}
