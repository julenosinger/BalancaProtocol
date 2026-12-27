'use strict'
const O=require('./operations.cjs'),P=require('./paired2310.cjs')
const $=id=>document.getElementById(id)
const name=k=>k==='base'?'Base':'Quote'
const el=(k,a='')=>k==='base'&&!a?$('lpAmount'):$('capital'+name(k)+a)
const fields=['base','quote']
const label=(k,n)=>P.fmt(k,n)+' '+P.token[k]
function mount({state,calculate,put,pairs,t}){
 let lead='base',lastKey='',limited='',ticket,first,values,job,locked,finished=false
 const active=()=>{const {main,action}=state();return main&&action==='deposit'&&$('lpMethod').value==='dual'}
 const side=()=>first?'quote':'base'
 function reset(){
  lead='base';lastKey=limited='';first=ticket=values=job=locked=null;finished=false
  for(const k of fields)el(k).value=''
  toggle(false)
 }
 function toggle(show){
  const base=el('base')
  if(show&&base.parentNode!==$('capitalBaseSlot')){
   $('capitalBaseSlot').append(base)
   base.setAttribute('aria-describedby','capitalBaseBalance capitalHint')
  }else if(!show&&base.parentNode===$('capitalBaseSlot')){
   $('lpMax').before(base)
   base.readOnly=false
   base.removeAttribute('aria-describedby')
  }
  $('capitalPair').hidden=!show
  $('capitalSingle').hidden=show
  $('lpForm').toggleAttribute('data-pair',show)
  for(const id of ['lpMethod','lpRemove','lpAdd','lpClose'])$(id).disabled=!!(show&&(state().busy||ticket))
 }
 for(const k of fields){
  el(k).oninput=()=>{
   if(!active()){if(k==='base')calculate();return}
   if(first||ticket||state().busy)return
   lead=k;limited='';finished=false;calculate()
  }
  el(k,'Max').onclick=()=>{
   const {s,wallets,busy}=state()
   if(!active()||busy||first||ticket||!P.valid(s)||!wallets)return
   if(!s.base.reserves||!s.quote.reserves)return
   const m=P.maximum(s,wallets)
   lead=m.limiting
   for(const a of fields)el(a).value=m[a]?P.fmt(a,m[a]):''
   limited=P.token[lead]+(m.capped?t(' · reserve limit',' · limite da reserva'):t(' · wallet limit',' · limite da carteira'))
   finished=false;calculate()
  }
 }
 function draw(obs){
  const on=active();toggle(on)
  if(!on)return false
  const {s,wallets:w,snap,from,busy,checking,pending}=state()
  const pool=from?s:snap
  const ready=P.valid(pool)&&(!first||s?.b?.height>=Number(first.block)),ratio=ready&&!!pool.base.reserves&&!!pool.quote.reserves
  const k=side(),b=$('lpSubmit'),p=$('capitalHint')
  $('lpToken').value=k
  b.disabled=true
  put('lpSubmit',t('Review deposit','Revisar depósito')+' · '+P.token[k])
  put('lpTitle',t('Add Liquidity','Adicionar liquidez'))
  put('lpMethodNote',t('Treasury only. Two separate deposits. The first stands if the second is cancelled.',
    'Somente Treasury. Dois depósitos separados. O primeiro continua válido se o segundo for cancelado.'))
  const blocked=!!(first||ticket||busy)
  for(const a of fields){
   el(a).readOnly=blocked
   el(a,'Max').disabled=blocked||!ratio||!w||checking||!s
   el(a,'Balance').textContent=t('Balance ','Saldo ')+(w?P.fmt(a,w[a].balance):'—')
   el(a,'Usd').textContent='—'
  }
  const changed=ready&&lastKey&&lastKey!==P.key(pool)
  if(ready)lastKey=P.key(pool)
  if(changed&&!blocked)limited=''
  const val=Object.fromEntries(fields.map(a=>[a,el(a).value.trim()]))
  if(!blocked)values=null
  const errors={
   AMOUNT:t('Use a positive amount with up to 18 WHYPE or 6 USDC decimals.','Use um valor positivo com até 18 casas para WHYPE ou 6 para USDC.'),
   STALE:t('Waiting for fresh on-chain reserves…','Aguardando reservas atualizadas…'),
   WALLET:t('Checking wallet balances and allowances…','Verificando saldos e autorizações…'),
   SCOPE:t('Verify the account, contracts and network.','Confira a conta, os contratos e a rede.'),
   TREASURY:t('Only the V5 Treasury can deposit.','Só a Treasury do V5 pode depositar.'),
   PAUSED:t('Market paused.','Mercado pausado.'),
   DEFICIT:t('Reserve deficit.','Déficit na reserva.'),
   WHYPE:t('Insufficient WHYPE. Wrap separately if needed.','WHYPE insuficiente. Converta HYPE separadamente se necessário.'),
   USDC:t('Insufficient USDC.','USDC insuficiente.'),
   LIMIT:t('Reserve or inventory limit.','Limite de reserva ou de estoque.')
  }
  let reason=ready?'':'STALE'
  if(!blocked){
   if(ratio||!ready)el(P.other(lead)).value=''
   if(ready&&(ratio?val[lead]:val.base&&val.quote)){
    try{
     values=P.quote(pool,val,lead)
     if(ratio)el(P.other(lead)).value=P.fmt(P.other(lead),values[P.other(lead)])
    }catch(e){reason=e.message==='LIMIT'?'LIMIT':'AMOUNT'}
   }
  }
  if(!reason&&values&&from)reason=P.problem(s,w,from,values,first?2:1)
  if(!reason&&from&&s&&from!==s.treasury)reason='TREASURY'
  const approx=n=>n===0n?'< $0.000001':'≈ $'+P.fmt('quote',n)
  const usd=values&&obs.price>0n?values.base*obs.price/10n**30n:null
  if(values){
   if(usd!=null)el('base','Usd').textContent=approx(usd)
   el('quote','Usd').textContent=approx(values.quote)
  }
  const r=ratio?pool.quote.reserves*10n**18n/pool.base.reserves:0n
  put('capitalSummary',!ready?'':(ratio?
   t('Suggested reserve ratio','Proporção sugerida das reservas')+' · 1 WHYPE ≈ '+(r?P.fmt('quote',r):'<0.000001')+' USDC':
   t('No two-sided reserve ratio. Enter both amounts independently.','Sem proporção bilateral. Informe os dois valores separadamente.')))
  p.dataset.issue=String(!!reason&&reason!=='WALLET'&&reason!=='STALE')
  const stage=t('WHYPE included. Review USDC separately.','WHYPE incluído. Revise USDC separadamente.')
  p.textContent=[first?stage:'',ticket?t('Pending · check Activity','Pendente · confira Activity'):'',
   limited,reason?errors[reason]:'',finished?t('Both deposits included. Check finality in Activity.','Dois depósitos incluídos. Confira a finalidade em Activity.'):''].filter(Boolean).join(' · ')
  const details={
   WHYPE:ready?label('base',pool.base.reserves):'—',USDC:ready?label('quote',pool.quote.reserves):'—',
   [t('Market reference','Referência de mercado')]:obs.price>0n?O.fmt(obs.price)+' USDC / WHYPE':'—',
   [t('Total at reference','Total pela referência')]:usd!=null?approx(usd+values.quote):'—',
   [t('Deposit fee','Taxa de depósito')]:t('None · gas per transaction','Sem taxa · gas por transação'),
   [t('Position','Posição')]:t('Treasury reserves · no LP tokens','Reservas da Treasury · sem tokens LP')
  }
  if(w&&values)for(const a of fields)details[t('Allowance','Autorização')+' '+P.token[a]]=a==='base'&&first?t('Included','Incluído'):
    w[a].allowance>=values[a]?t('Sufficient','Suficiente'):t('Required','Necessária')
  pairs('lpEstimate',details)
  const show=!!(ready&&values&&!['LIMIT','DEFICIT'].includes(reason))
  $('lpProjected').hidden=!show
  if(show){
   put('lpAfterTitle',t('After both deposits','Após os dois depósitos'))
   pairs('lpFuture',{WHYPE:label('base',pool.base.reserves+(first?0n:values.base)),USDC:label('quote',pool.quote.reserves+values.quote)})
   put('lpBasis',t('Indicative · block ','Estimativa · bloco ')+(pool.b?.height??pool.height)+t(' · USD assumes 1 USDC ≈ $1',' · USD considera 1 USDC ≈ US$ 1'))
  }
  $('lpWrapPanel').hidden=!!(first||ticket||!from||!s?.plan)
  put('lpNative',s?.native!=null?t('Balance ','Saldo ')+O.fmt(s.native)+' HYPE':'—')
  $('lpWrap').disabled=busy||checking||$('lpWrapPanel').hidden
  $('lpUnwrap').disabled=$('lpWrap').disabled||!w?.base.balance
  put('lpRate',obs.price>0n?O.fmt(obs.price)+' USDC / WHYPE · '+obs.source:'—')
  put('lpHint',!from?t('Connect the Treasury wallet to deposit.','Conecte a Treasury para depositar.'):
   pending?t('Resolve the pending transaction in Activity.','Confira a transação pendente em Activity.'):
   !values?t('Edit either amount to calculate its pair.','Edite qualquer valor para calcular o par.'):
   t('Separate wallet confirmation and gas check per step.','Confirmação e gas separados em cada etapa.'))
  if(reason||!from||!values||checking||busy||ticket||pending)return true
  b.disabled=false
  const v=w[k]
  if(v.allowance<values[k])put('lpSubmit',(v.allowance?t('Review allowance reset','Revisar redefinição'):t('Approve exact amount','Autorizar valor exato'))+' · '+P.token[k])
  else put('lpSubmit',(first?'2/2':'1/2')+' · '+t('Review deposit','Revisar depósito')+' · '+P.token[k])
  return true
 }
 function start(){
  const {s,wallets,from,busy,pending}=state()
  if(!active()||!values||ticket||busy||pending||$('lpSubmit').disabled)return
  const step=first?2:1,k=side()
  if(P.problem(s,wallets,from,values,step))return
  locked=values
  job={first,values:locked,reserves:P.key(s),step,side:k,from,amm:s.a.address,asset:s[k].token}
  return job
 }
 function sent(row,request){
  if(request!==job||!request||row?.kind!=='deposit'||row.chain!==99901||row.tx.from!==request.from||row.amm!==request.amm)return
  ticket={...job,nonce:row.nonce,hash:row.hash,data:row.tx.data,qty:job.values[job.side]}
 }
 function reject(request){
  if(job===request&&!ticket?.hash)ticket=null
 }
 function lost(row){
  if(row.hash&&row.hash===first?.hash){reset();$('lpToken').value='base';$('lpAmount').value=''}
 }
 function included(row){
  if(!active()||!ticket||row.nonce!==ticket.nonce||ticket.hash&&row.hash!==ticket.hash)return false
  if(!ticket.hash&&row.tx?.data===ticket.data&&row.tx.from===ticket.from&&row.amm===ticket.amm)ticket.hash=row.hash
  if(row.included&&row.reverted){ticket=null;return false}
  if(!P.receiptMatches(row,ticket))return false
  if(ticket.step===1){first=row;values=ticket.values;limited=''}
  else{reset();finished=true}
  ticket=null
  $('lpToken').value=side()
  return true
 }
 return {draw,active,reset,side,start,sent,included,reject,lost,current:req=>req===job&&active(),focus:()=>el('base').focus()}
}
module.exports={mount}
