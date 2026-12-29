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
}
