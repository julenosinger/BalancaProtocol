'use strict'
// Two unsent same-side budgets, one ordinary V5 review. This module has no
// journal, wallet, transport or access to signatures. It never changes a fee.
const E=require('ethers')
function combine(a,b,fee,buy,price,limit){
 if(typeof buy!=='boolean'||![a,b,fee,limit].every(n=>typeof n==='bigint'&&n>0n)||a<=fee||b<=fee)throw Error('AMOUNT')
 const total=a+b-fee
 const [first,second,merged]=[a,b,total].map(n=>{
  const p=price(n)
  if(p.buy!==buy||p.budget>n||p.budget<=fee||p.size<=0n||p.size>limit||p.minOut<=0n||p.reference<=0n||p.poolFee<=0n||
     (!buy&&p.size+fee!==n))throw Error('LIMIT')
  return p
 })
 // Do not offer a worse expected result or a higher authorized debit.
 const out=p=>buy?p.size:p.reference
 const debit=p=>buy?p.reference+fee:p.budget
 const saved=debit(first)+debit(second)-debit(merged)
 if(out(merged)<out(first)+out(second)||saved<=0n||merged.budget>=first.budget+second.budget)throw Error('NO_BENEFIT')
 return {total,fee,saved,estimated:debit(merged),maximum:merged.budget,output:out(merged),poolFee:merged.poolFee}
}
function attach({$,state,config,say,route,estimate,canReview}){
 const control=$('deskRiskText')
 if(!control||control.dataset.combine)return
 control.dataset.combine='1'
 control.setAttribute('role','button')
 control.tabIndex=0
 control.style.cursor='pointer'
 control.style.textDecoration='underline dotted'
 control.title=say('Compare two unsent amounts in one swap','Comparar dois valores ainda não enviados em um swap')
 control.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();control.click()}}
 control.addEventListener('click',()=>{
  if(!canReview()||$('mergeDraft2312'))return
  const parent=$('deskAmount'),account=$('address')?.textContent,raw=parent.value
  const {buy}=state(),dp=buy?6:18,unit=buy?' USDC':' WHYPE'
  const dialog=document.createElement('dialog')
  dialog.id='mergeDraft2312'
  dialog.style.cssText='max-width:min(25rem,92vw);box-sizing:border-box;background:#101b20;color:#f1f5fb;border:1px solid #445258;border-radius:14px;padding:22px;font:inherit'
  const el=(tag,title,id)=>{
   const v=document.createElement(tag)
   if(id)v.id=id
   v.textContent=title
   dialog.append(v)
   return v
  }
  el('strong',say('Two drafts, one swap','Dois rascunhos, um swap'))
  el('p',say('Unsent amounts only. Never include a pending or uncertain order.','Apenas valores novos. Exclua ordens pendentes ou de entrega incerta.'))
  el('p',say('First budget ','Primeiro limite ')+raw+unit)
  const label=el('label',say('Second budget','Segundo limite')+unit)
  const input=el('input','','secondDraft2312')
  label.htmlFor=input.id
  input.inputMode='decimal'
  input.autocomplete='off'
  input.maxLength=70
  input.style.cssText='display:block;width:100%;box-sizing:border-box;padding:10px;color:inherit;background:transparent;border:1px solid #596872'
  const results=el('p','','draftCost2312')
  results.style.whiteSpace='pre-line'
  results.setAttribute('aria-live','polite')
  el('p',say('Same market snapshot. Quotes may change. Wallet approval gas is separate.','Mesmo quadro de mercado. A cotação pode mudar. Gas da aprovação à parte.'))
  const back=el('button',say('Cancel','Cancelar'))
  const use=el('button',say('Use one amount','Usar valor único'),'useDraft2312')
  for(const button of [back,use]){
   button.type='button'
   button.style.cssText='border:none;border-radius:7px;padding:10px;margin:4px;color:#122225;background:#53e8c4;cursor:pointer'
  }
  const close=()=>dialog.close()
  back.onclick=close
  const parse=s=>{
   if(!/^\d+(?:[.,]\d+)?$/.test(s)||s.length>70||(s.split(/[.,]/)[1]?.length||0)>dp)throw Error('AMOUNT')
   return E.parseUnits(s.replace(',','.'),dp)
  }
  const fmt=n=>E.formatUnits(n,dp)+unit
  function proposal(){
   const p=route.schedule(config),x=state().projection
   if($('netSelect').value!=='mainnet'||$('homeTab').getAttribute('aria-pressed')!=='true'||document.hidden||
     !p||parent.value!==raw||buy!==state().buy||account!==$('address')?.textContent||!canReview()||
     p!==route.schedule(config)||p.until<=Date.now()+1400)throw Error('CONTEXT')
   const price=budget=>estimate({...config,...p},{buy,budget},x)
   const v=combine(parse(raw),parse(input.value),BigInt(p.executorFees[+buy]),buy,price,x.market.cap)
   return {...v,at:p.frame.hash,until:p.until}
  }
  let shown
  function render(){
   shown=null
   use.disabled=true
   if(!input.value){results.textContent='';return}
   try{
    const p=proposal()
    results.textContent=[
     say('Single budget ','Limite único ')+fmt(p.total),
     say('Estimated debit ','Débito estimado ')+fmt(p.estimated),
     say('Estimated output ','Recebimento estimado ')+E.formatUnits(p.output,buy?18:6)+(buy?' WHYPE':' USDC'),
     say('Executor fees ','Tarifas do executor ')+fmt(p.fee*2n)+' → '+fmt(p.fee),
     say('Estimated savings ','Economia estimada ')+fmt(p.saved)
    ].join('\n')
    shown=p
    use.disabled=false
   }catch{results.textContent=say('Check amounts, current quote, savings and market limits.','Confira valores, cotação, economia e limites do mercado.')}
  }
  input.oninput=render
  use.onclick=()=>{
   try{
    const next=proposal()
    if(!shown||Object.keys(next).some(k=>next[k]!==shown[k]))return render()
    close()
    parent.value=E.formatUnits(next.total,dp)
    parent.dispatchEvent(new Event('input',{bubbles:true}))
   }catch{render()}
  }
  const timer=setInterval(()=>{if(shown&&Date.now()+1400>=shown.until)render()},400)
  dialog.onclose=()=>{clearInterval(timer);dialog.remove()}
  document.body.append(dialog)
  render()
  dialog.showModal()
  input.focus()
 })
}
module.exports={combine,attach}
