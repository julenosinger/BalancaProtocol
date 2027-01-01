'use strict'
// Pinned Mainnet Preview 9 -> continuous, unsigned review. No new endpoint,
// transaction format, wallet API, signing method or authority to submit.
function feeDelay(error,failures,clock,random){
 const hint=error.retryMs
 const rate=['QUOTE_BUSY','QUOTE_THROTTLED'].includes(error.message)
 const explicit=Number.isFinite(hint)&&hint>0
 const edge=error.localPause===true
 const attempts=edge?failures:Math.min(6,failures+1)
 // The edge issues one exponential Retry-After for the whole incident.
 // Waiting on another caller's pause is not another upstream failure.
 const fallback=Math.min(30000,(rate?2200:900)*2**Math.min(5,failures))
 const wait=explicit&&error.managedPause?Math.max(0,hint-(error.elapsed||0)):
   Math.max(explicit?hint:0,fallback)
 return {attempts,stop:clock+wait+Math.ceil(random*250)}
}
function publicPause(response,early,now){
 const h=response.headers,source=h.get('X-Quote-Source'),attempts=h.get('X-Quote-Attempts')
 const localPause=response.status===429&&attempts==='0'&&
  ['edge-backoff','backoff','waiting','writing'].includes(source)
 const managedPause=localPause||([409,429,503].includes(response.status)&&source==='upstream'&&['1','2'].includes(attempts))
 const elapsed=managedPause&&/^\d+$/.test(h.get('Retry-After')||'')&&Number.isFinite(early)&&early>=0&&early<=now?now-early:0
 return {localPause,managedPause,elapsed}
}
// Amount validity grants access only to this informational dialog. The
// original canReview and the verified financial review remain mandatory.
// A temporary book error must not interrupt the fee owner. No code in
// this branch can authorize a swap or turn an indication into an offer.
function unavailableDepth(x,raw,buy,now,gap){
 const waiting=x?.chain===99901&&x.market?.paused!==true&&
  (x.errors?.book||x.errors?.context||x.errors?.external||!x.freshInfo||
   [x.stamp,x.started,x.book?.time].some(t=>Number.isSafeInteger(t)&&now-t>=15000))
 const slot=route.schedule(config),room=slot?slot.until-now-1499:0
 plan(waiting&&room>0?Math.min(room,2400):2400)
 if(!waiting||phase||!visible()||!canInspect())return
 if(!retained&&!buy&&!x.sourceGap&&x.market?.address===config.amm&&slot){
  try{
   const indicative=S4().duringDepth(x,buy,raw,slot,now)?.estimate
   if(indicative){out.dataset.frameOnly='true';put(out,display(indicative.value,6,6))}
  }catch{}
 }
 if(out.dataset.frameOnly==='true')mark('Unavailable',say('Estimate only','Somente estimativa')+' · '+gap)
 const pause=Math.max(retry-now,route.nextRead())
 if(room<=0&&!pending){
  if(pause>0)plan(Math.min(2400,pause+20))
  else refresh()
 }
}
function canInspect(){
 if(!operational||!active()||phase||$('accountMenu')?.classList.contains('wrong'))return false
 const raw=input(),digits=state().buy?6:18
 if(!/^\d+(?:\.\d+)?$/.test(raw)||raw.length>70||(raw.split('.')[1]?.length||0)>digits)return false
 try{return parseUnits(raw,digits)>0n}catch{return false}
}
function openInspection(proceed){
 const current=$('swapReview2312')
 if(current?.open||!canInspect()||!visible()||button.dataset.walletBusy==='1'||$('txReview')?.open)return
 const snapshot=same(),buy=state().buy
 const owner=()=>$('address')?.textContent?.trim()||''
 const account=owner(),provider=window.ethereum
 const connected=/^0x[0-9a-f]{40}$/i.test(account)

 const create=(parent,tag,content='',id='')=>{
  const el=document.createElement(tag)
  if(id)el.id=id
  if(content)el.textContent=content
  parent.append(el)
  return el
 }
 if(!$('swapReviewSkin2312'))create(document.head,'style',"#swapReview2312{width:min(650px,94vw);max-height:90dvh;padding:0;margin:auto;overflow:auto;overscroll-behavior:contain;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);overflow-wrap:anywhere}\n#swapReview2312::backdrop{background:#03070bb0}\n#swapReview2312 h2{font-size:21px}\n#swapReview2312>div{padding:18px 22px}\n#swapReview2312 .txInfo{padding-top:0;padding-bottom:0}\n#swapReview2312 dl{display:grid;grid-template-columns:34% minmax(0,1fr);margin:0;line-height:1.45}\n#swapReview2312 :is(dt,dd){margin:0;padding:6px 0;border-bottom:1px solid var(--line)}\n#swapReview2312 dt{color:var(--dim)}\n#swapReview2312 summary{cursor:pointer;margin:14px 0;color:var(--accent)}\n#swapReview2312 pre{white-space:pre-wrap;max-height:210px;overflow:auto;font-size:12px}\n#swapReview2312 .txFoot{position:sticky;bottom:0;background:var(--card);border-top:1px solid var(--line)}\n#swapReview2312 .txFoot p{line-height:1.5;margin:0 0 10px}\n#swapReview2312 [data-warn=true]{color:var(--red)}\n#swapReview2312 button:disabled{opacity:.5;cursor:not-allowed}\n#swapReview2312 .primary{background:var(--accent)}\n#swapReview2312 [hidden]{display:none}\n@media(max-width:530px){#swapReview2312>div{padding:12px}#swapReview2312 button{padding:9px}#swapReview2312 .row{gap:6px}}",'swapReviewSkin2312')
 const dialog=create(document.body,'dialog','','swapReview2312')
 dialog.setAttribute('aria-labelledby','swapReviewTitle2312')
 const heading=create(dialog,'div')
 create(heading,'h2',say('Review swap','Revisar swap'),'swapReviewTitle2312')
 const info=create(dialog,'div')
 info.className='txInfo'
 const list=create(info,'dl')
 function field(label,value,id){
  create(list,'dt',label)
  return create(list,'dd',value,id)
 }
 field(say('Network','Rede'),'Elysium Mainnet · 99901')
 field(say('You pay up to','Pagamento máximo'),input()+(buy?' USDC':' WHYPE'))
 const receive=field(say('Estimated receipt','Recebimento estimado'),'—','swapEstimate2312')
 const fee=field(say('Executor included','Executor incluído'),'—','swapFee2312')
 const gas=field(say('Est. executor gas','Gas est. do executor'),'—')
 const pool=field(say('Pool fee','Taxa da pool'),'—')
 field(say('Wallet','Carteira'),connected?account:say('Disconnected','Desconectada'))
 const foot=create(dialog,'div')
 foot.className='txFoot'
 const note=create(foot,'p','','swapNote2312')
 note.setAttribute('aria-live','polite')
 const change=create(foot,'p','','swapChange2312')
 const controls=create(foot,'div')
 controls.className='row'
 const cancel=create(controls,'button',say('Cancel','Cancelar'),'swapClose2312')
 const go=create(controls,'button','','swapVerify2312')
 go.className='primary'
 cancel.type=go.type='button'
 go.disabled=true
 let stop=false,watch,shown='',acknowledged='',changed=false
 function close(){
  if(stop)return
  stop=true
  clearInterval(watch)
  if(dialog.open)dialog.close()
  dialog.remove()
 }
 const unchanged=()=>snapshot===same()&&active()&&account===owner()&&provider===window.ethereum&&
  $('homeTab').getAttribute('aria-pressed')==='true'&&!$('accountMenu')?.classList.contains('wrong')&&!$('txReview')?.open&&!phase
 function sync(){
  if(stop)return
  if(!unchanged()||!canInspect()){close();return}
  const slot=route.schedule(config)
  const fresh=visible()&&key===snapshot&&deadline>Date.now()&&!!slot&&slot===verifiedSlot&&
   !pending&&route.nextRead()<=0&&status.dataset.quote==='Ready'&&!!terms&&
   !button.disabled&&button.dataset.walletBusy!=='1'&&!$('forgeQuote').disabled
  const amount=out.textContent
  if(key===snapshot&&/\d/.test(amount)){
   put(receive,amount+(buy?' WHYPE':' USDC'))
   for(const [node,i] of [[fee,5],[gas,21],[pool,7]]){
    const value=cost.children[i]?.textContent
    if(value&&value!=='—')put(node,value)
   }
  }
  if(fresh){
   if(shown&&shown!==terms){changed=true;acknowledged=''}
   shown=terms
  }
  const wait=Math.ceil(route.nextRead()/1000)
  const label=wait>0?say('Next check in ','Nova verificação em ')+wait+'s':status.textContent
  const warning=say('Estimate only. ','Somente estimativa. ')
  const action=connected?say('Check terms and confirm separately before signing.','Confira os termos e confirme separadamente antes de assinar.'):
   say('Connect your wallet to verify the swap.','Conecte sua carteira para verificar o swap.')
  put(note,warning+label)
  const updated=changed&&acknowledged!==shown
  put(change,updated?say('Terms changed. Review the new amounts.','Os termos mudaram. Confira os novos valores.'):action)
  dialog.dataset.ready=fresh?'1':'0'
  put(go,!connected?say('Connect wallet','Conectar carteira'):updated?say('Review changes','Revisar alterações'):say('Verify swap','Verificar swap'))
  go.disabled=!fresh||(!connected&&(!provider||!$('connect')||$('connect').disabled))
 }
 cancel.onclick=close
 dialog.addEventListener('close',close,{once:true})
 go.onclick=()=>{
  if(stop||!dialog.open||go.disabled||!unchanged()||!visible())return
  if(!connected){
   sync()
   if(go.disabled||stop)return
   const connect=$('connect')
   if(!connect||connect.disabled||owner())return
   close()
   connect.click()
   return
  }
  const seen=shown
  if(!canReview()){sync();return}
  sync()
  if(stop||go.disabled||!unchanged()||seen!==shown||terms!==seen||!shown)return
  if(changed&&acknowledged!==shown){acknowledged=shown;sync();return}
  close()
  proceed()
 }
 dialog.showModal()
 watch=setInterval(sync,200)
 sync()
 // The dashboard owns renewal, including while this dialog is open.
 // No timer, response or event is allowed to invoke proceed().
 render()
 sync()
}

