'use strict'
// Only applied in the disposable 12A tree. Keep the original paired RPC,
// approval, tracking and one-shot delivery code outside read recovery.
module.exports=function(edit,ui){
 edit(ui," let reviewed=false\n"," let reviewed=false,repaint=false,presented=null\n")
 edit(ui,'  const answer=ui.ask(args)',`  if(repaint&&!args.prepared){
   ui.start(args.title,true)
   args.prepared=true
   repaint=false
  }
  presented=args
  const answer=ui.ask(args)`)
 edit(ui,"  check(s.balance>=quote.budget,'BALANCE')",`  const R=require('./review2312a.cjs')
  let revised=false,approvals=0
  const deadline=Date.now()+180000
  const changed=t('Updated terms. Review all values and confirm again. ','Termos atualizados. Confira os valores e confirme novamente. ')
  const confirmPlan=async(i,state,approval)=>{
   try{
   const {active,next}=await ctx.plan(true)
   const compatible=R.same(quote,next,i)&&R.allows(c,active,i,Date.now(),1500)
   if(!compatible)return null
   const until=await ctx.recheck(i,true,active)
   check(valid()&&Date.now()<deadline&&Date.now()-state.timestamp*1000<15000,'STALE_BLOCK')
   if(!approval)RPC.matches(state,i)
   return until
   }catch(error){
    return await recover(error)?null:false
   }
  }
  const recover=async error=>{
   if(!presented||!valid()||Date.now()>=deadline||!/^QUOTE_(THROTTLED|STALE|TIMEOUT|BUSY|UNAVAILABLE)$/.test(error.message))throw error
   // Erase the previous confirmation. An explicit recovery is only a GET.
   // Keep rows visible and the market/wallet generation locked in this modal.
   const label=t('Refresh review','Atualizar revisão')
   const notice=t('Reference only. Refresh the fee, then confirm the current terms.','Somente referência. Atualize a tarifa e depois confirme os termos atuais.')
   ui.start(presented.title,true)
   const again=await ui.ask({...presented,prepared:true,data:null,expires:deadline,label,notice,
    actionState:()=>({mode:'renew',label,notice,clock:t('Next read in ','Próxima leitura em ')+Math.ceil(ctx.cooldown()/1000)+'s'})})
   if(again!==true)return false
   const pause=Math.ceil(ctx.cooldown())
   if(pause>0){
    check(Number.isSafeInteger(pause)&&pause<=12000&&Date.now()+pause+100<deadline,'REVIEW_EXPIRED')
    ui.stage(t('Waiting for the fee service. No wallet request.','Aguardando o serviço de tarifas. Nenhum pedido à carteira.'))
    await wait(pause+45)
   }
   check(valid()&&Date.now()<deadline,'REVIEW_EXPIRED')
   return true
  }
  // No automatic confirmation. One fresh user action per iteration.
  for(let round=0;round<8;round++){
  check(valid()&&Date.now()<deadline,'REVIEW_EXPIRED')
  if(round||c.until<=Date.now()+2200||s.timestamp<Math.floor(c.frame.at/1000)){
   let latest
   try{latest=await ctx.plan()}catch(error){
    if(!await recover(error))return
    repaint=revised=true
    continue
   }
   const {active,next}=latest
   Object.assign(c,active)
   quote=next
   const state=await snapshot()
   check(state.nonce===s.nonce&&state.marketNonce===s.marketNonce,'NONCE_CHANGED')
   s=state
  }
  s=await R.align(c,s,snapshot,valid)
  check(s.balance>=quote.budget,'BALANCE')`)
 edit(ui,"  const warn=costs?.warning?costs.warning+' ':''","  const warn=(revised?changed:'')+(costs?.warning?costs.warning+' ':'')")
 edit(ui,"  for(let step=0;step<2&&s.allowance<quote.budget;step++){",`  if(s.allowance<quote.budget){
   check(approvals<2,'ALLOWANCE_CHANGED')
   const step=approvals`)
 edit(ui,'     if(s.allowance>=quote.budget)break','     if(s.allowance>=quote.budget)continue')
 edit(ui,'   if(next.skip){ui.close();s=next;break}',"   if(next.skip){ui.close();s=next;continue}")
 edit(ui,"    const until=await ctx.recheck(i,true)",`    const until=await confirmPlan(i,next,true)
    if(until===false)return
    if(until==null){repaint=revised=true;continue}`)
 edit(ui,"   elapsed('approvalRequest',approvalAction)","   approvals++\n   elapsed('approvalRequest',approvalAction)")
 edit(ui,"   check(amount==='0'?s.allowance===0n:s.allowance>=quote.budget,'ALLOWANCE_CHANGED')",`   check(amount==='0'?s.allowance===0n:s.allowance>=quote.budget,'ALLOWANCE_CHANGED')
   // Even when approval takes minutes the allowance is checked again, and
   // the swap always receives its own newly priced, explicit consent.
   presented=null
   revised=true
   continue`)
 edit(ui,"  const i=terms(c,owner,quote,s),{payload,digest}=encode(c,i)",`  const i=terms(c,owner,quote,s),{payload,digest}=encode(c,i)
  if(c.until<=Date.now()+1500)continue
  require('./preflight2312a.cjs').validFrame(c,i,Date.now(),1500)`)
 edit(ui,`  const ok=await review({actionState:()=>({mode:'direct',label:t('Sign intent','Assinar intenção'),
   clock:t('Economic review','Revisão econômica'),notice:intentNotice}),title:`,`  const ok=await review({actionState:now=>now+2000>=c.until?{
   mode:'direct',label:t('Recheck before signing','Revalidar antes de assinar'),
   clock:t('Reference only','Somente referência'),
   notice:t('Checking a new offer on confirmation. Changed terms require a new review. ','Ao confirmar, uma nova oferta será conferida. Mudanças exigem nova revisão. ')+intentNotice
  }:{mode:'direct',label:t('Sign intent','Assinar intenção'),
   clock:t('Economic review','Revisão econômica'),notice:intentNotice},title:`)
 edit(ui,'expires:Math.min(Date.now()+180000,Number(i.expires)','expires:Math.min(deadline,Number(i.expires)')
 edit(ui,'  if(!ok)return\n  const intentAction=',"  if(ok!==true)return\n  const intentAction=")
 edit(ui,'  const until=await ctx.recheck(i,true)\n  await account()',`  const until=await confirmPlan(i,freshState,false)
  if(until===false)return
  if(until==null){repaint=revised=true;continue}
  await account()
  check(Date.now()<deadline&&Date.now()+1000<until,'REVIEW_EXPIRED')`)
 edit(ui,"  const packet={intent:i,signature}",`  const packet=Object.freeze({intent:i,signature})
  try{`)
 edit(ui,'  const [verified,,afterSignature]=await','  let [verified,,afterSignature]=await')
 edit(ui,"   const fresh=await ctx.recheck(i)",`   const fresh=await ctx.recheck(i,false,null,quote)
   if(ctx.repeatChecks){
    const [verifiedAgain,,stateAgain]=await Promise.all([verifyNow(c,packet,providers),account(),snapshot()])
    RPC.matches(stateAgain,i)
    check(verifiedAgain===digest&&valid(),'SIGNATURE')
    afterSignature=stateAgain
   }
   check(encode(c,packet.intent).digest===digest,'SIGNATURE')`)
 edit(ui,"   check(valid()&&Date.now()+500<fresh&&Date.now()+20000<Number(i.expires)*1000,'QUOTE_STALE')",`   check(valid()&&Date.now()+2000<fresh&&Date.now()+20000<Number(i.expires)*1000,'QUOTE_STALE')
  }
  }catch(error){
   const message=RPC.message(error,pt)||t('Offer or signature could not be verified.','Não foi possível verificar a oferta ou a assinatura.')
   throw Error(t('Signed locally. Not sent. Start a new review. ','Assinada localmente. Nada enviado. Abra uma nova revisão. ')+message)`)
 edit(ui,'  return result\n }finally{busy.delete(k)}',`  return result
  }
  throw Error(t('Terms keep changing. No swap sent. Start a new review.','Termos variando. Nenhum swap enviado. Abra uma nova revisão.'))
 }finally{busy.delete(k)}`)
 // New code applies to the disposable 12A build only.
 const dialog='../review.js',route='intent-route239.cjs'
 edit(dialog,'return {start,stage,finish,ask,confirm,refresh,failure,handoff,close}', 'return {start,stage,finish,ask,confirm,refresh,failure,handoff,close,readGuard:true,seal(){if(active?.watch){active.watch.stop();active.watch=null;back.hidden=true}}}')
 edit(dialog,'notice,prepared=false})','notice,prepared=false,watch})')
 edit(dialog,'  const t=active\n  q(\'#txBadge\')',`  const t=active
  t.watch=watch
  if(watch)modal.dataset.liveReview='1'
  q('#txBadge')`)
 edit(dialog,'  active=null\n  modal.close()',`  active?.watch?.stop()
  delete modal.dataset.liveReview
  active=null
  modal.close()`)
 edit(dialog,'  if(!active?.resolve)return',`  if(active?.watch&&!providerBusy){
   active.watch.cancel()
   if(!active.resolve)return close()
  }
  if(!active?.resolve)return`)
 edit(dialog,'  active.done=true','  active.watch?.stop()\n  active.done=true')
 edit(dialog,'  active={title,provider:window.ethereum}',`  const retained=reuse&&active?.watch?modal.scrollTop:0
  active?.watch?.stop()
  active={title,provider:window.ethereum,retained}`)
 edit(dialog,'  back.focus({preventScroll:true})\n  return new Promise(resolve=>{',`  if(watch&&active.retained)modal.scrollTop=active.retained
  back.focus({preventScroll:true})
  return new Promise(resolve=>{`)
 edit(dialog,'    if(actionState&&!t.expired){',`    const guard=watch?.tick(now)
    if(guard){
     if(guard.end||t.expired){
      t.resolve=null
      finish(guard.end||'Review expired',true)
      resolve(false)
      return false
     }
     if(guard.reprice){choose(refresh);return false}
     if(guard.blocked){
      go.disabled=true
      go.textContent=watch.label
      go.dataset.mode='renew'
      q('details').hidden=true
      stage(guard.notice,true)
      clock.textContent=guard.clock
      return false
     }
     q('details').hidden=!data||guard.changed
     t.changed=guard.changed
     if(guard.changed){
      go.disabled=false
      go.textContent=watch.review
      go.dataset.mode='renew'
      stage(watch.info,true)
      clock.textContent=watch.renewed+' · '+guard.remaining+'s'
      return true
     }
     if(!actionState||guard.didRenew){
      go.dataset.mode='direct'
      go.textContent=label
      stage(notice||'')
     }
    }
    if(actionState&&!t.expired&&!guard?.didRenew){`)
 edit(dialog,"   go.onclick=()=>{if(tick())choose(input?", "   go.onclick=()=>{if(tick())choose(t.changed?refresh:input?")
 edit(dialog,'    go.disabled=!!t.expired',`    if(guard?.didRenew)clock.textContent=watch.renewed+' · '+guard.remaining+'s · '+seconds+'s'
    go.disabled=!!t.expired`)
 edit(dialog,"    stage('Checking current permissions and evidence · wallet not requested yet')",`    watch?.stop()
    if(watch)back.hidden=false
    stage(value===refresh&&watch?watch.change:'Checking current permissions and evidence · wallet not requested yet')`)
 edit(dialog,'  providerBusy=true',`  if(active.watch)back.hidden=true
  providerBusy=true`)
 edit(dialog,"   }else stage('Wallet responded · checking result')",`   }else{
    if(active.watch)back.hidden=false
    stage('Wallet responded · checking result')
   }`)
 edit('../dashboard.css','#txReview::backdrop', '#txReview[data-live-review]{height:min(90dvh,920px)}\n#txReview[data-live-review] .txFoot{position:sticky;bottom:0}\n#txReview::backdrop')
 // Preserve error provenance but never pass through arbitrary error text.
 edit(route,"throw Object.assign(Error('QUOTE_'+String(code)),{retryMs:",`const category=result.headers?.get('X-Quote-Class')||''
  throw Object.assign(Error('QUOTE_'+String(code)),{category,retryMs:`)
 edit(route,"  if(index!==generation)throw error",`  if(index!==generation)throw error
  if(error?.name==='TimeoutError')error=Error('QUOTE_TIMEOUT')
  else if(error?.name==='TypeError'&&/Failed to fetch|NetworkError|Load failed/i.test(error.message))error=Object.assign(Error('QUOTE_UNAVAILABLE'),{category:'transport'})`)
 edit(route,' ctx.cooldown=source.cooldown',` ctx.cooldown=source.cooldown
 ctx.peek=async live=>{
  if(!valid()||!live())throw Error('OBSOLETE')
  const active=await (inflight||pricing(c))
  if(!valid()||!live())throw Error('OBSOLETE')
  if(opts.refreshDepth&&require('./depth237a.cjs').stale(latest()))await opts.refreshDepth()
  if(!valid()||!live()||active!==lastFee||failures||active.policy!==prices.policy)throw Error('QUOTE_STALE')
  if(require('./depth237a.cjs').stale(latest()))throw Error('MARKET_STALE')
  return {active,next:client.estimate({...c,...active},opts.order,latest())}
 }`)
 edit(ui,' const {c,provider,owner,providers,valid,k,save,remote}=ctx',` const {c,provider,owner,providers,valid:currentView,k,save,remote}=ctx
 let cancelled=false
 const valid=()=>!cancelled&&currentView()
 const M=require('./modal2312a.cjs')`)
 edit(ui,'  presented=args',`  if(ui.readGuard){
   if(!valid())return false
   args.expires=Math.min(args.expires,deadline)
   args.valid=valid
   args.watch=monitor(args.expires)
  }
  presented=args`)
 edit(ui,' const t=(en,br)=>pt?br:en\n const account=async()=>{',` const t=(en,br)=>pt?br:en
 let deadline,monitor
 const account=async()=>{`)
 edit(ui,'  const deadline=Date.now()+180000',`  deadline=Date.now()+180000
  monitor=(expires,error)=>M.monitor({until:c.until,deadline:expires,valid,cooldown:ctx.cooldown,error,pt,
   cancel:()=>{cancelled=true},
   read:async()=>{
    const {active,next}=await ctx.peek(valid)
    const i=terms(c,owner,quote,s)
    return {until:active.until,same:R.same(quote,next,i)&&R.allows(c,active,i,Date.now(),2000)}
   }
  })`)
 edit(ui,'   if(!presented||!valid()||Date.now()>=deadline||!/^QUOTE_(THROTTLED|STALE|TIMEOUT|BUSY|UNAVAILABLE)$/.test(error.message))throw error',`   if(!presented||!valid()||Date.now()>=deadline||!M.transient(error))throw error
   if(ui.readGuard){
    ui.start(presented.title,true)
    const result=await ui.ask({...presented,valid,prepared:true,data:null,expires:deadline,
     watch:monitor(deadline,error),actionState:null})
    return result===ui.refresh&&valid()
   }`)
 edit(ui,'   // Erase the previous confirmation. An explicit recovery is only a GET.',`   // Minimal adapters without a timer can only renew on an explicit GET.`)
 edit(ui,'  if(!ok)return null\n  const action=performance.now()',`  if(ui.readGuard&&ok===ui.refresh)return {reprice:true}
  if(!ok)return null
  const action=performance.now()`)
 edit(ui,'   if(!approved)return\n   const {action:approvalAction',`   if(!approved)return
   if(approved.reprice){repaint=revised=true;continue}
   const {action:approvalAction`)
 edit(ui,'  if(ok!==true)return\n  const intentAction=',`  if(ui.readGuard&&ok===ui.refresh){repaint=revised=true;continue}
  if(ok!==true)return
  const intentAction=`)
 edit(ui,'  // No automatic confirmation. One fresh user action per iteration.\n  for(let round=0;round<8;round++){',`  // Only the live dialog may advance a round automatically, always to a
  // fresh explicit review. The 180 s deadline is independent of issuance.
  for(let round=0;round<(ui.readGuard?24:8);round++){`)
 edit(ui,'   const fresh=await ctx.recheck(i,false,null,quote)\n   if(ctx.repeatChecks){',`   const {value:fresh,repeat}=await M.afterWallet({
    check:()=>ctx.recheck(i,false,null,quote),valid,cooldown:ctx.cooldown,
    until:Math.min(c.feeExpiry,Number(i.expires)*1000),stage:text=>ui.stage(text),pt})
   if(repeat||ctx.repeatChecks){`)
 edit(route,"lastCause=/^QUOTE_(BUSY|THROTTLED|STALE|UNAVAILABLE)$","lastCause=/^QUOTE_(BUSY|THROTTLED|STALE|UNAVAILABLE|NO_MARKET|TIMEOUT)$")
 edit(ui,'  check(Date.now()<deadline&&Date.now()+1000<until,', '  check(valid()&&Date.now()<deadline&&Date.now()+1000<until,')
 edit(ui,'  const delivery=performance.now()',`  ui.seal?.()
  const delivery=performance.now()`)
 edit(ui,' const M=require(\'./modal2312a.cjs\')',` const M=require('./modal2312a.cjs')
 ctx.reviewLive=valid`)
 edit(route,'const valid=()=>epoch===generation&&opts.valid()&&Date.now()',`const valid=()=>epoch===generation&&opts.valid()&&(!ctx.reviewLive||ctx.reviewLive())&&Date.now()`)
 edit(route,"if(['QUOTE_BUSY','QUOTE_THROTTLED'].includes(e?.message)&&!sample.deferred",`if(require('./modal2312a.cjs').transient(e)&&!sample.deferred`)
 edit('preflight2312a.cjs','if(!/^QUOTE_(BUSY|THROTTLED|TIMEOUT|STALE)$/.test(e.message))throw e',`if(!require('./modal2312a.cjs').transient(e))throw e`)
 edit(ui,' function review(args){\n  if(repaint',` function review(args){
  if(!valid())return false
  if(repaint`)
 guards(edit,dialog,route)
}
function guards(edit,dialog,route){
 // Preserve the classified cause and the remaining monotonic delay, never a raw response.
 edit(route,'let standardOnly=false',"let standardOnly=false,lastCategory=''")
 edit(route,'return Promise.reject(Error(lastCause))',"return Promise.reject(Object.assign(Error(lastCause),{category:lastCategory,retryMs:Math.max(0,Math.ceil(blockedUntil-performance.now()))}))")
 edit(route,'   lastCause=/^QUOTE_',`   lastCategory=/^(integrity|inconsistent|divergence|unsupported|missing|market-absent|paused|candles|capacity|rpc|rate|transport|source|context|snapshot|market|other)$/.test(error?.category)?error.category:''
   lastCause=/^QUOTE_`)
 // The extension keeps the request lock. Only off-chain signatures can be discarded.
 edit(dialog,'  if(active.watch)back.hidden=true',`  if(active.watch){
   active.signing=payload.method==='eth_signTypedData_v4'
   active.pt=document.documentElement.lang==='pt-BR'
   back.hidden=!active.signing
   if(active.signing)back.textContent=active.pt?'Cancelar entrega':'Cancel delivery'
  }`)
 edit(dialog,'  if(active?.watch&&!providerBusy){',`  if(active?.watch&&active.signing&&providerBusy){
   active.discarded=true
   active.watch.cancel()
   back.textContent=active.pt?'Ocultar':'Hide'
   active.hide=true
   stage(active.pt?'Entrega cancelada. Recuse o pedido na carteira.':'Delivery cancelled. Reject the request in your wallet.',true)
   return
  }
  if(active?.watch&&!providerBusy){`)
 edit(dialog,'   timer=setTimeout(()=>{',`   timer=setTimeout(()=>{
    if(active?.discarded)return
    if(active?.signing){stage(active.pt?'Aguardando assinatura. Você pode cancelar a entrega.':'Waiting for signature. You can cancel delivery.');return}`)
 edit(dialog,'   const value=await result',`   const value=await result
   if(active?.discarded)throw Error('DISCARDED')`)
 edit(dialog,'   if(Number(e?.code)===4001||Number(e?.code)===-32002)throw e',`   if(active?.discarded)throw Error(active.pt?'Entrega cancelada. Nada enviado.':'Delivery cancelled. Nothing sent.')
   if(Number(e?.code)===4001||Number(e?.code)===-32002)throw e`)
 edit(dialog,'   if(active?.hide){active.hide=false;',`   if(active?.discarded)close()
   else if(active?.signing){active.signing=false;back.textContent=active.pt?'Cancelar':'Cancel'}
   if(active?.hide){active.hide=false;`)
}

