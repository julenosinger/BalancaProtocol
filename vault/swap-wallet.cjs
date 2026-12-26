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
async function snapshot(registry,c,owner,signal,clock=Date.now){
 ensure(registry.get(c.key)===c&&c.family==='Elysium'&&[99901,99801].includes(c.chain),'Wrong wallet network.')
 const who=getAddress(owner),market=record(c.chain).history[0].to
 const raw=registry.rpc(c,signal,undefined,'index'),b=await registry.block(c,raw)
 const read=(to,data)=>raw('eth_call',[{to,data},b.tag]).then(word)
 const token=async(to,dp)=>{
  const [decimals,balance,allowance]=await Promise.all([read(to,'0x313ce567'),
   read(to,erc.encodeFunctionData('balanceOf',[who])),
   read(to,erc.encodeFunctionData('allowance',[who,market])).catch(()=>null)])
  ensure(decimals===dp,'Wrong token decimals.')
  return {balance,allowance}
 }
 const [base,quote,native]=await Promise.all([token(c.wrapped,18n).catch(()=>null),token(c.usdc,6n).catch(()=>null),
  raw('eth_getBalance',[who,b.tag]).then(x=>{
   ensure(typeof x==='string'&&/^0x[0-9a-f]{1,64}$/i.test(x),'Invalid native balance.')
   return BigInt(x)
  }).catch(()=>null)])
 const header=await raw('eth_getBlockByNumber',[b.tag,false])
 ensure(!signal.aborted&&header?.hash===b.hash&&header.number===b.tag&&valid(b.time,clock()),'Wallet checkpoint changed.')
 return {chain:c.chain,owner:who,market,base,quote,native,block:b}
}
// A buy is a six-decimal spending ceiling. Derive the largest whole
// micro-USDC budget whose implied base quantity stays within the AMM cap.
function maximum(buy,balance,view,now=Date.now()){
 if(typeof balance!=='bigint'||balance<=0n||!view?.atomic||!view.market||view.market.paused)return 0n
 const {cap,base}=view.market
 if(typeof cap!=='bigint'||cap<=0n)return 0n
 if(!buy)return min(balance,cap)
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
function mount(get){
 const $=id=>document.getElementById(id)
 const pt=new URLSearchParams(location.search).get('lang')==='pt'
 const t=(en,br)=>pt?br:en
 const root=document.createElement('div')
 root.id='deskWallet';root.hidden=true
 root.innerHTML='<div><strong></strong><button type="button" class="plain" id="swapConnect"></button><button type="button" class="plain" id="swapMax">MAX</button></div><dl></dl>'
 const button=root.querySelector('#swapMax'),connect=root.querySelector('#swapConnect')
 const label=root.querySelector('strong'),list=root.querySelector('dl')
 const fields={}
 for(const id of ['WHYPE','USDC','HYPE','allowance','remaining','fee']){
  const dt=document.createElement('dt'),dd=document.createElement('dd')
  dd.id='swapWallet'+id
  list.append(dt,dd);fields[id]={dt,dd}
 }
 let key,controller,reading,wallet,quote,due=0
 const scope=()=>{
  const x=get()
  if(!x.enabled||!['homeTab','tradeTab'].includes(x.tab))return null
  const home=x.tab==='homeTab',input=$(home?'deskAmount':'forgeSize'),buy=$('forgeDirection').value==='buy'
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
  const row=(name,title,value)=>{
   put(fields[name].dt,title);put(fields[name].dd,value)
  }
  const value=(n,d)=>n==null?missing:fmt(n,d)
  list.hidden=!owner;button.hidden=!owner;connect.hidden=!!owner
  put(connect,$('accountMenu').classList.contains('wrong')?t('Switch network','Trocar rede'):t('Connect wallet','Conectar carteira'))
  put(label,t('Wallet','Carteira')+(owner?' · '+owner.slice(0,6)+'…'+owner.slice(-4):''))
  label.title=owner||''
  if(!owner)return
  row('WHYPE','WHYPE',value(v.base,18));row('USDC','USDC',value(v.quote,6))
  row('HYPE',t('HYPE for gas','HYPE para gas'),value(v.native,18))
  row('allowance',t('Approved','Autorizado')+' · '+symbol,value(v.allowance,dp))
  row('remaining',(buy&&!v.signed?t('After budget','Após orçamento'):t('After swap','Após swap'))+' · '+symbol,
   v.remaining!=null?fmt(v.remaining,dp):v.balance!=null&&v.cost>v.balance?t('Insufficient balance','Saldo insuficiente'):'—')
  row('fee',t('Estimated gas','Gas estimado')+' · HYPE',v.fee!=null?fmt(v.fee,18):t('After simulation','Após simulação'))
  let n=0n
  try{if(view?.chain===x.c.chain)n=maximum(buy,v.balance,view,now)}catch{}
  button.disabled=busy||!n
  button.title=t('Use wallet balance up to the market size cap','Usar saldo até o limite de tamanho do mercado')
 }
 function clear(){
  controller?.abort()
  reading=wallet=quote=null;due=0
 }
 function sync(){
  const x=scope()
  $('deskWorkspace').toggleAttribute('data-atomic',!!x?.home)
  root.hidden=!x
  if(key!==x?.key){clear();key=x?.key}
  if(!x)return
  if(x.home){if(root.parentElement!==$('deskSwapPreview'))$('deskSwapPreview').querySelector('.row').after(root)}
  else if(root.parentElement!==$('swapPreview'))$('swapPreview').querySelector('h3').after(root)
  if(x.owner&&!reading&&!x.busy&&Date.now()>=due&&!document.hidden){
   controller=new AbortController()
   const {signal}=controller
   reading=snapshot(ChainRegistry,x.c,x.owner,signal).then(data=>{
    if(signal.aborted)return
    wallet=data
    due=Date.now()+([data.native,data.base,data.quote].some(v=>v==null)?4000:9500)
   },()=>{
    if(signal.aborted)return
    wallet=null;due=Date.now()+4500
   }).finally(()=>{if(!signal.aborted){reading=null;paint()}})
  }
  paint()
 }
 connect.onclick=()=>$('lpConnect').click()
 button.onclick=()=>{
  const x=scope()
  if(!x?.owner||key!==x.key||x.busy)return
  try{
   const v=amounts(wallet,x.buy,x.text,quote)
   const n=x.view?.chain===x.c.chain?maximum(x.buy,v.balance,x.view):0n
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
 return {sync,show,reset:()=>{clear();sync()},edited:()=>{quote=null;queueMicrotask(paint)}}
}
module.exports={mount,maximum,amounts,snapshot}
