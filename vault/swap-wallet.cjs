'use strict'
// Public display only. The execution path re-reads the trader at a verified
// V5 block and independently simulates with the exact sender and calldata.
const {getAddress}=require('ethers')
const {ensure,erc,fmt,amount}=require('./operations.cjs')
const {valid}=require('./live-model.cjs')
const {record}=require('../automation/v5/releases234.cjs')
const {ceilingFor}=require('./payment236.cjs')
const unit=10n**18n
const min=(a,b)=>a<b?a:b
const word=x=>{
 ensure(typeof x==='string'&&/^0x[0-9a-f]{64}$/i.test(x),'Invalid token response.')
 return BigInt(x)
}
async function snapshot(registry,c,owner,signal,clock=Date.now,provider='wallet'){
 ensure(registry.get(c.key)===c&&c.family==='Elysium'&&[99901,99801].includes(c.chain),'Wrong wallet network.')
 const who=getAddress(owner),market=record(c.chain).history[0].to
 const profile=typeof PROMMX_LIVE239!=='undefined'&&PROMMX_LIVE239&&c.chain===99901?require('../automation/live239/release.json'):null
 const spender=profile?require('./intent239.cjs').predict(profile.router,profile.implementation,who):market
 const raw=registry.rpc(c,signal,undefined,provider),b=await registry.block(c,raw)
 const read=(to,data)=>raw('eth_call',[{to,data},b.tag]).then(word)
 const token=async(to,dp)=>{
  const [decimals,balance,allowance]=await Promise.all([read(to,'0x313ce567'),
   read(to,erc.encodeFunctionData('balanceOf',[who])),
   read(to,erc.encodeFunctionData('allowance',[who,spender])).catch(()=>null)])
  ensure(decimals===dp,'Wrong token decimals.')
  return {balance,allowance}
 }
 const both=async()=>{
  if(registry.groupWallet){
   const entries=[c.wrapped,c.usdc].flatMap(to=>[[to,'0x313ce567'],[to,erc.encodeFunctionData('balanceOf',[who])],
    [to,erc.encodeFunctionData('allowance',[who,spender])]])
   const data=await require('../worker/aggregate.mjs').aggregate(raw,b,entries)
   const values=data.map(word)
   ensure(values[0]===18n&&values[3]===6n,'Wrong token decimals.')
   return [{balance:values[1],allowance:values[2]},{balance:values[4],allowance:values[5]}]
  }
  return Promise.all([token(c.wrapped,18n).catch(()=>null),token(c.usdc,6n).catch(()=>null)])
 }
 const [[base,quote],native]=await Promise.all([both(),
  raw('eth_getBalance',[who,b.tag]).then(x=>{
   ensure(typeof x==='string'&&/^0x[0-9a-f]{1,64}$/i.test(x),'Invalid native balance.')
   return BigInt(x)
  }).catch(()=>null)])
 const header=await raw('eth_getBlockByNumber',[b.tag,false])
 ensure(!signal.aborted&&header?.hash===b.hash&&header.number===b.tag&&valid(b.time,clock()),'Wallet checkpoint changed.')
 return {chain:c.chain,owner:who,market,base,quote,native,block:b}
}
// Restart the entire checkpoint on failover. Never mix two blocks or providers.
async function refresh(registry,c,owner,signal,read=snapshot){
 const sources=c.chain===99901?['wallet','wallet-backup']:['wallet']
 for(const source of sources){
  signal.throwIfAborted()
  const scoped=AbortSignal.any([signal,AbortSignal.timeout(3400)])
  try{
   const row=await read(registry,c,owner,scoped,Date.now,source)
   scoped.throwIfAborted()
   ensure(row.base!=null&&row.quote!=null&&row.native!=null,'Incomplete wallet checkpoint.')
   return row
  }catch(error){
   if(signal.aborted||source===sources.at(-1)||/Wrong |Invalid token|Invalid native|Unknown network/.test(error.message))throw error
  }
 }
}
// Reference only. No stale amount ever reaches portion(), allowance or a plan.
function display(current,prior,decimals,missing,stale){
 if(current!=null)return fmt(current,decimals)
 return prior==null?missing:fmt(prior,decimals)+' ('+stale+')'
}
// A buy is a six-decimal spending ceiling. Derive the largest whole
// micro-USDC budget whose implied base quantity stays within the AMM cap.
function maximum(buy,balance,view,now=Date.now()){
 if(typeof balance!=='bigint'||balance<=0n||!view?.atomic||!view.market||view.market.paused)return 0n
 const {cap,base}=view.market
 if(typeof cap!=='bigint'||cap<=0n)return 0n
 if(!buy){
  if(!view.market.quote)return min(balance,cap)
  const cash=view.market.quote.available
  if(typeof cash!=='bigint'||cash<=0n)return 0n
  return min(min(balance,cap),cash*unit/ceilingFor(view,now))
 }
 if(typeof base?.available!=='bigint'||base.available<=0n)return 0n
 const px=ceilingFor(view,now),limit=min(cap,base.available)
 const net=((limit+1n)*px-1n)/unit
 if(net<=1n)return 0n
 return min(balance,((net+1n)*(10000n+view.market.fee)-1n)/10000n)
}
function amounts(wallet,buy,text,quote,now=Date.now()){
 const live=wallet&&valid(wallet.block.time,now)?wallet:null
 const walletInput=live?.[buy?'quote':'base']
 const match=quote&&quote.buy===buy&&quote.text===text&&quote.until>now&&valid(quote.time,now)
 const use=match&&(!live||quote.height>=live.block.height)
 const balance=use?quote.balance:walletInput?.balance??null
 const allowance=use?quote.allowance:walletInput?.allowance??null
 let cost=null
 try{cost=match?quote.required:amount(text,buy?6:18)}catch{}
 return {balance,allowance,cost,remaining:cost!=null&&balance!=null&&cost<=balance?balance-cost:null,
  signed:!!match,fee:match?quote.fee:null,base:buy?live?.base?.balance:balance,
  quote:buy?balance:live?.quote?.balance,native:live?.native}
}
function portion(buy,balance,view,percent,now=Date.now()){
 ensure([25,50,100].includes(percent),'Invalid percentage.')
 const cap=maximum(buy,balance,view,now)
 if(!cap)return 0n
 // Percentage of spendable wallet balance, capped at the executable size.
 const n=min(balance*BigInt(percent)/100n,cap)
 if(!n||buy&&n*10000n/(10000n+view.market.fee)<=1n)return 0n
 return n
}
function mount(get){
 const $=id=>document.getElementById(id)
 const pt=document.documentElement.lang==='pt-BR'
 const t=(en,br)=>pt?br:en
 const root=document.createElement('div')
 root.id='deskWallet';root.hidden=true
 root.innerHTML='<button type="button" class="plain" id="swapConnect"></button><div id="swapGasLine"><span></span> <b id="swapWalletHYPE"></b> · <span></span> <b id="swapWalletfee"></b></div><small id="swapAfter"></small>'
 const connect=root.querySelector('#swapConnect'),gas=root.querySelector('#swapGasLine'),after=root.querySelector('#swapAfter')
 const buttons=document.createElement('span')
 buttons.className='swapParts'
 buttons.innerHTML=[25,50,100].map(n=>'<button type="button" data-part="'+n+'" id="swap'+(n===100?'Max':n)+'">'+(n===100?'MAX':n+'%')+'</button>').join('')
 const lines=['WHYPE','USDC'].map(symbol=>{
  const node=document.createElement('div')
  node.className='swapInline'
  node.innerHTML='<span>'+t('Balance','Saldo')+': <b id="swapWallet'+symbol+'"></b> '+symbol+'</span>'
  return node
 })
 const receive=document.createElement('div')
 receive.id='tradeReceive'
 receive.innerHTML='<small></small><output></output>'
 const tradeInput=$('forgeSize').parentElement
 const tradeOutput=receive.querySelector('output')
 const place=(node,parent)=>{if(node.parentNode!==parent)parent.append(node)}
 let key,controller,reading,wallet,last,quote,due=0,failures=0
 const scope=()=>{
  const x=get()
  if(!x.enabled||!['homeTab','tradeTab'].includes(x.tab))return null
  const home=x.tab==='homeTab',input=$(home?'deskAmount':'forgeSize')
  // On first connection the hidden Trading select can still hold its HTML
  // default. The visible input card is authoritative for the balance buttons.
  const buy=home?$('quoteBox').contains(input):$('forgeDirection').value==='buy'
  return {...x,home,input,text:input.value,buy,key:[x.c.chain,x.owner,x.tab].join('/')}
 }
 const put=(el,v)=>{if(el.textContent!==v)el.textContent=v}
 function paint(){
  const x=scope()
  if(!x||key!==x.key)return
  const {owner,buy,text,view,busy}=x,now=Date.now()
  const v=amounts(wallet,buy,text,quote,now)
  const dp=buy?6:18,symbol=buy?'USDC':'WHYPE'
  const missing=reading?t('Checking…','Consultando…'):t('Unavailable','Indisponível')
  const value=(n,d,old)=>display(n,old,d,missing,t('stale','antigo'))
  const input=lines[buy?1:0],output=lines[buy?0:1]
  if(x.home){
   place(lines[0],$('baseBox'));place(lines[1],$('quoteBox'))
  }else{
   if(tradeInput.nextElementSibling!==input)tradeInput.after(input)
   if(input.nextElementSibling!==receive)input.after(receive)
   place(output,receive)
   put(receive.querySelector('small'),t('You receive','Você recebe')+' · '+(buy?'WHYPE':'USDC'))
   put(tradeOutput,$('deskReceive').textContent)
  }
  place(buttons,input)
  for(const line of lines)line.hidden=!owner
  connect.hidden=!!owner;gas.hidden=after.hidden=!owner
  put(connect,$('accountMenu').classList.contains('wrong')?t('Switch network','Trocar rede'):t('Connect wallet','Conectar carteira'))
  if(!owner)return
  put($('swapWalletWHYPE'),value(v.base,18,last?.base.balance));put($('swapWalletUSDC'),value(v.quote,6,last?.quote.balance))
  for(const line of lines)line.firstElementChild.title=line.firstElementChild.textContent
  put(gas.firstElementChild,t('Gas balance','Saldo para gas'))
  put($('swapWalletHYPE'),value(v.native,18,last?.native)+' HYPE')
  put(gas.querySelectorAll('span')[1],t('Est. fee','Taxa est.'))
  put($('swapWalletfee'),v.fee!=null?fmt(v.fee,18)+' HYPE':t('After simulation','Após simulação'))
  after.hidden=!text
  put(after,(buy&&!v.signed?t('After budget','Após orçamento'):t('After swap','Após swap'))+' · '+
   (v.remaining!=null?fmt(v.remaining,dp)+' '+symbol:v.balance!=null&&v.cost>v.balance?t('Insufficient balance','Saldo insuficiente'):'—'))
  for(const button of buttons.children){
   let n=0n
   try{if(view?.chain===x.c.chain)n=portion(buy,v.balance,view,+button.dataset.part,now)}catch{}
   button.disabled=busy||!n
   button.title=n?fmt(n,dp)+' '+symbol:t('Waiting for available balance and market','Aguardando saldo e mercado disponíveis')
  }
 }
 function clear(keep=false){
  if(!keep)last=null
  failures=0
  controller?.abort()
  reading=wallet=quote=null;due=0
 }
 function sync(){
  const x=scope()
  $('deskWorkspace').toggleAttribute('data-atomic',!!x?.home)
  root.hidden=!x
  if(key!==x?.key){clear();key=x?.key}
  receive.hidden=!x||x.home
  if(!x){for(const line of lines)line.remove();receive.remove();return}
  if(x.home){
   receive.remove()
   const last=$(x.buy?'baseBox':'quoteBox')
   if(last.nextElementSibling!==root)last.after(root)
  }else if(root.parentElement!==$('swapPreview'))$('swapPreview').append(root)
  if(x.owner&&!reading&&Date.now()>=due&&!document.hidden){
   controller=new AbortController()
   const {signal}=controller
   const start=performance.now()
   reading=refresh({...ChainRegistry,groupWallet:true},x.c,x.owner,signal).then(data=>{
    if(signal.aborted||x.key!==scope()?.key)return
    if(last&&last.block.height>data.block.height)throw Error('Lagging balance provider.')
    last=wallet=data
    failures=0
    due=Date.now()+8500
    x.note?.('walletSnapshot',performance.now()-start)
   }).catch(()=>{
    if(signal.aborted||x.key!==scope()?.key)return
    // Do not erase the same account's last verified values on throttling.
    wallet=null
    due=Date.now()+Math.min(9000,1500*2**Math.min(failures++,3))
    x.note?.('walletReadFailed',performance.now()-start)
   }).finally(()=>{if(!signal.aborted){reading=null;paint()}})
  }
  paint()
 }
 connect.onclick=()=>$('lpConnect').click()
 for(const button of buttons.children)button.onclick=()=>{
  const x=scope()
  if(!x?.owner||key!==x.key||x.busy)return
  try{
   const v=amounts(wallet,x.buy,x.text,quote)
   const n=x.view?.chain===x.c.chain?portion(x.buy,v.balance,x.view,+button.dataset.part):0n
   if(n>0n){
    x.input.value=fmt(n,x.buy?6:18)
    x.input.dispatchEvent(new Event('input',{bubbles:true}))
   }else sync()
  }catch{sync()}
 }
 function show(q,s,p){
  const x=scope()
  if(!x||x.key!==key||q.w.from!==x.owner||x.c.chain!==s.c.chain||q.atomic.buy!==x.buy)return
  quote={buy:x.buy,text:x.text,balance:q.w.balance,allowance:q.w.allowance,required:q.required,
   height:s.b.height,time:s.b.time,until:q.until,fee:p?.fees?BigInt(p.fees.expectedWei):null}
  paint()
 }
 // This singleton has the lifetime of the dashboard. Keep the balance lane
 // running even while the foreground review pauses the market refresh loop.
 setInterval(()=>{if(!document.hidden&&scope()?.owner)sync()},1000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
 return {sync,show,reset:()=>{clear(true);sync()},edited:()=>{quote=null;queueMicrotask(paint)}}
}
module.exports={mount,portion,maximum,amounts,snapshot,display,refresh}
