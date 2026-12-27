'use strict'
// V5 Treasury controls are kept separate. This form only targets the verified
// public controller for its own pool. Pending releases do not build a form.
const E=require('ethers'),M=require('./lp2311-model.cjs'),O=require('./operations.cjs'),L=require('./operation-log.cjs')
const Fees=require('./fees234.cjs'),I=require('./intent239-ui.cjs'),{C,V,check}=M
const fmt=(n,d=18)=>E.formatUnits(n,d).replace(/\.0$/,'')
const amount=(n,k)=>fmt(n,k?6:18)+(k?' USDC':' WHYPE')
const percentage=(n,d)=>d?fmt(n*1000000n/d,4)+'%':'—'
const pair=(b,q)=>amount(b,0)+' + '+amount(q,1)
const $=id=>document.getElementById(id)
const short=a=>a.slice(0,8)+'…'+a.slice(-4)
function el(parent,tag,id,text,cls){
 const node=document.createElement(tag)
 if(id)node.id=id
 if(text)node.textContent=text
 if(cls)node.className=cls
 parent.append(node);return node
}
const button=(parent,id,label,fn,cls)=>{
 const b=el(parent,'button',id,label,cls)
 b.type='button';b.onclick=fn;return b
}
function mount({t,pairs,state,exclusive,after}){
 const manager=$('liquidityManager')
 const section=el(manager,'section','lpPool2311',null,'lp-assets')
 manager.querySelector('.lp-assets').after(section)
 section.hidden=true
 const header=el(section,'div',null,null,'lp-split')
 el(header,'h2',null,t('Public liquidity','Liquidez pública'))
 const badge=el(header,'small','lpLive2311',t('Not deployed','Sem implantação'))
 const tip=el(section,'small','lpState2311')
 tip.setAttribute('role','status')
 const publicOrigin=globalThis.location?.origin==='https://prommx-2311b-preview.julenosinger.workers.dev'?'https://prommx-2311b-preview.julenosinger.workers.dev':'https://prommx-2311a-preview.julenosinger.workers.dev'
 const immediate=C.origin===publicOrigin||globalThis.location?.origin===publicOrigin
 const Direct=require('./direct2311a.cjs')
 const direct=C.active&&C.origin===publicOrigin&&M.enabled()?
  Direct.mount({section,t,state,exclusive,after,pairs}):()=>{}
 if(!M.enabled()){
  tip.textContent=immediate?t('WHYPE / USDC · Separate pool pending deployment. Any compatible wallet will be able to deposit both assets and redeem its share of available assets immediately. No LP margin. The V5 controls manage Treasury reserves only.',
   'WHYPE / USDC · Pool independente ainda sem implantação. Qualquer carteira compatível poderá depositar os dois ativos e resgatar sua parte disponível sem carência ou margem individual. Os controles V5 gerenciam apenas a Treasury.'):t('WHYPE / USDC · Public deposits and withdrawals require a separate verified pool. The V5 controls above manage Treasury reserves only.',
   'WHYPE / USDC · Depósitos e resgates públicos dependem de uma pool separada e verificada. Os controles V5 acima gerenciam apenas as reservas da Treasury.')
  return ()=>{direct();section.hidden=!state().main}
 }
 const rs=M.readers(),pool=el(section,'dl','lpOverview2311',null,'lp-grid')
 const layout=el(section,'div','lpLayout2311',null,'lp-layout'),form=el(layout,'div'),detail=el(layout,'div')
 const actions=el(form,'div',null,null,'lp-buttons')
 const add=button(actions,'lpJoin2311',t('Add liquidity','Adicionar liquidez'),()=>switchMode('join'))
 const remove=button(actions,'lpExit2311',t('Remove liquidity','Retirar liquidez'),()=>switchMode('exit'))
 const dual=el(form,'div','lpPair2311')
 const fields=Array.from($('capitalPair').querySelectorAll('.capital-token'),(old,k)=>{
  if(k)el(dual,'span',null,'+','capital-plus')
  const token=el(dual,'div',null,null,'capital-token'),top=el(token,'div',null,null,'capital-top')
  const label=old.querySelector('label').cloneNode(true)
  label.htmlFor='lpInput2311'+k;top.append(label)
  const input=el(top,'input',label.htmlFor)
  input.inputMode='decimal';input.placeholder='0.00';input.autocomplete='off'
  const foot=el(token,'div',null,null,'capital-bottom'),usd=el(foot,'small'),balance=el(foot,'small')
  const max=button(foot,'lpMax2311'+k,'MAX',()=>fillMax())
  max.setAttribute('aria-label',k?'MAX USDC':'MAX WHYPE')
  input.oninput=()=>{lead=k;limit='';render()}
  return {input,balance,usd,max}
 })
 const picks=el(form,'div','lpPercent2311',null,'lp-buttons')
 const percents=[25,50,75,100].map(n=>button(picks,'lpPct2311'+n,n+'%',()=>{percent=n;render()}))
 el(form,'dl','lpBounds2311')
 const note=el(form,'p','lpHint2311')
 note.setAttribute('role','status')
 const send=button(form,'lpReview2311','',()=>review().catch(error),'primary')
 el(detail,'h3',null,t('My position','Minha posição'))
 el(detail,'dl','lpMy2311')
 el(detail,'small',null,immediate?t('Non-transferable shares. No waiting period or individual margin. Withdraw any available share without third-party signatures. Each exit pays all earned USDC fees. Swaps change the asset mix.',
 'Cotas intransferíveis, sem carência ou margem individual. Resgate sua parte disponível sem assinatura de terceiros. Cada resgate paga todas as taxas acumuladas em USDC. Swaps alteram a composição dos ativos.'):t('Non-transferable shares. Every deposit restarts a one-hour hold for your entire position. An exit pays all earned USDC fees. Asset amounts can change after swaps.',
 'Cotas intransferíveis. Cada aporte reinicia a espera de uma hora para toda a posição. Qualquer resgate paga todas as taxas acumuladas em USDC. Os valores podem mudar com os swaps.'))
 const controls=el(section,'div',null,null,'lp-buttons')
 button(controls,'lpRefresh2311',t('Refresh','Atualizar'),()=>refresh())
 button(controls,'lpHistory2311',t('Activity','Atividade'),()=>$('eventsTab').click())
 const recover=button(controls,'lpRecover2311',t('Recover by hash','Recuperar pelo hash'),()=>recoverHash().catch(error))
 const activity=el($('activityFeed'),'div','lpActivity2311')
 $('manualHistory').after(activity)
 activity.hidden=true
 let owner=null,scope='',epoch=0,model=null,lead=0,mode='join',percent=25,limit='',busy=false,polling=false,last=0,cycle=0
 const j=()=>M.journal(localStorage,C,owner)
 const pending=()=>{try{return owner&&j().pending()}catch{return true}}
 const price=n=>{
  const x=state().view
  return x?.chain===99901&&x.freshInfo&&x.mark>0n&&Date.now()-x.stamp<30000?n*x.mark/10n**30n:null
 }
 const usd=n=>n==null?'—':'≈ $'+fmt(n,6)
 const positionValue=(a,b)=>{const base=price(a);return base===null?'—':usd(base+b)}
 function error(e){
  tip.textContent=+e?.code===4001?t('Rejected by wallet','Recusado pela carteira'):
   t('Verification stopped. ','Verificação interrompida. ')+(/^[A-Z_]{3,35}$/.test(e.message)?e.message:t('Check account, fees and receipts before continuing.','Confira conta, taxas e recibos antes de continuar.'))
 }
 function clear(){fields.forEach(f=>{f.input.value=''});limit='';lead=0;percent=25}
 function switchMode(k){if(!busy){mode=k;clear();render()}}
 function fillMax(){
  try{
   const v=M.maximum(model)
   lead=v.limiting==='WHYPE'?0:1
   limit=v.limiting+t(' limits this deposit. ',' limita este aporte. ')
   fields[lead].input.value=fmt(lead?v.amount1:v.amount0,lead?6:18);render()
  }catch{clear();render();note.textContent=t('No valid bilateral MAX.','Sem MAX bilateral válido.')}
 }
 function selected(){
  if(mode==='exit')return M.exit(model,percent)
  return M.input(model,lead,O.amount(fields[lead].input.value,lead?6:18))
 }
 function bounds(s,v){
  const join=v.kind==='join',b=v.amount0,q=v.amount1
  const supply=join?s.supply+v.shares:s.supply-v.shares
  const shares=join?s.user.shares+v.shares:s.user.shares-v.shares
  return {
   [join?t('Exact debit','Débito exato'):t('Minimum principal','Principal mínimo')]:pair(b,q),
   [join?t('Minimum shares','Cotas mínimas'):t('Shares burned','Cotas resgatadas')]:fmt(v.shares),
   ...(!join?{[t('Fees paid to you','Taxas recebidas')]:amount(v.fee,1)}:{}),
   [t('Estimated value','Valor estimado')]:positionValue(b,q+v.fee),
   [t('Share after','Participação após')]:supply?percentage(shares,supply):'0%'
  }
 }
 function render(){
  const s=model,a=!!owner,join=mode==='join'
  add.setAttribute('aria-pressed',String(join));remove.setAttribute('aria-pressed',String(!join))
  dual.hidden=!join;picks.hidden=join
  percents.forEach((b,i)=>{b.setAttribute('aria-pressed',String(percent===(i+1)*25));b.disabled=busy})
  add.disabled=remove.disabled=busy
  const p=pending()
  recover.hidden=!p||!!p.hash||p===true
  recover.disabled=busy
  send.disabled=true
  send.textContent=t('Review','Revisar')
  pairs('lpBounds2311',{})
  note.textContent=''
  for(const [k,f] of fields.entries()){
   f.max.disabled=!a||!s||busy;f.input.disabled=busy||!s
   f.balance.textContent=t('Balance ','Saldo ')+(s?.wallet?fmt(s.wallet[k],k?6:18):'—')
   f.usd.textContent='—'
  }
  if(!s){
   pairs('lpOverview2311',{});pairs('lpMy2311',{})
   badge.textContent=t('Waiting for verification','Aguardando verificação')
   return
  }
  const u=s.user
  badge.textContent='WHYPE / USDC · #'+BigInt(s.tag)
  pairs('lpOverview2311',{
   [t('Participant reserves','Reservas dos participantes')]:pair(s.b,s.q),
   [t('Estimated value','Valor estimado')]:positionValue(s.b,s.q),
   [t('Providers','Provedores')]:s.providers,
   [t('Free inventory before swap checks','Reservas livres antes das verificações de swap')]:s.paused?t('Paused','Pausada'):pair(...s.free),
   [t('Withdrawal pool before position limits','Pool para resgate antes dos limites da posição')]:s.canExit?pair(s.b,s.q):'—',
   [t('Risk mandate','Mandato de risco')]:t('Observation only · no automatic hedge','Só observação · sem hedge automático'),
   ...(C.priceCeiling&&!s.supply?{[t('Opening price','Preço de abertura')]:s.bootstrapPrice?
    amount(s.bootstrapPrice,1)+' · '+new Date(Number(s.validThrough)*1000).toISOString():t('Fresh proofs required','Exige novas provas')}:{}),
   [t('Trading','Negociação')]:t('Subject to proof and risk limits','Sujeita a provas e limites de risco'),
   [t('Total shares','Cotas totais')]:fmt(s.supply),
   [t('Pool fees accrued','Taxas da pool acumuladas')]:amount(s.totalFees,1),
   [t('Unpaid pool fees','Taxas pendentes')]:amount(s.fees,1)
  })
  pairs('lpMy2311',!a?{}:{
   [t('Account','Carteira')]:short(owner),
   [t('Shares','Cotas')]:fmt(u.shares),
   [t('Participation','Participação')]:percentage(u.shares,s.supply),
   [t('Deposited','Depositado')]:pair(u.deposited0,u.deposited1),
   [t('Withdrawn','Resgatado')]:pair(u.withdrawn0,u.withdrawn1),
   [t('Principal now','Principal atual')]:pair(u.assets0,u.assets1),
   [t('Fees earned','Taxas acumuladas')]:amount(u.earned+u.claimed,1),
   [t('Fees received','Taxas recebidas')]:amount(u.claimed,1),
   [t('Fees due','Taxas a receber')]:amount(u.earned,1),
   [t('Estimated total','Total estimado')]:positionValue(u.assets0,u.assets1+u.earned),
   [t('Redeemable','Resgatável')]:s.canExit&&s.time>=u.unlockedAt?pair(u.assets0,u.assets1+u.earned):s.time<u.unlockedAt?
    new Date(Number(u.unlockedAt)*1000).toISOString():t('Unavailable','Indisponível')
  })
  if(!a)note.textContent=t('Connect a wallet to review.','Conecte uma carteira para revisar.')
  if(join&&!fields[lead].input.value){fields[1-lead].input.value='';return}
  try{
   const v=selected()
   if(join){
    fields[1-lead].input.value=lead?fmt(v.amount0):fmt(v.amount1,6)
    fields[0].usd.textContent=usd(price(v.amount0));fields[1].usd.textContent=usd(v.amount1)
   }
   pairs('lpBounds2311',bounds(s,v))
   if(!a)return
   const transaction=M.plan(s,v,s.time+120n)
   note.textContent=limit+(p?t('Check the pending receipt in Activity.','Confira o recibo pendente em Atividade.'):t('Gas calculated in review.','Gas estimado na revisão.'))
   send.disabled=busy||!!p||state().busy||!navigator.locks||Date.now()-Number(s.time)*1000>=15000
   send.textContent=transaction.name==='approve'?(transaction.args[1]?t('Review approval','Revisar aprovação'):t('Review allowance reset','Revisar redefinição'))+' · '+(transaction.asset?'USDC':'WHYPE'):
    join?t('Review atomic deposit','Revisar depósito atômico'):t('Review withdrawal','Revisar resgate')
  }catch(e){
   if(join&&!$('lpBounds2311').childElementCount)fields[1-lead].input.value=''
   const reasons={BALANCE:t('Insufficient balance.','Saldo insuficiente.'),LOCKED:immediate?t('Assets unavailable for a safe withdrawal.','Ativos indisponíveis para um resgate seguro.'):t('Withdrawal unavailable or still locked.','Resgate indisponível ou bloqueado.'),
    JOIN_UNAVAILABLE:t('Pool unavailable for new deposits.','Pool indisponível para novos depósitos.'),CAPACITY:t('Above capacity.','Acima da capacidade.'),
    POSITION:t('No shares available.','Sem cotas disponíveis.')}
   note.textContent=reasons[e.message]||t('Check amount, minimum and precision.','Confira valor, mínimo e precisão.')
  }
 }
 const verified=new Map()
 function history(){
  activity.replaceChildren()
  if(!owner||state().tab!=='eventsTab'){activity.hidden=true;return}
  const rows=j().rows()
  activity.hidden=false
  el(activity,'h3',null,t('Public pool · this device','Pool pública · este dispositivo')+' · '+short(owner))
  for(const row of rows){
   const line=el(activity,'div')
   const data=verified.get(row.hash)
   const status=!row.hash?t('Recover by hash','Recuperar pelo hash'):!data?.included?t('Pending verification','Aguardando verificação'):
    data.reverted?t('Reverted','Revertida'):data.finalized?t('Finalized','Finalizada'):t('Included','Incluída')
   const details=[]
   if(data?.event){
    const x=data.event
    if(row.kind==='approve')details.push(amount(BigInt(x.amount),V.tokens.indexOf(x.token)))
    else details.push(pair(BigInt(x.amount0),BigInt(x.amount1)),fmt(BigInt(x.shares))+t(' shares',' cotas'),t('Fees ','Taxas ')+amount(BigInt(x.fee),1))
   }
   if(data?.included)details.push('#'+BigInt(data.block),new Date(data.time).toISOString())
   if(data?.gas){
    const g=data.gas
    details.push(t('Gas estimated / used / signed limit ','Gas estimado / consumido / limite assinado ')+[g.estimated,g.gasUsed,g.gasLimit].join(' / '),
     t('Effective price ','Preço efetivo ')+fmt(g.effectiveWei,9)+' gwei',
     t('Signed price cap ','Preço máximo assinado ')+fmt(g.capWei,9)+' gwei',
     t('Reviewed ceiling ','Teto revisado ')+Fees.asHype(g.reviewed),
     t('Requested ceiling ','Teto solicitado ')+Fees.asHype(g.ceiling),
     t('Estimate ','Estimativa ')+Fees.asHype(g.projected),
     t('Gas paid ','Gas pago ')+Fees.asHype(g.chargedWei),
     t('Difference ','Diferença ')+Fees.asHype(g.deltaWei))
    if(g.deviation)details.push(t('Signed fees exceed requested limits. Check the wallet.','Taxas assinadas acima dos limites solicitados. Confira a carteira.'))
   }else if(data?.included)details.push(t('Gas cost unverified','Custo de gas sem comprovação'))
   const label={join:t('Deposit','Depósito'),exit:t('Withdrawal','Retirada'),approve:t('Approval','Aprovação')}[row.kind]
   el(line,'span',null,[label,status,...details].join(' · '))
   if(row.hash){
    const a=el(line,'a',null,short(row.hash)+' ↗')
    a.href='https://elysium.kinetiq.xyz/tx/'+row.hash;a.target='_blank';a.rel='noopener noreferrer'
   }
  }
  const all=el(activity,'a',null,t('Controller events on explorer ↗','Eventos do contrato no explorador ↗'))
  all.href='https://elysium.kinetiq.xyz/address/'+C.controller;all.target='_blank';all.rel='noopener noreferrer'
 }
 async function reconcile(id){
  if(!owner||!navigator.locks)return
  const store=j(),rows=store.rows().filter(r=>r.hash&&!verified.get(r.hash)?.finalized)
  if(!rows.length)return
  const row=rows.find(r=>!r.included)||rows[cycle++%rows.length]
  const data=await M.receipt(rs,row)
  if(epoch!==id)return
  await navigator.locks.request(I.key(V,owner),{ifAvailable:true},async current=>{
   if(!current||id!==epoch||busy)return
   check(store.rows().some(r=>r.hash===data.hash&&r.nonce===data.nonce),'HISTORY')
   verified.set(row.hash,data)
   store.save(data)
   if(data.included&&!row.included){
    if(!data.reverted&&row.kind!=='approve')clear()
    await after()
   }
  })
 }
 async function refresh(){
  const st=state()
  if(!st.main||!['readTab','eventsTab'].includes(st.tab)||document.hidden||busy||polling)return
  const id=epoch
  polling=true
  try{
   await reconcile(id)
   if(id!==epoch||busy)return
   history()
   if(st.tab!=='readTab')return
   const s=await M.snapshot(rs,owner)
   if(id!==epoch||busy)return
   const changed=model&&s.version!==model.version
   model=s
   tip.textContent=changed?t('Reserves changed. Check the revised amounts.','As reservas mudaram. Confira os valores atualizados.'):
    t('Separate pool · no Treasury principal. USD estimates assume 1 USDC ≈ $1.','Pool separada · sem principal da Treasury. Estimativas em USD consideram 1 USDC ≈ US$ 1.')
  }catch(e){if(epoch===id&&!busy){model=null;error(e)}}
  finally{if(epoch===id){polling=false;last=Date.now();render()}}
 }
 async function recoverHash(){
  if(busy||!owner||!navigator.locks||$('txReview').open)return
  const store=j(),row=store.pending(),id=epoch
  check(row&&!row.hash,'HISTORY')
  const hash=await TxReview.ask({title:t('Recover by hash','Recuperar pelo hash'),input:true,rows:{Wallet:owner,Contract:row.tx.to,Nonce:row.nonce},
   label:t('Check transaction','Verificar transação'),valid:()=>id===epoch})
  if(!hash)return
  try{
   await navigator.locks.request(I.key(V,owner),{ifAvailable:true},async l=>{
    check(l&&id===epoch&&store.pending()?.nonce===row.nonce,'CHANGED')
    const data=await M.receipt(rs,row,hash)
    check(id===epoch&&store.pending()?.nonce===row.nonce,'CHANGED')
    // For a missing hash, receipt() requires both RPCs to return the exact
    // original transaction. Save its identity even before inclusion.
    store.save(data);verified.set(hash,data)
    if(data.included&&!data.reverted&&row.kind!=='approve')clear()
    TxReview.finish(data.included?t('Inclusion verified','Inclusão verificada'):
     t('Hash verified. Tracking inclusion in Activity.','Hash verificado. Acompanhe a inclusão em Atividade.'))
    if(data.included)await after()
    await refresh()
   })
  }catch(e){TxReview.failure(e)}
 }
 async function review(){
  const before=state()
  if(busy||!model||!owner||send.disabled||$('txReview').open)return
  const v=selected(),version=model.version,id=epoch,wallet=window.ethereum,account=owner,store=j()
  const deadline=BigInt(Math.floor(Date.now()/1000)+180)
  const valid=()=>id===epoch&&account===owner&&state().main&&state().tab==='readTab'&&wallet===window.ethereum&&
   state().account===account&&M.enabled()&&Date.now()<Number(deadline)*1000-20000&&
   (v.kind!=='join'||!C.priceCeiling||!!model?.supply||Date.now()+1500<Number(model?.validThrough)*1000)
  const manual=L.journal(localStorage,99901,account),key=I.key(V,account)
  const guard=()=>{
   check(valid()&&!store.pending()&&(!C.active||!Direct.pending(account))&&!manual.pending()&&!JSON.parse(localStorage.getItem(key)||'[]').some(x=>I.pending(x)&&!['APPROVAL_INCLUDED','INCLUDED'].includes(x.stage)),'PENDING')
  }
  if(!before.main||!wallet?.request||!navigator.locks)return
  const run=async()=>{
   guard()
   const initial=M.plan(model,v,deadline)
   const prepare=async()=>{
    const s=await M.snapshot(rs,account)
    check(valid()&&s.version===version,'CHANGED')
    const p=M.plan(s,v,deadline)
    check(p.tx.to===initial.tx.to&&p.tx.data===initial.tx.data,'CHANGED')
    const [sim]=await Promise.all([M.simulate(rs,s,p),M.preview(rs,s,v)])
    return sim
   }
   const p=await prepare()
   guard()
   const ok=await TxReview.ask({title:p.name==='approve'?t('Review token approval','Revisar aprovação'):
    p.name==='join'?t('Review atomic deposit','Revisar depósito atômico'):t('Review withdrawal','Revisar resgate'),prepared:true,
    rows:{[t('Network','Rede')]:'Elysium · 99901',[t('Wallet','Carteira')]:account,[t('Controller','Controlador')]:C.controller,
     [t('Destination','Destino')]:p.tx.to,...(p.name==='approve'?{[t('Allowance','Aprovação')]:amount(p.args[1],p.asset)}:{}),
     ...bounds(model,v),
     [t('Fee model','Modelo de taxa')]:p.fees.model,
     [t('Gas estimate / limit','Estimativa / limite de gas')]:p.fees.estimated+' / '+p.fees.quote.limit,
     [t('Gas price / cap','Preço / teto de gas')]:fmt(p.fees.priceWei,9)+' / '+fmt(p.fees.priceCap,9)+' gwei',
     ...(!p.fees.quote.legacy?{[t('Priority cap','Teto de prioridade')]:fmt(p.fees.quote.priority,9)+' gwei'}:{}),
     [t('Estimated network fee','Taxa estimada de rede')]:Fees.asHype(p.fees.expectedWei),
     [t('Maximum network fee','Taxa máxima de rede')]:Fees.asHype(p.fees.worstWei),
     [t('Estimate block','Bloco da estimativa')]:'#'+p.fees.quote.block,
     [t('Wallet','Carteira')+' · '+t('gas limits','limites de gas')]:t('Reject increases in the extension. You pay actual gas even on revert.','Recuse aumentos na extensão. O gas consumido é cobrado mesmo em reversão.'),
     Nonce:p.nonce,
     ...(p.name!=='approve'?{[t('Deadline','Prazo')]:new Date(Number(deadline)*1000).toISOString()}:{})},
    notice:p.name==='approve'?t('This approval does not deposit funds and does not expire. Check the receipt before continuing.','A aprovação não deposita ativos e não expira. Confira o recibo antes de continuar.'):
     p.name==='join'&&immediate?t('Both assets enter together. You earn fees from this deposit onward and can redeem available assets immediately.','Os dois ativos entram juntos. As cotas recebem as taxas geradas a partir do depósito. Resgate imediato dos ativos disponíveis.'):
     p.name==='join'?t('One atomic transaction. All your shares will be locked for one hour.','Uma transação atômica. Todas as suas cotas ficam bloqueadas por uma hora.'):
      t('The fee credit is paid in full.','O crédito de taxas será pago integralmente.'),
    data:p.tx,visual:true,valid,expires:Number(deadline)*1000-20000})
   if(!ok)return
   const [q,accounts,chain]=await Promise.all([prepare(),wallet.request({method:'eth_accounts'}),wallet.request({method:'eth_chainId'})])
   check(BigInt(chain)===99901n&&E.getAddress(accounts?.[0])===owner,'CHANGED')
   guard()
   const hash=await M.submit({wallet,valid,j:store,review:p,p:q,handoff:TxReview.handoff})
   TxReview.finish(t('Submitted · check Activity for inclusion. ','Enviada · confira a inclusão em Atividade. ')+hash)
  }
  await exclusive(async()=>{
   busy=true;render()
   try{
    TxReview.start(t('Verifying public pool','Verificando a pool pública'))
    await navigator.locks.request(key,{ifAvailable:true},async l=>{
     check(l,'PENDING')
     await navigator.locks.request(manual.key,{ifAvailable:true},async m=>{check(m,'PENDING');await run()})
    })
   }catch(e){
    const why={GAS_REVIEW:t('Network fees changed. Check the new limits before signing.','As taxas de rede mudaram. Confira os novos limites antes de assinar.'),
     GAS_BALANCE:t('Insufficient HYPE for the maximum network fee.','Saldo HYPE insuficiente para a taxa máxima de rede.'),
     GAS_BLOCK:t('Fee block changed. Refresh before reviewing.','Bloco de taxas mudou. Atualize antes de revisar.')}
    TxReview.failure(Object.hasOwn(why,e.message)?Error(why[e.message]):e)
   }
   finally{busy=false;last=0}
  })
  await refresh()
 }
 function sync(){
  direct()
  const s=state(),next=s.main?[s.account,s.tab].join('/'):''
  section.hidden=!s.main
  if(next!==scope){
   epoch++;scope=next;owner=s.main?s.account:null;model=null;verified.clear();last=0;polling=false;clear()
   activity.hidden=true;activity.replaceChildren()
   tip.textContent=''
   render()
   if(s.main)refresh()
  }
 }
 setInterval(()=>{if(state().main&&!document.hidden){
  if(Date.now()-last>(pending()?3000:10000))refresh()
  if(model&&Date.now()-Number(model.time)*1000>15000)send.disabled=true
 }},1800)
 window.addEventListener('storage',()=>{last=0})
 return sync
}
module.exports={mount}
