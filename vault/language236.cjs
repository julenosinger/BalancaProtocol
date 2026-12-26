'use strict'
// Opt-in Portuguese public labels. Keep transaction payloads, numbers,
// identities, token symbols and wallet-provided strings verbatim.
const pt={
 'Quote breakdown':'Detalhes da cotação','Slip / impact':'Deslizamento / impacto','Check V5 quote':'Conferir cotação V5',
 'Indicative · L2 + fee · Check V5 quote':'Indicativa · Livro + taxa · Conferir cotação V5',
 'Review with fresh proofs':'Revisar com novas provas',
 'Review requested · completing the current V5 quote…':'Revisão solicitada · concluindo a cotação V5…',
 'Collecting four independent V5 proofs and checking the current reserves…':'Coletando quatro provas V5 e verificando as reservas…',
 'Checking the V5 release, network, reserves and risk limits…':'Verificando a V5, a rede, as reservas e os limites de risco…',
 'Verifying signatures, balance and exact token allowance…':'Verificando assinaturas, saldo e autorização do token…',
 'Simulating swapAtomic and checking current gas…':'Simulando swapAtomic e verificando o gas atual…',
 'Proof expired · review to obtain fresh evidence':'Prova expirada · revise para renovar os dados',
 'No transaction sent. Live estimates are indicative.':'Nenhuma transação enviada. Os valores ao vivo são estimativas.',
 'Connect a wallet for a trader-bound V5 quote. No token approval or signature requested.':'Conecte a carteira para uma cotação V5 vinculada à sua conta. Nenhuma autorização ou assinatura solicitada.',
 'Order book expired · refreshing':'Livro de ofertas expirado · atualizando',
 'Price snapshot expired · refreshing':'Preço expirado · atualizando',
 'Hedge Margin Management':'Gestão de margem de hedge','Add Hedge Margin':'Adicionar margem de hedge',
 'Refresh Margin':'Atualizar margem','View Hedge Account':'Ver conta de hedge','View Funding History':'Ver histórico da margem',
 'Available Margin':'Margem disponível','Total Equity':'Patrimônio total','Used Margin':'Margem usada','Hedge Position':'Posição de hedge',
 'Maintenance Margin':'Margem de manutenção','Minimum Margin':'Margem mínima','Margin Deficit':'Déficit de margem',
 'Funding Status':'Estado do aporte','Liquidation Risk':'Risco de liquidação','Account Status':'Estado da conta',
 'Last Reconciliation':'Última reconciliação','Review Margin Deposit':'Revisar depósito de margem',
 'Verify account control':'Verificar controle da conta','Check transfer':'Verificar transferência',
 'Not registered':'Sem registro','No open position':'Sem posição aberta','Manual funding':'Aporte manual',
 'Account not registered. Verify the dedicated account on Hyperliquid before funding.':'Conta sem registro. Verifique a conta dedicada na Hyperliquid antes do aporte.',
 'Review USDC approval':'Revisar aprovação de USDC','Source wallet':'Carteira de origem','Dedicated account':'Conta dedicada',
 'Source block':'Bloco de origem','Current Perps margin':'Margem atual em Perps',
 'Projected free margin':'Margem livre projetada','Account mode':'Modo da conta','Transfer fee':'Taxa de transferência',
 'Margin deficit':'Déficit de margem','Operator agent':'Agente do Operator','Account not registered':'Conta sem registro',
 'Hyperliquid · external account portal ↗':'Hyperliquid · portal externo da conta ↗',
 'No authorized source':'Nenhuma carteira autorizada','Separate capital · not pool income':'Capital separado da receita da pool',
 'Connect the dedicated account to verify control before using Treasury funds.':'Conecte a conta dedicada para verificar o controle antes de usar fundos da Treasury.',
 'Awaiting Review':'Aguardando revisão','Recovery Required':'Recuperação necessária','Reconciled':'Reconciliado',
 'No inventory to hedge':'Sem inventário a proteger','Waiting for verified exposure':'Aguardando exposição verificada',
 'Waiting for verified hedge ratio':'Aguardando cobertura verificada','Waiting for pool history':'Aguardando histórico da pool',
 'No settled fills':'Nenhuma execução liquidada','Waiting for fill history':'Aguardando histórico de execuções',
 'Overview':'Visão geral','Unified Balance':'Saldo unificado','Liquidity':'Liquidez','Trading':'Negociação',
 'Risk':'Risco','Activity':'Atividade','Connect wallet':'Conectar carteira','Disconnect':'Desconectar',
 'Pool value':'Valor da pool','Pool Value':'Valor da pool','Strategy P&L':'Resultado da estratégia',
 'Net exposure':'Exposição líquida','Hedge ratio':'Cobertura','Strategy performance':'Desempenho da estratégia',
 'Hedge P&L':'Resultado do hedge','Hedge decision':'Decisão de hedge','View details ↗':'Ver detalhes ↗',
 'Hide details ↑':'Ocultar detalhes ↑','Swap':'Troca','You pay':'Você paga','You receive':'Você recebe',
 'Review swap':'Revisar troca','Review swap in wallet':'Revisar troca na carteira','Open':'Aberto',
 'Protocol settings':'Configurações do protocolo','Market status':'Estado do mercado','Available USDC':'USDC disponível',
 'Available WHYPE':'WHYPE disponível','Pool fee':'Taxa da pool','Mark / oracle':'Mark / oráculo','USDC budget':'Limite em USDC',
 'Only the signed input is spent':'Gasta-se apenas a entrada assinada','Reference price':'Preço de referência',
 'Gross value':'Valor bruto','Max swap':'Limite por troca','USDC maximum':'Máximo em USDC','WHYPE amount':'Valor em WHYPE',
 'Add Liquidity':'Adicionar liquidez','Remove Liquidity':'Retirar liquidez','Total Liquidity':'Liquidez total',
 'Available Liquidity':'Liquidez disponível','Committed Liquidity':'Liquidez comprometida',
 'WHYPE Reserve':'Reserva WHYPE','USDC Reserve':'Reserva USDC','Hedge Reserve':'Reserva de hedge','Pool Fee':'Taxa da pool',
 'Market Status':'Mercado','Wallet not connected':'Carteira desconectada','Direction':'Direção',
 'PropAMM swap':'Troca na PropAMM','Trader address':'Endereço do trader','Get contract quote':'Cotar no contrato',
 'Review approval':'Revisar aprovação','Review exact approval':'Revisar aprovação exata',
 'Allowance and swap require separate confirmations. Only the quoted input is requested. Changing the network cancels the review.':
 'A aprovação e a troca exigem confirmações separadas. Só o valor cotado será solicitado. Mudar de rede cancela a revisão.',
 'Paused':'Pausado','Refresh':'Atualizar','Contract':'Contrato','Wallet':'Carteira','Market':'Mercado','Trader':'Trader',
 'Available':'Disponível','Free margin':'Margem livre','Minimum margin':'Margem mínima','Current hedge':'Hedge atual',
 'Protection':'Proteção','Hedge position':'Posição de hedge','Risk overview':'Resumo do risco','Risk limits':'Limites de risco',
 'Open orders':'Ordens abertas','Gross exposure':'Exposição bruta','Residual exposure':'Exposição residual',
 'Market data quality':'Qualidade dos dados','Risk scenarios':'Cenários de risco','Target inventory':'Inventário alvo',
 'Observed position':'Posição observada','Network':'Rede','Assets':'Ativos','Balance':'Saldo',
 'Amount':'Quantidade','Allowance':'Permissão','Deposit':'Depósito','Withdraw':'Retirada','Block':'Bloco',
 'Transaction':'Transação','Event':'Evento','Details':'Detalhes','View':'Ver','Open in explorer ↗':'Abrir no explorador ↗',
 'Indicative':'Indicativo','Min received':'Mínimo recebido','Estimated receive':'Recebimento estimado',
 'Pool':'Pool','Network fee':'Taxa da rede','Output':'Saída','Input':'Entrada','After deposit':'Após o depósito',
 'Market management':'Gestão do mercado','Estimated gas':'Gas estimado','Gas estimate':'Estimativa de gas',
 'Cancel':'Cancelar','History':'Histórico','Pending':'Pendente','Light':'Claro','Dark':'Escuro','System':'Sistema'
}

