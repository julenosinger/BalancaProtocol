import {inspect} from './read.mjs'
import {p,check,envelope,walletState,confirmWallet} from './envelope.mjs'
const el=id=>document.getElementById(id)
const note=(message,style='')=>{el('status').textContent=message;el('status').className=style}
const dict={CHAIN:'Selecione Elysium Mainnet (99901) na extensão e confira de novo.',
 ACCOUNT:'Selecione a conta 0x228D…9822 na extensão. A conta ou o tipo de carteira não corresponde ao plano.',
 STALE:'A leitura do bloco venceu. Confira novamente.',GAS:'Estimativa ou taxa acima do teto autorizado.',
 EXISTS:'Já existe código ou nonce no endereço previsto. Não envie outra criação. Confira o recibo.',
 FUNDS:'Saldo de HYPE insuficiente para o teto indicado.',NONCE:'Nonce diferente de 20 ou outra transação pendente. Não envie outra criação.',
 REVERTED:'A transação reverteu. A rede pode ter cobrado gas. Não repita a criação.',
 CHANGED:'A transação observada difere do plano. Não repita. Confira o hash no explorador.',
 RUNTIME:'O código não corresponde à versão revisada.',V5:'O código do V5 mudou.',REORG:'As fontes divergem. Repita a leitura.',
 HASH:'Use um hash de transação de 32 bytes.',WALLET:'Nenhuma extensão disponível. Abra esta página no navegador da sua carteira.',
 BUSY:'Outra aba está cuidando da criação.',ORIGIN:'A origem da página não corresponde à implantação.',
 LOST:'A extensão não confirmou o envio. Verifique sua atividade e cole o hash abaixo antes de tentar novamente.'}