// Return a single deterministic delta over the public JS. Exact anchors
// reject bundle drift. The original financial click callback is unchanged.
function build(name,body){
 let result=body
 const edit=(from,to)=>{
  if(!from||result.split(from).length!==2)throw Error('REVIEW_DRIFT '+from.slice(0,52))
  result=result.replace(from,()=>to)
 }
 if(name==='vault/quote-start2311.js'){
  edit("const start=fetch('/intent/fees'","let received;const start=fetch('/intent/fees'")
  edit('signal:AbortSignal.timeout(7000)}).catch(()=>null)','signal:AbortSignal.timeout(7000)}).then(response=>{received=performance.now();return response}).catch(()=>null)')
  edit('value:{start},configurable:true','value:{start,get received(){return received}},configurable:true')
  return result
 }
 if(name!=='vault/forge-reader.js')throw Error('REVIEW_ASSET')
 edit('function D6(t,e=!1){',[feeDelay.toString(),publicPause.toString(),'let refusalCount2312=0;function D6(t,e=!1){'].join('\n'))
 edit('cd=0}return oa={frame:i','cd=0;refusalCount2312=0}return oa={frame:i')
 edit('{category:f,retryMs:Number.isFinite(u)?Math.max(0,u):0}',`{category:f,retryMs:Number.isFinite(u)?Math.max(0,u):0,...publicPause(s,i===s?W4?.received:null,performance.now())}`)
 edit('let i=["QUOTE_BUSY","QUOTE_THROTTLED"].includes(r.message)?2200:900;ss=performance.now()+Math.max(r.retryMs||0,Math.min(3e4,i*2**Math.min(5,cd++)))+Math.random()*250',
  'let i=feeDelay(r,refusalCount2312,performance.now(),Math.random());cd=1;refusalCount2312=i.attempts;ss=Math.max(ss,i.stop)')
 edit(" function mark(name,detail=''){",[
  " let verifiedSlot=null,terms=''",canInspect.toString(),openInspection.toString(),unavailableDepth.toString(),
  " function mark(name,detail=''){"
 ].join('\n'))
 edit("button.dataset.quoteGuard=name!=='Ready'||!!phase?'1':'0'","button.dataset.quoteGuard=canInspect()?'0':'1'")
 edit("  delete button.dataset.quoteGuard\n  delete status.dataset.quote","  button.dataset.quoteGuard=canInspect()?'0':'1'\n  verifiedSlot=null;terms=''\n  delete status.dataset.quote")
 edit("  button.disabled=button.dataset.walletBusy==='1'\n }","  button.disabled=button.dataset.quoteGuard==='1'||button.dataset.walletBusy==='1'\n }")
 edit("  put(status,[phase&&label(phase),label(name),detail].filter(Boolean).join(' · '))",
  "  const reference=retained&&name!=='Ready'&&name!=='Stale'&&name!=='Updating'&&say('Estimate only','Somente estimativa')\n  put(status,[phase&&label(phase),label(name),reference,detail].filter(Boolean).join(' · '))")
 edit("   plan(2400)\n   return true\n  }\n  const prices=route.schedule(config)",
  "   unavailableDepth(x,raw,buy,now,gap)\n   return true\n  }\n  const prices=route.schedule(config)")
 edit("  let net,eligible=false,reason=''","  verifiedSlot=null;terms=''\n  let net,eligible=false,reason=''")
 edit("    if(net.size>m.cap||m.paused)throw Error('LIMIT')\n    eligible=true",[
  "    if(net.size>m.cap||m.paused)throw Error('LIMIT')",
  "    terms=[buy,raw,net.size,net.pool.value,net.pool.fee,prices.policy,prices.executorFees[+buy],prices.gasEstimateWei?.[+buy]].join('/')",
  "    verifiedSlot=prices",
  "    eligible=true"
 ].join('\n'))
 edit("const ready=key===same()&&deadline>Date.now()&&!button.disabled&&status.dataset.quote==='Ready'",
  "const ready=canInspect()&&visible()&&!!terms&&verifiedSlot===route.schedule(config)&&!pending&&route.nextRead()<=0&&key===same()&&deadline>Date.now()&&!button.disabled&&status.dataset.quote==='Ready'")
 edit(" return {reset,render,canReview}"," return {reset,render,canReview,openInspection}")
 edit('e("deskReview").onclick=()=>{if(!(p&&!p.canReview())){','e("deskReview").onclick=()=>p?.openInspection(()=>{if(p.canReview()){')
 edit('.focus({preventScroll:!0})}};function S(D,T){c="",r=null,o=D', '.focus({preventScroll:!0})}});function S(D,T){c="",r=null,o=D')
 return result
}
module.exports={build,feeDelay,publicPause,unavailableDepth}
