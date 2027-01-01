'use strict'
// One display owner per dashboard. Public frames are account-independent.
// Neither the retained values nor any timer can enter the signing path.
const {formatUnits,parseUnits}=require('ethers')
const route=require('./intent-route239.cjs')
const {estimate}=require('./intent239-ui.cjs')
const {impact}=require('../automation/live239/execution-price.cjs')
const Depth=require('./depth237a.cjs')
function mount({$,state,display,price}){
 const out=$('deskReceive'),cost=$('deskCosts'),button=$('deskReview'),status=$('liveQuoteStatus')
 const config=route.available(99901)
 let refusal=''
 let depthTimer,seq=0,key='',timer,expiry,pending=false,retained=false,deadline=0,phase='',retry=0
 const pt=()=>document.documentElement.lang==='pt-BR'
 const say=(a,b)=>pt()?b:a
 const put=(el,text)=>{if(el.textContent!==text)el.textContent=text}
 const names={Loading:'Carregando',Updating:'Atualizando',Ready:'Pronta',Stale:'Vencida',Unavailable:'Indisponível',
  Reviewing:'Em revisão','Awaiting wallet':'Aguardando carteira',Submitted:'Enviada',Included:'Incluída',Finalized:'Finalizada',Reverted:'Revertida'}
 const input=()=>$('deskAmount').value.trim().replace(',','.')
 const operational=config?.origin==='https://prommx-2312a-preview.julenosinger.workers.dev'
 const active=()=>!!config&&config.chain===99901&&config.origin===location.origin&&$('netSelect').value==='mainnet'&&
  (operational||require('./atomic232.cjs').selected(ChainRegistry.get('mainnet')))
 const card=$('deskSwapPreview')
 const visible=()=>!document.hidden&&$('homeTab').getAttribute('aria-pressed')==='true'
 const same=()=>[state().buy,input()].join('/')
 function mark(name,detail=''){
  // Updating an anonymous fee slot is not a veto on an otherwise
  // valid review. A rejected response always invalidates the old slot.
  status.dataset.quote=name
  if(name!=='Ready')delete status.dataset.renewing
  status.dataset.phase=phase||name
  button.dataset.quoteGuard=name!=='Ready'||!!phase?'1':'0'
  button.disabled=button.dataset.quoteGuard==='1'||button.dataset.walletBusy==='1'
  const label=s=>operational&&s==='Ready'?say('Estimate · Review available','Estimativa · Revisão disponível'):pt()?names[s]:s
  put(status,[phase&&label(phase),label(name),detail].filter(Boolean).join(' · '))
 }
 function clearDepth(){
  clearTimeout(depthTimer)
  if(out.dataset.vwap==='1'){out.title=out.title.split(' · VWAP ')[0];delete out.dataset.vwap}
 }
 function paintDepth(net,x,buy,now){
  clearDepth()
  const v=require('../automation/dynamic2312a/display-depth.cjs').reference(x,net.size,buy,now)
  if(v.reason!=='OK'||v.price!==net.book.price||v.until<=now)return
  const expiry=Math.min(v.until,deadline),id=seq
  out.dataset.vwap='1'
  out.title+=' · VWAP '+formatUnits(v.price,18)+' USD · '+say('External book only','Somente livro externo')
  depthTimer=setTimeout(()=>{if(seq===id)clearDepth()},Math.max(0,expiry-Date.now()))
 }
 function reset(drop=true,preserve=false){
  clearDepth()
  seq++;clearTimeout(timer);clearTimeout(expiry)
  const keep=preserve&&operational&&retained&&active()&&same()===key
  pending=false;deadline=0
  // Editing an amount cannot clear a fee refusal for the same network.
  if(drop){retry=0;refusal=''}
  route.detach(drop)
  if(keep)return mark('Updating',say('Checking wallet','Conferindo carteira'))
  retained=false;key=''
  delete button.dataset.quoteGuard
  delete status.dataset.quote
  delete status.dataset.phase
  button.disabled=button.dataset.walletBusy==='1'
 }
 function plan(ms){
  clearTimeout(timer)
  if(!visible())return
  const id=seq
  timer=setTimeout(()=>{if(id===seq&&same()===key)render()},Math.min(2147483647,Math.max(100,ms)))
 }
 function invalidateAt(time){
  clearTimeout(expiry)
  const id=seq
  expiry=setTimeout(()=>{
   if(id!==seq||same()!==key)return
   mark('Stale',say('Last estimate only','Última estimativa'))
   if(!pending&&visible())render()
  },Math.max(0,time-Date.now()))
 }
 function rows(net,x,buy){
  const m=x?.market,q=net?.pool,v=net?.costs
  const values=[
   [say('V5 price','Preço V5'),q&&price(q.price)],
   [say('To AMM','Para o AMM'),v?.tradedText],
   [say('Executor included','Executor incluído'),v&&v.feeText+' · '+v.percentage],
   [say('Pool fee','Taxa da pool'),q&&display(q.fee,6,6)+' USDC'],
   [say('Available ','Disponível ')+(buy?'WHYPE':'USDC'),m&&display(buy?m.base.available:m.quote.available,buy?18:6)],
   [say('Max swap','Swap máximo'),m&&display(m.cap,18)+' WHYPE'],
   [say('Slippage / impact','Deslizamento / impacto'),q&&'0.50% / '+impact(q)],
   [say('External book with fee','Livro externo com taxa'),q&&formatUnits(net.book.value,6)+' USDC'],
   [say('V5 minus book','Diferença V5 e livro'),q&&(net.difference>0n?'+':'')+formatUnits(net.difference,6)+' USDC'],
   [say('Est. executor gas','Gas est. do executor'),v?.gasText],
   [say('Est. total debit','Débito total est.'),v?.totalText]]
  let i=0
  for(const pair of values)for(const value of pair){
   let el=cost.children[i]
   if(!el){el=document.createElement(i%2?'dd':'dt');cost.append(el)}
   put(el,value??'—');i++
  }
  while(cost.children.length>i)cost.lastElementChild.remove()
 }
 function refresh(){
  if(pending||!visible())return
  if((phase==='Reviewing'||phase==='Awaiting wallet')&&$('txReview')?.open)return
  const wait=Math.max(retry-Date.now(),route.nextRead())
  if(wait>0)return plan(wait+20)
  const id=seq
  pending=true
  // Only render() can mark this amount eligible. Do not replace a
  // book, margin or wallet refusal just because pricing starts.
  if(status.dataset.quote==='Ready'&&deadline>Date.now())status.dataset.renewing='1'
  route.pricing(config,true).then(v=>{
   if(id!==seq||key!==same())return
   pending=false
   refusal=''
   retry=Math.min(v.until-500,Date.now()+850)
   render()
  },error=>{
   if(id!==seq||key!==same())return
   clearDepth()
   pending=false
   retry=Date.now()+Math.max(1000,route.nextRead())
   // Retain only a public classification while the provider is cooling.
   // Repainting a fresher book must not erase the fee refusal.
   refusal=error?.message==='QUOTE_LIMIT'?say('Market limit','Limite do mercado'):
    error?.message==='QUOTE_NO_LIQUIDITY'?say('No two-sided book','Livro sem os dois lados'):
    error?.message==='QUOTE_CANDLES'?say('Missing intervals','Intervalos ausentes'):
    error?.message==='QUOTE_INCONSISTENT'?say('Sources disagree','Fontes divergentes'):
    error?.message==='QUOTE_COVERAGE'?say('Gas coverage unavailable','Gas sem cobertura'):
    error?.message==='QUOTE_THROTTLED'?say('Read limit','Limite de leituras'):
    error?.message==='QUOTE_TIMEOUT'?say('Read timeout','Tempo de leitura esgotado'):
    say('Retrying automatically','Nova tentativa automática')
   mark(retained&&deadline<=Date.now()?'Stale':'Unavailable',refusal)
   plan(retry-Date.now()+20)
  })
 }
 function render(){
  if(!active()){if(key)reset();delete card.dataset.steady;return false}
  if(operational&&card.dataset.steady!=='1')card.dataset.steady='1'
  const {projection:x,buy}=state(),raw=input(),now=Date.now()
  if(key!==same()){
   reset(false);key=same()
   put(out,'—');out.removeAttribute('title');delete out.dataset.frameOnly
   rows(null,x,buy)
   put($('deskRiskText'),say('Checking risk','Conferindo risco'))
   status.removeAttribute('title')
  }
  // Reserve line space for a two-line localized message and the full breakdown.
  status.style.minHeight=operational?'3.9em':'3.6em'
  if(!/^\d+(?:\.\d+)?$/.test(raw)||raw.length>70||(raw.split('.')[1]?.length||0)>(buy?6:18)||parseUnits(raw,buy?6:18)<=0n){
   mark('Unavailable',say('Enter a positive amount','Informe um valor positivo'))
   return true
  }
  if($('accountMenu')?.classList.contains('wrong')){
   clearDepth()
   clearTimeout(timer)
   mark('Unavailable',say('Switch wallet to Elysium 99901','Selecione Elysium 99901 na carteira'))
   return true
  }
  if(!visible()){
   clearDepth()
   clearTimeout(timer)
   mark(retained&&now>=deadline?'Stale':'Updating')
   return true
  }
  clearDepth()
  const gap=require('./liquidity2312a.cjs').gap(x,now,pt())
  if(gap){
   mark('Unavailable',gap)
   put($('deskRiskText'),gap)
   plan(2400)
   return true
  }
  const prices=route.schedule(config)
  if(refusal&&prices){
   // A failed background GET may have left an older offer in the
   // transport. Rechecking the book cannot restore that offer.
   mark(retained&&now>=deadline?'Stale':'Unavailable',refusal)
   refresh()
   return true
  }
  if(!prices){
   const wait=Math.max(retry-now,route.nextRead())
   const cause=!pending&&wait>0&&refusal
   mark(retained?'Stale':cause?'Unavailable':'Loading',cause||say('Checking fees','Conferindo taxas'))
   refresh()
   return true
  }
  let net,eligible=false,reason=''
  try{
   if(!x?.atomic||x.chain!==99901||x.market&&x.market.address!==config.amm)throw Error('MARKET')
   net=route.display(x,raw,buy,()=>{},pt())
   if(net?.pool&&net.costs&&x.market?.address===config.amm&&!Depth.stale(x)){
    deadline=Math.min(prices.until-500,x.book.time+15000,x.stamp+15000,x.started+15000)
    if(deadline<=now)throw Error('STALE')
    delete out.dataset.frameOnly
    put(out,buy?formatUnits(net.size,18):display(net.pool.value,6,6))
    out.title='V5 · '+formatUnits(net.pool.value,6)+' USDC'
    paintDepth(net,x,buy,now)
    rows(net,x,buy)
    retained=true
    invalidateAt(deadline)
    estimate({...config,...prices},{buy,budget:parseUnits(raw,buy?6:18)},x)
    const m=x.market,before=m.base.reserves+(x.position??0n),after=before+(buy?-net.size:net.size)
    const abs=n=>n<0n?-n:n
    const low=x.matched&&x.free!=null&&x.free<m.minimum&&(before*after<0n||abs(after)>=abs(before))
    if(m.paused)throw Error('PAUSED')
   if(low)throw Error('REDUCTION_ONLY')
   if(net.size>m.cap)throw Error('LIMIT')
    eligible=true
   }else if(!retained&&!buy){
    const provisional=net?.estimate||require('./sale2311.cjs').indicative(raw,prices,now)
    if(provisional){out.dataset.frameOnly='true';put(out,display(provisional.value,6,6))}
   }
  }catch(e){reason=e.message}
  const near=prices.until-now<1500
  if(!eligible){
   let veto=reason==='REDUCTION_ONLY'?say('Only exposure reduction allowed','Somente redução de exposição'):''
   if(reason==='V5_BOOK_LIMIT'&&!buy&&net?.pool&&net.book){
    const {bounds,gap}=require('./book-bound.cjs')
    const diff=gap(net.pool,bounds(net.book,net.size,false))
    if(diff.shortfallUSDC!=='0')veto=say('Below book floor by ','Abaixo do piso do livro em ')+formatUnits(diff.shortfallUSDC,6)+' USDC'
    else if(diff.excessPoolFeeUSDC!=='0')veto=say('Pool fee above limit','Taxa da pool acima do limite')
   }
   const why=net?.overBudget||veto||(['LIMIT','V5_BOOK_LIMIT','BUDGET'].includes(reason)||x?.market?.paused?
    say('Review market limits','Confira os limites do mercado'):say('Checking depth and risk','Conferindo livro e risco'))
   mark(retained&&now>=deadline?'Stale':net?.overBudget||x?.market?.paused||reason==='V5_BOOK_LIMIT'||reason==='REDUCTION_ONLY'?'Unavailable':'Updating',why)
   put($('deskRiskText'),why)
  }else{
   require('./draft2312.cjs').attach({$,state,config,say,route,estimate,canReview})
   put($('deskRiskText'),say('Combine drafts','Unir rascunhos'))
   const warning=net.costs.high?say('High fee','Taxa alta')+' '+net.costs.percentage:''
   status.title=net.costs.warning
   mark('Ready',warning||'V5 · WHYPE/USDC')
   if(pending||near)status.dataset.renewing='1'
   else delete status.dataset.renewing
  }
  if(near)refresh()
  else plan(prices.until-now-1499)
  return true
 }
 function canReview(){
  if(!active())return !operational||$('netSelect').value!=='mainnet'
  render()
  return key===same()&&deadline>Date.now()&&!button.disabled&&status.dataset.quote==='Ready'
 }
 const menu=$('accountMenu')
 if(operational){
  const {watchAmount,usable,due}=require('../automation/dynamic2312a/shipping/fee-intent.cjs')
  watchAmount($('deskAmount'),()=>{
   if(!active()||!visible()||phase||pending||Date.now()<retry||route.nextRead()>0||
    $('txReview')?.open||menu?.classList.contains('wrong')||button.dataset.walletBusy==='1')return false
   const {projection:x,buy}=state()
   if(!due(input(),route.schedule(config),Date.now(),buy?6:18))return false
   return usable(x,config)&&!Depth.stale(x)&&!require('./liquidity2312a.cjs').gap(x,Date.now())
  },()=>{
   const slot=route.schedule(config)
   if(due(input(),slot,Date.now(),state().buy?6:18))return route.pricing(config,!!slot)
  })
 }
 if(menu&&typeof MutationObserver==='function'){
  let wrong=menu.classList.contains('wrong')
  new MutationObserver(()=>{
   const mismatch=menu.classList.contains('wrong')
   if(wrong!==mismatch){wrong=mismatch;if(active())render()}
  }).observe(menu,{attributes:true,attributeFilter:['class']})
 }
 document.addEventListener('visibilitychange',()=>{if(active())render()})
 window.addEventListener('balanca-tab',()=>queueMicrotask(()=>{if(active())render()}))
 window.addEventListener('prommx-phase',e=>{
  // The original review may finish after navigation. Observe its terminal
  // event even when inactive, without starting any reads on another chain.
  if(active()){phase=e.detail;render()}
  else if(e.detail==='')phase=''
 })
 return {reset,render,canReview}
}
module.exports={mount}
