'use strict'
const {failure}=require('./recover.cjs')
// This module is mounted only with an explicitly pinned adapter, outside the legacy route.
function mount(adapter){
 if(!adapter||![99801,99901].includes(adapter.chain))throw Error('Market unavailable')
 const $=s=>document.querySelector(s)
 const network=adapter.chain===99801?'testnet':'mainnet'
 const status=document.createElement('section')
 status.className='lp-assets'
 status.id='dynamic2312a'
 status.style.cssText='display:block;max-width:100%;min-width:0;overflow-wrap:anywhere;padding:16px'
 status.innerHTML='<div class="lp-head"><strong>WHYPE / USDC · PMX-LP</strong></div>'+
 '<small data-meta></small><p data-position></p><p data-hedge></p>'+
 '<button type="button" data-refresh hidden>Refresh position</button> '+
 '<button type="button" data-statement hidden>Fee history</button>'+
 '<div data-actions class="lp-buttons" style="flex-wrap:wrap">'+
 '<button data-kind="buy">Buy WHYPE</button><button data-kind="sell">Sell WHYPE</button>'+
 '<button data-kind="join">Add Liquidity</button><button data-kind="exit">Remove Liquidity</button></div>'+
 '<div data-form hidden><label><span data-unit></span> <input data-amount inputmode="decimal" style="max-width:100%"></label>'+
 '<label data-usd hidden> USDC <input data-cash inputmode="decimal" style="max-width:100%"></label>'+
 '<button type="button" data-max hidden>MAX</button> <button data-full hidden>Max LP</button> <button data-review>Review</button></div>'+
 '<div aria-live="polite" style="min-height:7rem"><p data-state></p><p data-terms></p></div>'+
 '<button class="primary" data-accept disabled>Confirm</button> <button data-cancel>Cancel</button><p data-history></p>'
 const el=k=>status.querySelector('[data-'+k+']')
 let view=0,riskTimer,checking
 let notBefore=0,started=0,generation=0,timer,kind,offer,busy=false,attempt=0,closed=false
 const buttons=[...status.querySelectorAll('[data-kind]')]
 el('meta').textContent=adapter.label
 const message=t=>{el('state').textContent=t}
 function clear(){
  el('review').disabled=false
  clearTimeout(timer);generation++;offer=null;attempt=0
  el('accept').disabled=true
 }
 function reset(){
  clear();kind='';el('form').hidden=true;el('terms').textContent='';message('')
 }
 const current=()=>!closed&&$('#netSelect')?.value===network
 function refresh(){
  const id=++view
  clearTimeout(riskTimer)
  const live=()=>id===view&&current()&&status.isConnected
  el('refresh').disabled=true
  el('statement').hidden=true
  el('statement').onclick=null
  return adapter.state().then(v=>{
   if(!live())return
   el('position').textContent=v.balances
   el('hedge').textContent=v.hedge
   el('history').textContent=v.activity
   el('full').onclick=()=>{if(live()&&!busy&&kind==='exit'){el('amount').value=v.shares;change()}}
   const lp=$('#readTab')?.getAttribute('aria-pressed')==='true'
   if(lp&&v.block&&adapter.risk){
    void adapter.risk(v.block).then(r=>{
     if(!live()||r.until<=Date.now())return
     el('hedge').textContent=r.text
     riskTimer=setTimeout(()=>{if(live())el('hedge').textContent='Coverage observation expired'},r.until-Date.now())
    }).catch(()=>{if(live())el('hedge').textContent='Coverage and net exposure unverified'})
   }
   if(lp&&v.block&&adapter.activity){
    const button=el('statement')
    button.hidden=false;button.disabled=false
    button.onclick=async()=>{
     if(!live()||button.disabled)return
     button.disabled=true
     el('history').textContent='Checking holder history…'
     try{
      const report=await adapter.activity(v.block)
      if(live())el('history').textContent=report
     }catch{
      if(live())el('history').textContent='Fee attribution unavailable. Reserves are shown separately.'
     }finally{if(live())button.disabled=false}
    }
   }
  }).catch(()=>{
   if(!live())return
   for(const k of ['position','hedge']){
    const v=el(k)
    if(v.textContent&&!v.textContent.startsWith('Reference only. '))v.textContent='Reference only. '+v.textContent
    if(!v.textContent)v.textContent='No verified update for this account.'
   }
   el('full').onclick=null
   el('history').textContent=''
  }).finally(()=>{if(live())el('refresh').disabled=false})
 }
 el('refresh').onclick=()=>{if(!busy&&current())void refresh()}
 function change(){
  clear()
  message(el('terms').textContent?'Reference only. Review the new amount.':'')
 }
 async function review(auto=false,maximum=false){
  if(!current()||!kind||busy||checking===generation)return
  if(Date.now()<notBefore){
   message('Reference only. Please wait for the provider retry interval.')
   return
  }
  if(!auto){clear();started=Date.now()}
  if(auto&&Date.now()-started>=210000){
   clear();message('Reference only. Review closed after 210 seconds. No order was sent.');return
  }
  el('accept').disabled=true;offer=null
  clearTimeout(timer)
  const id=++generation
  const past=el('terms').textContent
  message(past?'Reference only. Checking fresh terms…':'Checking current terms…')
  checking=id
  const amount=el('amount').value,cash=el('cash').value
  let timeout
  try{
   const next=await Promise.race([maximum?adapter.maximum(kind,amount):adapter.review(kind,amount,cash),new Promise((_,reject)=>{
    timeout=setTimeout(()=>reject(Error('QUOTE_TIMEOUT')),10000)
   })])
   if(!current()||generation!==id)return
   if(Date.now()-started>=210000){clear();message('Reference only. Review timed out. No order was sent.');return}
   if(next.until<=Date.now()+500)throw Error('Expired')
   if(maximum)el('amount').value=next.amount
   el('terms').textContent=next.summary;offer=next;attempt=0
   message(past&&past!==next.summary?'Terms changed. Review again before confirming.':'Review current terms.')
   el('accept').textContent=next.action
   el('accept').disabled=adapter.readOnly===true
   timer=setTimeout(()=>review(true),Math.max(1,Math.min(next.until,started+210000)-Date.now()-250))
  }catch(error){
   if(id!==generation||!current())return
   const e=failure(error)
   notBefore=Math.max(notBefore,Date.now()+e.retryAfterMs)
   if(maximum){
    message('Maximum unverified. Amount unchanged. Review the original amount again.')
    return
   }
   if(e.transient&&++attempt<=3&&Date.now()-started<210000){
    const delay=Math.max(Number(e.retryAfterMs||0),500*2**attempt+Math.floor(Math.random()*300))
    if(Number.isFinite(delay)&&Date.now()+delay<started+210000){
     message('Reference only. Waiting for the next permitted read.')
     timer=setTimeout(()=>review(true),delay)
     return
    }
   }
   message((past?'Reference only. ':'')+e.publicReason+
     (e.retryAfterMs>=30000?' Provider retry interval applies.':'')+
     (error?.code==='CAPACITY'&&error?.available?' Current maximum '+error.available+' WHYPE.':''))
   clearTimeout(timer)
  }finally{clearTimeout(timeout);if(checking===id)checking=undefined}
 }
 el('accept').onclick=async()=>{
  if(!offer||busy||!current())return
  if(offer.until<=Date.now())return review(true)
  const ticket=offer
  clear()
  const id=generation
  busy=true;buttons.forEach(b=>b.disabled=true);message('Checking the selected account and transaction…')
  try{
   const result=await adapter.confirm(ticket.id,()=>id===generation&&current())
   if(id===generation&&current()){
    message(result+' Previous terms shown for reference.')
    void refresh()
   }
  }catch(error){
   if(id!==generation||!current())return
   if(['Expired review','Expired evidence','Review changed','Review again'].includes(error?.message)){
    message('Reference only. The review expired. Updating terms without signing.')
    timer=setTimeout(()=>review(true),1)
   }else if(error?.code===4001||error?.code==='ACTION_REJECTED')message('Wallet declined. No order sent.')
   else if(error?.message==='DELIVERY_UNCERTAIN')message('Delivery uncertain. Verify the original order in Activity. No automatic resend.')
   else message('Reference only. Check the wallet, amount and current terms before reviewing again.')
  }
  finally{busy=false;buttons.forEach(b=>b.disabled=false)}
 }
 el('cancel').onclick=reset
 el('review').onclick=()=>review()
 el('max').onclick=()=>{
  if(adapter.readOnly&&adapter.maximum&&['buy','sell'].includes(kind))void review(false,true)
 }
 el('amount').oninput=el('cash').oninput=change
 buttons.forEach(b=>b.onclick=()=>{
  if(busy||!current())return
  reset();kind=b.dataset.kind
  el('amount').value='';el('cash').value=''
  el('unit').textContent=kind==='exit'?'PMX-LP':'WHYPE'
  el('max').hidden=!(adapter.readOnly&&adapter.maximum&&['buy','sell'].includes(kind))
  el('usd').hidden=kind!=='join';el('full').hidden=kind!=='exit'
  el('form').hidden=false
 })
 // Preload only a paired, metered gas header on visible Mainnet swap tabs.
 // A tab transition cannot deliver an old timer to a new wallet or view.
 let preflight,cycle=0
 function schedule(){
  clearTimeout(preflight)
  const id=++cycle
  const active=()=>id===cycle&&current()&&!document.hidden&&status.isConnected&&
   ['homeTab','tradeTab'].includes($('#deskNav button[aria-pressed="true"]')?.id)
  async function warm(){
   if(!active())return
   try{
    const delay=await adapter.prepareFees()
    if(active()&&Number.isSafeInteger(delay)&&delay>0&&delay<=2147483647)
     preflight=setTimeout(warm,Math.max(500,delay))
   }catch{} // The foreground review still requires a fresh successful read.
  }
  if(adapter.chain===99901&&adapter.readOnly&&adapter.prepareFees)void warm()
 }
 function attach(){
  clearTimeout(preflight);++cycle
  ++view;clearTimeout(riskTimer);reset();status.remove()
  for(const item of ['position','hedge','history','amount','cash']){const node=el(item);if(node.tagName==='INPUT')node.value='';else node.textContent=''}
  el('full').onclick=null
  if(!current())return
  const tab=$('#deskNav button[aria-pressed="true"]')?.id
  const anchor={readTab:'#liquidityManager',homeTab:'#deskSwapPreview',tradeTab:'#swapPreview',eventsTab:'#manualHistory'}[tab]
  if(!anchor||!$(anchor))return
  $(anchor).before(status)
  el('refresh').hidden=tab!=='readTab'
  buttons.forEach(b=>b.hidden=tab==='eventsTab'||(tab==='readTab')!==['join','exit'].includes(b.dataset.kind))
  el('accept').hidden=el('cancel').hidden=tab==='eventsTab'
  schedule()
  refresh()
 }
 document.addEventListener('visibilitychange',schedule)
 const events=['balanca-tab','balanca-network','balanca-wallet-change','balanca-wallet-session']
 events.forEach(ev=>window.addEventListener(ev,attach))
 attach()
 return ()=>{closed=true;++cycle;clearTimeout(preflight);document.removeEventListener('visibilitychange',schedule);++view;clearTimeout(riskTimer);reset();status.remove();events.forEach(ev=>window.removeEventListener(ev,attach))}
}
module.exports={mount}