// A link only affects this visit. Only an explicit settings action stores a preference.
const preferenceKey='prommx-language'
const supported=v=>v==='pt'||v==='en'
function resolveLanguage(query,read){
 const requested=new URLSearchParams(query).get('lang')
 if(supported(requested))return requested
 try{const chosen=read(preferenceKey);if(supported(chosen))return chosen}catch{}
 return 'en'
}
function start(){
 const language=resolveLanguage(location.search,k=>localStorage.getItem(k))
 document.documentElement.lang=language==='pt'?'pt-BR':'en'
 const box=document.getElementById('languageSettings')
 if(!box||!/^https?:$/.test(location.protocol))return
 box.hidden=false
 // File inputs draw their own localized strings using the browser's locale.
 // Keep the native, focusable input and mirror only its visible caption.
 const input=document.getElementById('forgeManifest')
 const caption=document.getElementById('manifestCaption')
 if(input&&caption){
  const update=()=>{
   const name=input.files[0]?.name
   const label=language==='pt'?'Escolher arquivo':'Choose file'
   const empty=language==='pt'?'Nenhum arquivo selecionado':'No file selected'
   const line=label+' · '+(name||empty)
   if(caption.textContent!==line)caption.textContent=line
  }
  input.addEventListener('change',update)
  window.addEventListener('balanca-network',()=>queueMicrotask(update))
  const status=document.getElementById('forgeStatus')
  if(status)new MutationObserver(update).observe(status,{subtree:true,childList:true,characterData:true})
  update()
  caption.hidden=false
 }
 for(const button of box.querySelectorAll('[data-language]')){
  const code=button.dataset.language
  button.setAttribute('aria-pressed',String(code===language))
  button.onclick=()=>{
   if(!supported(code))return
   const next=new URL(location.href)
   let saved=false
   try{
    localStorage.setItem(preferenceKey,code)
    saved=localStorage.getItem(preferenceKey)===code
   }catch{}
   if(saved)next.searchParams.delete('lang')
   else next.searchParams.set('lang',code)
   // Keep this network and tab, never reopen a transaction or replay an action.
   history.replaceState(history.state,'',next)
   if(code!==language)location.reload()
   else document.getElementById('languageResult').textContent=saved?
    (code==='pt'?'Idioma salvo':'Language saved'):(code==='pt'?'Somente nesta página':'This page only')
  }
 }
}
const more=require('./pt237b1.cjs')
const catalog={...pt,...more.labels}
const direct=s=>Object.hasOwn(catalog,s)?catalog[s]:null
function localize(text){
 const name=text.trim()
 if(!name||!/[a-zA-Z]/.test(name))return text
 const part=s=>direct(s)??more.dynamic(s)
 const out=part(name)??name.split(' · ').map(s=>part(s)??s).join(' · ')
 return out===name?text:text.replace(name,()=>out)
}
function translate(){
 if(document.documentElement.lang!=='pt-BR')return
 const skip='script,style,textarea,code,pre,input,[contenteditable],[translate="no"],[data-language],option:not([value])'
 const attrs=['aria-label','title','placeholder']
 const visit=node=>{
  if(node.nodeType!==3||!node.parentElement||node.parentElement.closest(skip))return
  const out=localize(node.data)
  if(out!==node.data)node.data=out
 }
 const label=el=>{
  if(el.closest('pre,code,[translate="no"],[data-language]'))return
  for(const key of attrs){
   const old=el.getAttribute(key)
   if(old){
    const out=localize(old)
    if(old!==out)el.setAttribute(key,out)
   }
  }
 }
 const scan=node=>{
  if(node.nodeType===3)return visit(node)
  if(node.nodeType!==1)return
  label(node)
  for(const el of node.querySelectorAll('[aria-label],[title],[placeholder]'))label(el)
  const w=document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
  while(w.nextNode())visit(w.currentNode)
 }
 scan(document.body)
 new MutationObserver(rows=>{
  for(const r of rows){
   if(r.type==='characterData')visit(r.target)
   else if(r.type==='attributes')label(r.target)
   else for(const n of r.addedNodes)scan(n)
  }
 }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs})
}
module.exports={start,translate,resolveLanguage,localize,preferenceKey}
