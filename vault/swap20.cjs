'use strict'
const {formatUnits,Interface}=require('ethers')
const {explain}=require('../market/revert.cjs')
const {amount,ensure}=require('./operations.cjs')
const abi=new Interface(require('./BalancaAMM.abi.json'))
const $=id=>document.getElementById(id)
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n}
async function remote(c,buy,size,signal){
 const r=await fetch('/api/market?network='+c.key+'&buy='+Number(buy)+'&size='+size,
  {signal:AbortSignal.any([signal,AbortSignal.timeout(14500)]),cache:'no-store',credentials:'omit'})
 ensure(r.ok,'RPC unavailable.')
 const v=await r.json()
 ensure(v.chain===c.chain&&v.key===c.key&&v.size===String(size)&&v.buy===buy&&v.maySign===false&&v.writes===0,'Different market.')
 if(v.state)ensure(v.state.quote.data===abi.encodeFunctionData('quote',[buy,size]),'Different quote.')
 return v
}
function rejection(state,oracle){
 const why=state?.quote?.error
 if(why?.kind!=='REVERT')return
 const notes=['V4 · block '+Number(state.block.number)+' · '+why.message]
 if(why.reason==='stale'){
  if(!Number(state.market.time)||!Number(state.referenceTime))notes.push('No complete price pair on chain.')
  if(oracle?.issues.includes('PRICE_DIVERGENCE'))notes.push('Mark / oracle gap '+formatUnits(oracle.divergenceBps,2)+'% (limit 1%).')
  if(!state.marginFresh||!state.positionFresh)notes.push('Position reconciliation also required.')
 }
 return notes.join(' ')
}
function mount(execute){
 const panel=el('div',''),body=el('dl',''),message=el('p',''),action=el('button','')
 panel.id='v4Result';message.id='v4Message';message.setAttribute('role','status')
 panel.hidden=true;action.type='button';panel.append(message,body,action)
 const link=el('a','Open in explorer ↗')
 link.target='_blank';link.rel='noopener noreferrer';panel.append(link)
 const clock=el('small','')
 clock.id='quoteClock';clock.setAttribute('role','timer')
 body.before(clock)
 let timer,next,stamp=0,request
 const clear=(keep=false)=>{
  stamp++;clearInterval(timer);if(keep!==true)request?.abort();clock.textContent='';panel.hidden=true;link.hidden=true;action.hidden=true;body.replaceChildren();message.textContent=''
 }
 for(const id of ['deskAmount','forgeSize','forgeDirection','deskDownArrow']){
  $(id).addEventListener(id==='deskDownArrow'?'click':'input',clear)
 }
 const reveal=(home,reuse=false)=>{
  const keep=reuse&&!request?.signal.aborted
  clear(keep)
  if(!keep||!request)request=new AbortController()
  if(home)$('liveQuoteStatus').after(panel)
  else $('swapPreview').append(panel)
  panel.hidden=false
  message.textContent='Checking contract quote…'
  return stamp
 }
 function countdown(expires,renew,atomic=false){
  const tick=()=>{
   const seconds=Math.ceil((expires-Date.now())/1000)
   if(seconds>0){clock.textContent=atomic?'V5 · '+seconds+'s · fresh proof window':'Contract quote · '+seconds+'s left for inclusion';return}
   clearInterval(timer)
   if(atomic){
    clock.textContent='Proof expired · review to obtain fresh evidence'
    body.replaceChildren()
    if(next)message.textContent='No transaction sent. Live estimates are indicative.'
    action.textContent='Review with fresh proofs'
    return
   }
   action.hidden=true;clock.textContent='Expired · refreshing contract quote…'
   body.replaceChildren();message.textContent='Quote expired.'
   renew()
  }
  timer=setInterval(tick,250);tick()
 }
 function present(q,home,renew){
  message.textContent=q.status+' · block '+q.block
  for(const [title,value] of Object.entries({...q.detail,'Gas estimate':q.gas||'After approval'})){
   body.append(el('dt',title),el('dd',value))
  }
  next=q.next
  action.hidden=!home||!next
  action.textContent=next==='approveSwap'?'Review exact approval':'Review swap in wallet'
  countdown(q.expires,renew,q.atomic)
 }
 action.onclick=()=>execute(next)
 const input=()=>({buy:$('forgeDirection').value==='buy',size:amount($('forgeSize').value,18)})
 function receipt(home,c,hash){
  if(!/^0x[0-9a-f]{64}$/i.test(hash))return
  if(home)$('liveQuoteStatus').after(panel)
  else $('swapPreview').append(panel)
  panel.hidden=link.hidden=false
  link.href=(c.key==='testnet'?'https://testnet.elysium.kinetiq.xyz':'https://elysium.kinetiq.xyz')+'/tx/'+hash
 }
 return {present,clear,reveal,input,receipt,countdown,signal:()=>request.signal,current:id=>stamp===id}
}
function readable(e){
 if(e?.revertData||e?.data||e?.rpcCode!=null||e?.status===429)return explain(e).message
 return e.message
}
function quoteError(e,height,v5=false){
 const revert=Number.isSafeInteger(height)&&height>0&&explain(e).kind==='REVERT'
 return (revert?(v5?'V5':'V4')+' · block '+height+' · ':'Quote unavailable · ')+readable(e)
}
function showFeed(v){
 const o=v.oracle,c=v.sources.context
 const fields={Reference:o.reference&&formatUnits(o.reference.price,6),Oracle:c&&formatUnits(c.oracle,18),Mark:c&&formatUnits(c.mark,18),
  Depth:o.market&&formatUnits(o.market.depth,18),Spread:o.market?.spread,Slippage:o.market?.slippage,
  Funding:o.market?.funding,Volatility:o.market?.volatility}
 for(const [k,value] of Object.entries(fields))$('feed'+k).value=value??''
 $('priceStatus').textContent=o.ready?'Fresh sample only · not yet published. Review refreshes all fields.':
  'Observation blocked · '+o.issues.join(' · ')
}
function pricing(s,from,mode,v){
 const o=v.oracle,m=o.market,r=o.reference
 const verifier=mode==='sendReference',role=verifier?'verifier':'reporter',kind=verifier?'attest':'observe'
 const state=v.state
 ensure(o.ready&&v.chain===s.c.chain&&s[role]===from&&s.reporter!==s.verifier,'Switch to the authorized '+role+' wallet.')
 ensure(!state||state.amm===s.a.address&&state.mandate===s.h.address&&state[role]===from&&
  BigInt(state.revision)===s.revision,'Market or revision changed. Refresh prices.')
 const data=abi.encodeFunctionData(kind,verifier?[r.price,r.time]:[m])
 const until=Math.min(m.time,r.time)*1000+15000
 ensure(data===o.calls[role]&&Date.now()<until&&Math.max(m.time,r.time)*1000<=Date.now()+1500,'Refresh the market observation.')
 return {kind,until,tx:{from,to:s.a.address,data,value:'0x0'},detail:{
  'Contract role':role,'Reference · HyperEVM oracle':formatUnits(r.price,6)+' USDC · block '+Number(r.block),
  'Info oracle / mark':formatUnits(m.oracle,6)+' / '+formatUnits(m.mark,6)+' USDC',
  'Spread / volatility / slippage / funding':[m.spread,m.volatility,m.slippage,m.funding].join(' / ')+' bps',
  'Market depth':formatUnits(m.depth,18)+' WHYPE','Source time':new Date((verifier?r.time:m.time)*1000).toISOString(),
  'Revision after inclusion':s.revision+1n,Effect:verifier?'Updates the independent reference only':'Replaces the sample and resets consumed depth'
 }}
}
module.exports={quoteError,showFeed,pricing,readable,mount,rejection,remote}