const wallets=[],key='prommx/99901/20/'+p.creationHash
let active,epoch=0,busy=false,lastHash=null,timer
function reset(){epoch++;active=null;el('send').disabled=true}
function add(provider,name){
 if(!provider?.request||wallets.includes(provider))return
 const opt=document.createElement('option')
 opt.textContent=(name||'Extensão EVM').slice(0,60)
 opt.value=String(wallets.length)
 wallets.push(provider);el('choice').append(opt)
 const changed=()=>{if(active===provider){reset();note('Conta ou rede alterada. Reconecte a carteira.')}}
 for(const e of ['accountsChanged','chainChanged','disconnect'])provider.on?.(e,changed)
}
window.addEventListener('eip6963:announceProvider',e=>add(e.detail?.provider,e.detail?.info?.name))
window.dispatchEvent(new Event('eip6963:requestProvider'))
for(const w of window.ethereum?.providers||[window.ethereum])add(w,w?.isRabby?'Rabby':w?.isMetaMask?'MetaMask':'Carteira do navegador')
el('choice').onchange=()=>{reset();note('Confira a carteira selecionada.')}
async function read(path){
 let r,j
 try{
  r=await fetch(path,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(26000)})
  j=await r.json()
 }catch{throw Error('RPC')}
 if(/^RPC_(KINETIQ|PUBLICNODE)_(429|502|503|504|403)$/.test(j.error||'')){
  // Re-run the ENTIRE quorum against the original two RPCs from the browser.
  // Never bypass a disagreement, a simulation failure, a nonce or a limit.
  return inspect(path==='/check'?undefined:path.slice(9))
 }
 check(r.ok&&!j.error,j.error||'RPC')
 return j
}
function showError(e){
 note(Number(e.code)===4001?'Pedido recusado na extensão. Nenhuma nova solicitação será feita.':
  dict[e.message]||'Não foi possível confirmar os dados. Confira a rede, o RPC e a atividade da sua carteira.','error')
}
async function inspectWallet(w,round){
 const [status]=await Promise.all([read('/check'),walletState(w)])
 check(status.state==='READY'&&status.hash===p.creationHash&&status.estimate>0&&status.estimate<=Number(p.gasLimit)&&
  Math.abs(Date.now()-status.at)<30000,'STALE')
 await confirmWallet(w)
 check(round===epoch&&w===wallets[+el('choice').value],'ACCOUNT')
 return status
}
async function checkReceipt(){
 clearTimeout(timer)
 const hash=el('hash').value.trim().toLowerCase()
 if(!/^0x[a-f0-9]{64}$/.test(hash))return showError(Error('HASH'))
 el('verify').disabled=true
 try{
  const r=await read('/receipt/'+hash)
  if(hash!==el('hash').value.trim().toLowerCase())return
  if(r.state==='FINALIZED'||r.state==='INCLUDED'){
   lastHash=hash
   el('send').disabled=true
   localStorage.setItem(key,hash)
   const h=BigInt(r.cost)
   const cost=String(h/10n**18n)+','+String(h%10n**18n).padStart(18,'0').replace(/0+$/,'')
   note((r.state==='FINALIZED'?'Criação finalizada e códigos conferidos em duas fontes.':'Incluída. Aguardando finalidade em duas fontes.')+
    ' Bloco '+r.height+' · '+cost+' HYPE.','ok')
   if(r.state==='FINALIZED')return
  }else note('Aguardando o recibo nas duas fontes. Não reenvie a transação.')
  if(lastHash===hash)timer=setTimeout(checkReceipt,r.state==='INCLUDED'?30000:7000)
 }catch(e){showError(e)}
 finally{el('verify').disabled=false}
}
async function run(send){
 if(busy)return
 busy=true
 el('connect').disabled=true;el('send').disabled=true;el('choice').disabled=true
 try{
  check(location.origin==='https://prommx-239-deploy-mainnet.julenosinger.workers.dev','ORIGIN')
  const w=wallets[+el('choice').value]
  check(w,'WALLET')
  if(!send){
   reset()
   note('Conecte a conta de implantação na extensão.')
   await w.request({method:'eth_requestAccounts'})
   active=w
  }
  check(w===active,'ACCOUNT')
  const round=epoch
  const tx=envelope()
  note('Conferindo o código, os dois RPCs da Mainnet, o saldo e o nonce na carteira…')
  const r=await inspectWallet(w,round)
  if(!send){
   if(localStorage.getItem(key)||lastHash)throw Error('LOST')
   note('Conferido no bloco '+r.height+'. Estimativa de '+r.estimate.toLocaleString('pt-BR')+' gas. Confira o teto na extensão.','ok')
   el('send').disabled=false
   return
  }
  check(!lastHash&&!localStorage.getItem(key),'LOST')
  localStorage.setItem(key,'requested')
  note('Confira o valor zero e o custo máximo de 0,003760862 HYPE. Se houver diferença, recuse na extensão.')
  try{
   const hash=await w.request({method:'eth_sendTransaction',params:[tx]})
   check(/^0x[0-9a-fA-F]{64}$/.test(hash),'LOST')
   lastHash=hash.toLowerCase()
   el('hash').value=lastHash
   localStorage.setItem(key,lastHash)
   await checkReceipt()
  }catch(e){
   if(Number(e.code)===4001&&!lastHash){localStorage.removeItem(key);throw e}
   throw Error('LOST')
  }
 }catch(e){reset();showError(e)}
 finally{busy=false;el('connect').disabled=false;el('choice').disabled=false}
}
el('connect').onclick=()=>run(false)
el('send').onclick=()=>navigator.locks.request(key,{ifAvailable:true},lock=>lock?run(true):showError(Error('BUSY'))).catch(showError)
el('verify').onclick=checkReceipt
const prev=localStorage.getItem(key)
if(prev==='requested')note(dict.LOST,'error')
else if(prev){lastHash=prev;el('hash').value=prev;checkReceipt()}
else if(!wallets.length)note('Abra sua carteira no navegador e selecione a extensão acima.')
