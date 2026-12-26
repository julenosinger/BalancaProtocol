// One foreground review. An extension request cannot be cancelled by closing the UI.
const TxReview=(()=>{
 const modal=document.createElement('dialog')
 modal.id='txReview'
 modal.setAttribute('aria-labelledby','txHeading')
 modal.innerHTML=`<div class="row"><h2 id="txHeading"></h2><span class="tag" id="txBadge"></span></div>
 <div class="txInfo"><dl></dl><label hidden>Transaction hash<input autocomplete="off"></label>
 <details><summary>View technical details</summary><button id="txCopy">Copy transaction data</button><pre></pre></details></div>
 <div class="txFoot"><p id="txClock"></p><p role="status"></p><div class="row">
 <button id="txCancel" autofocus>Cancel</button><button id="txRenew">Refresh evidence</button>
 <button class="primary" id="txConfirm">Confirm in wallet</button></div></div>`
 document.body.append(modal)
 const q=s=>modal.querySelector(s),go=q('#txConfirm'),back=q('#txCancel'),renew=q('#txRenew'),clock=q('#txClock')
 let active,providerBusy=false
 const json=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?String(v):v,2)
 const refresh=Symbol('refresh')
 function stage(text,warn=false){
  q('[role=status]').textContent=text
  q('[role=status]').dataset.warn=warn
 }
 function finish(text,warn=false){
  if(!active)return
  clearInterval(active.timer)
  active.done=true
  go.hidden=renew.hidden=true
  back.hidden=false;back.textContent='Close'
  clock.textContent=''
  stage(text,warn)
  back.focus({preventScroll:true})
 }
 function close(){
  clearInterval(active?.timer)
  active=null
  modal.close()
 }
 function cancel(){
  if(active?.done)return close()
  if(active?.hide){modal.close();return}
  if(!active?.resolve)return
  const {resolve}=active
  close();resolve(false)
 }
 back.onclick=cancel
 modal.oncancel=e=>{e.preventDefault();cancel()}
 q('#txCopy').onclick=async()=>{
  const t=active
  try{await navigator.clipboard.writeText(q('pre').textContent);if(t===active)q('#txCopy').textContent='Copied'}
  catch{if(t===active)q('#txCopy').textContent='Copy unavailable · select text below'}
 }
 function start(title='Review transaction',reuse=false){
  if(active&&!reuse)throw Error('Complete the open review first')
  if(providerBusy)throw Error('Wallet request pending · check the extension')
  active={title,provider:window.ethereum}
  q('h2').textContent=title
  q('#txBadge').textContent=''
  q('dl').replaceChildren()
  q('details').open=false;q('details').hidden=true;q('pre').textContent=''
  q('label').hidden=true;q('input').value=''
  q('#txCopy').textContent='Copy transaction data'
  delete go.dataset.mode
  go.hidden=renew.hidden=back.hidden=true
  clock.textContent=''
  stage(reuse?'Refreshing evidence · review all updated values':'Preparing · Reading contract state')
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
 }
 function ask({title,rows,data,actionState,label='Confirm in wallet',expires,until,valid,visual=false,renewable=false,input=false,notice,prepared=false}){
  if(!prepared)start(title)
  if(prepared&&active.provider!==window.ethereum)throw Error("Wallet provider changed · restart review")
  const t=active
  q('#txBadge').textContent=rows.Action||''
  for(const [key,v] of Object.entries(rows)){
   if(v==null||key==='Action')continue
   const dt=document.createElement('dt'),dd=document.createElement('dd')
   dt.textContent=key;dd.textContent=typeof v==='object'?json(v):String(v)
   q('dl').append(dt,dd)
  }
  q('details').hidden=!data
  q('pre').textContent=data?json(data):''
  q('label').hidden=!input
  back.hidden=go.hidden=false;back.textContent='Cancel';go.textContent=label
  renew.hidden=!renewable
  stage(notice||'Ready for review · Awaiting your confirmation. The wallet signs separately.')
  back.focus({preventScroll:true})
  return new Promise(resolve=>{
   t.resolve=resolve
   function tick(){
    if(t!==active||!t.resolve)return false
    if(valid&&!valid()){
     t.resolve=null
     finish('Cancelled · wallet, network or market changed. Prepare a new review.',true)
     resolve(false);return false
    }
    const now=Date.now(),seconds=Math.ceil((expires-now)/1000)
    if(expires){
     t.expired ||= seconds<=0
     clock.textContent=(visual?(t.expired?'Review expired · start again':'Review · '+seconds+'s · evidence rechecked before wallet'):
      t.expired?'Evidence expired · review again':(seconds<=5?'Evidence expiring':'Review valid')+' · '+seconds+'s')+
      (until?' · Witness window '+Math.max(0,Math.ceil((until-now)/1000))+'s':'')
     clock.dataset.warn=seconds<=5||!!t.expired
    }
    if(actionState&&!t.expired){
     const next=actionState(now)
     if(go.textContent!==next.label)go.textContent=next.label
     go.dataset.mode=next.mode
     if(q('[role=status]').textContent!==next.notice)stage(next.notice,next.mode!=='direct')
     clock.textContent=next.clock+' · '+seconds+'s'
    }
    go.disabled=!!t.expired
    return !go.disabled
   }
   t.timer=setInterval(tick,200)
   tick()
   function choose(value){
    if(t!==active||!t.resolve)return
    t.resolve=null;clearInterval(t.timer)
    go.hidden=renew.hidden=back.hidden=true
    clock.textContent=''
    stage('Checking current permissions and evidence · wallet not requested yet')
    resolve(value)
   }
   renew.onclick=()=>{if(renewable&&(!valid||valid()))choose(refresh)}
   go.onclick=()=>{if(tick())choose(input?q('input').value.trim():true)}
  })
 }
 async function confirm(message,title='Confirm action'){
  const ok=await ask({title,rows:{Review:message},label:'Confirm',notice:'No wallet signature required.'})
  if(ok)close()
  return ok
 }
 function failure(e){
  const message=String(e?.message||e)
  const reason=Number(e?.code)===4001?'User rejected · '+message:
   Number(e?.code)===-32002?'Wallet request already pending · open the extension. Check history before recovery.':
   /insufficient funds/i.test(message)?'Insufficient balance for gas or value · '+message:
   /expired/i.test(message)?'Evidence expired · '+message:message
  finish(reason,true)
 }
 async function handoff(wallet,payload,inclusion){
  if(!active||active.provider!==wallet||active.resolve||active.done||providerBusy||!wallet?.request||wallet!==window.ethereum)
   throw Error('Wallet unavailable or request pending · reconnect and review')
  const sending=payload.method==='eth_sendTransaction'
  providerBusy=true
  stage('Requesting wallet')
  let timer,countdown
  try{
   const result=wallet.request(payload)
   if(!inclusion)stage('Request forwarded to provider · awaiting wallet signature. Open your extension if needed.')
   else{
    const pt=new URLSearchParams(location.search).get('lang')==='pt'
    const show=()=>{
     const left=Math.floor((inclusion-Date.now())/1000)
     stage(left>0?(pt?'Enviada à carteira. Inclusão em até ':'Wallet requested. Inclusion due within ')+left+'s. '+
      (pt?'Confira os valores e o prazo na extensão.':'Check the values and deadline in the extension.'):
      (pt?'Janela encerrada. Recuse se a carteira ainda estiver aberta. Se já enviou, confira Atividade.':
       'Window closed. Reject if the wallet is still open. If submitted, check Activity.'),left<=5)
    }
    show();countdown=setInterval(show,250)
   }
   timer=setTimeout(()=>{
    clearInterval(countdown)
    stage('Wallet timeout · submission uncertain. Check the extension and history. Do not resubmit.',true)
    back.hidden=false;back.textContent='Hide progress'
    active.hide=true
   },45000)
   const value=await result
   if(sending){
    if(typeof value!=='string'||!/^0x[0-9a-f]{64}$/i.test(value)||/^0x0+$/i.test(value))throw Error('Missing or invalid transaction hash')
    stage('Submitted · '+value+' · awaiting receipt')
   }else stage('Wallet responded · checking result')
   return value
  }catch(e){
   if(Number(e?.code)===4001||Number(e?.code)===-32002)throw e
   throw Error((sending?'Submission uncertain · check wallet history before recovery · ':'Wallet request failed · ')+(e?.message||e))
  }finally{
   clearTimeout(timer);clearInterval(countdown);providerBusy=false
   if(active?.hide){active.hide=false;back.hidden=true;if(!modal.open)modal.showModal()}
  }
 }
 return {start,stage,finish,ask,confirm,refresh,failure,handoff,close}
})()
