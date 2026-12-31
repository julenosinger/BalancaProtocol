'use strict'
// Read-only machine. Its only positive terminal signal is a new review,
// never approval to call a wallet. One tick source belongs to the open dialog.
const causes={
 QUOTE_CANDLES:['Trade history incomplete','Histórico de negócios incompleto'],
 QUOTE_NO_LIQUIDITY:['No two-sided book','Livro sem os dois lados'],
 QUOTE_LIMIT:['Market limit','Limite de mercado'],
 QUOTE_THROTTLED:['Read limit','Limite de leituras'],
 QUOTE_BUSY:['Service busy','Serviço ocupado'],
 QUOTE_TIMEOUT:['Read timeout','Tempo de leitura esgotado'],
 QUOTE_STALE:['Stale offer','Oferta vencida'],
 QUOTE_UNAVAILABLE:['Offer unavailable','Oferta indisponível'],
 QUOTE_NO_MARKET:['No verified market data','Sem mercado verificado'],
 MARKET_STALE:['Stale market depth','Profundidade vencida']
}
function transient(e){
 if(['QUOTE_NO_LIQUIDITY','QUOTE_LIMIT'].includes(e?.message))return false
 if(e?.message==='QUOTE_UNAVAILABLE'&&!['transport','source','market','context'].includes(e.category))return false
 return Object.hasOwn(causes,e?.message)&&!['integrity','inconsistent','divergence','unsupported','missing','market-absent','paused','liquidity','risk','coverage'].includes(e.category)
}
function reason(e,pt){
 if(e?.message==='QUOTE_NO_MARKET'&&e.category==='candles')
  return pt?'Velas de preço indisponíveis':'Price candles unavailable'
 if(e?.message==='QUOTE_THROTTLED'&&e.category==='rpc')
  return pt?'Limite de leituras RPC':'RPC read limit'
 return (causes[e?.message]||['Offer verification failed','Falha ao verificar a oferta'])[+!!pt]
}
function pause(e,n,cooldown,jitter){
 const hint=Math.max(0,Math.ceil(cooldown()),Math.ceil(e.retryMs||0))
 if(!Number.isSafeInteger(hint))return Infinity
 return Math.max(hint,Math.min(30000,1200*2**(n-1)))+50+Math.floor(250*jitter())
}
function monitor({until,deadline,valid,read,cooldown,error,pt=false,clock=Date.now,jitter=Math.random,cancel}){
 const t=(en,br)=>pt?br:en
 let changed=false,state='ready',next=until,attempt=0,stopped=false,why='',didRenew=false
 const failures=new Map()
 let started=0,closed,repaint
 const hidden=()=>typeof document!=='undefined'&&document.hidden
 function end(message){
  stopped=true;repaint=null
  return closed={end:message}
 }
 function fail(e){
  why=reason(e,pt)
  if(!transient(e)){state='failed';return}
  // Bound mixed read failures without resetting the backoff or extending the review.
  const kind=e.message==='QUOTE_THROTTLED'&&e.category==='rpc'?'rpc':
   e.message==='QUOTE_UNAVAILABLE'&&e.category==='transport'?'transport':
   e.message==='QUOTE_NO_MARKET'&&e.category==='candles'?'candles':'other'
  const count=1+(failures.get(kind)||0)
  failures.set(kind,count)
  if(++attempt>6||count>4||(attempt>4&&failures.has('other'))){state='failed';return}
  next=clock()+pause(e,attempt,cooldown,jitter)
  state=next+1500>=deadline?'failed':'waiting'
 }
 if(error)fail(error)
 function update(){
  started=clock()
  state='reading'
  Promise.resolve().then(async()=>{
   if(stopped||!valid()||clock()>=deadline)return
   // The tab or a separate read may change between the tick and dispatch.
   // Do not consume an attempt or start a second read in this interval.
   const hold=Math.ceil(cooldown())
   if(hidden()||!Number.isSafeInteger(hold)||hold>0){
    state='waiting'
    next=Number.isSafeInteger(hold)?clock()+Math.max(0,hold):Infinity
    return
   }
   const result=await read()
   if(stopped||!valid()||clock()>=deadline)return
   if(!Number.isSafeInteger(result.until)||result.until<=clock()+2000)throw Error('QUOTE_STALE')
   // An empty/unknown compatibility result can only reopen the review.
   changed ||= result.same!==true
   state=error?'reprice':'ready'
   didRenew=true
   failures.clear();attempt=0;why='';until=result.until;next=until
  }).catch(e=>{if(!stopped)fail(e)}).then(()=>{
   // Notify only the current review. The normal timer still enforces
   // expiry, validity and the cooldown when the tab becomes visible.
   if(!stopped&&!hidden()&&repaint&&valid())repaint()
  }).catch(()=>{if(!stopped){repaint=null;state='failed';why=reason(null,pt)}})
 }
 function tick(now=clock()){
  if(closed)return closed
  if(stopped||!valid())return end(t('Review cancelled.','Revisão cancelada.'))
  if(!Number.isFinite(now)||!Number.isFinite(deadline)||now>=deadline)
   return end(t('Review expired. Start a new review.','Revisão expirada. Abra uma nova revisão.'))
  if(state==='failed')return end(why+t('. Recovery stopped. No wallet request. Start a new review.','. Recuperação interrompida. Nenhum pedido à carteira. Abra uma nova revisão.'))
  if(hidden())return {blocked:true,clock:t('Paused','Pausada'),
   notice:t('Reference only. The offer will be checked on return.','Somente referência. A oferta será conferida no retorno.')}
  if(state==='reprice'){
   if(now+2000<until)return {reprice:true}
   state='waiting'
   next=now
  }
  if(state==='ready'&&Number.isSafeInteger(until)&&now+2000<until)
   return {ready:true,didRenew,changed,remaining:Math.ceil((until-now)/1000)}
  if(state!=='reading'){
   // Only live review GETs can join the next 1.5s renewal window.
   // Failed reads retain their entire backoff. The old consent never moves.
   const lead=state==='ready'?1300:0
   const remaining=Math.max(next-now-lead,Math.ceil(cooldown()))
   if(!Number.isFinite(remaining)||now+Math.max(0,remaining)+1500>=deadline)
    return end(t('No time for another check. Start a new review.','Sem tempo para nova verificação. Abra uma nova revisão.'))
   if(remaining<=0)update()
   else return {blocked:true,clock:t('Automatic check in ','Verificação automática em ')+Math.ceil(remaining/1000)+'s',
    notice:(why?why+' · ':'')+t('Reference only. Waiting for a fresh offer.','Somente referência. Aguardando nova oferta.')}
  }
  const elapsed=Math.max(0,Math.floor((now-started)/1000))
  return {blocked:true,clock:t('Refreshing offer','Renovando oferta')+(elapsed>=2?' · '+elapsed+'s':''),
   notice:t('Reference only. Checking current fees and market.','Somente referência. Conferindo tarifas e mercado.')}
 }
 return {tick,onUpdate(fn){if(!stopped&&typeof fn==='function')repaint=fn},
  stop(){stopped=true;repaint=null},cancel(){stopped=true;repaint=null;cancel?.()},label:t('Checking…','Verificando…'),
  renewed:t('Renewed','Renovada'),review:t('Review updated terms','Revisar novos termos'),
  info:t('Reference only. The offer changed. Check all new terms before confirming.','Somente referência. A oferta mudou. Confira os novos termos antes de confirmar.'),change:t('Checking updated terms…','Conferindo termos atualizados…')}
}
// A wallet may remain open across several price periods. Never repeat delivery.
// This function can only reissue the final GET on a transient source error.
// A successful recovery requires a fresh account, signature and paired state check.
async function afterWallet({check,valid,cooldown,until,stage,pt=false,clock=Date.now,jitter=Math.random,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 try{return {value:await check(),repeat:false}}
 catch(e){
  if(!transient(e)||!valid())throw e
  const delay=pause(e,1,cooldown,jitter)
  if(!Number.isFinite(delay)||clock()+delay+25000>=until)throw e
  const end=clock()+delay
  while(clock()<end){
   if(!valid())throw Error('OBSOLETE')
   const left=end-clock()
   if(left<=0)break
   stage(reason(e,pt)+(pt?' · Conferindo novamente em ':' · Rechecking in ')+Math.max(1,Math.ceil(left/1000))+'s'+(pt?' · Nada enviado.':' · Not sent.'))
   await sleep(Math.min(1000,left))
  }
  if(!valid()||cooldown()>0||clock()+25000>=until)throw e
  return {value:await check(),repeat:true}
 }
}
module.exports={monitor,afterWallet,transient,reason}
