'use strict'
const E=require('ethers'),D=require('./direct-model2311a.cjs'),M=require('./lp2311-model.cjs')
const I=require('./intent239-ui.cjs'),L=require('./operation-log.cjs'),G=require('./gas2311.cjs')
const {amount}=require('./operations.cjs'),{C,V,check,encode}=M
const fmt=(n,usd)=>E.formatUnits(n,usd?6:18)+(usd?' USDC':' WHYPE')
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase()
const short=x=>x.slice(0,8)+'…'+x.slice(-5)
function journal(account,storage=localStorage,c=C){
 const key=['direct2311a',99901,c.pool,account].join('/')
 const rows=()=>{
  const a=JSON.parse(storage.getItem(key)||'[]')
  check(Array.isArray(a)&&a.every(r=>r.chain===99901&&r.tx?.from===account&&r.pool===c.pool&&
   (r.hash===null||L.validHash(r.hash))&&L.validHash(r.payloadHash)&&
   [c.pool,c.controller,...V.tokens].includes(r.tx.to)),'HISTORY')
  return a
 }
 const pending=()=>rows().find(r=>!r.included)
 const write=a=>storage.setItem(key,encode(a))
 const save=row=>{
  const {data,...tx}=row.tx
  write([{...row,tx},...rows().filter(x=>x.nonce!==row.nonce)])
 }
 const reserve=p=>{
  check(!pending()&&!rows().some(r=>BigInt(r.nonce)>=BigInt(p.nonce)),'PENDING')
  const r={chain:99901,pool:c.pool,nonce:p.nonce,kind:p.name,tx:p.tx,hash:null,payloadHash:E.keccak256(p.tx.data),
   v:p.v,created:Date.now(),fees:p.fees}
  save(r)
  return r
 }
 const reject=r=>write(rows().filter(a=>a.hash||a.nonce!==r.nonce))
 return {rows,pending,save,reserve,reject}
}
function pending(account){
 if(!account||!C.pool)return false
 try{return Boolean(journal(account).pending())}catch{return true}
}
// Do not persist the four signatures. Recover canonical calldata from the chain
// and bind it back to the original hash before checking the two receipts.
async function receipt(rs,row,hash=row.hash){
 check(L.validHash(hash)&&(!row.hash||same(row.hash,hash)),'HASH')
 const txs=await Promise.all(rs.map(read=>read('eth_getTransactionByHash',[hash])))
 if(row.hash&&txs.every(x=>!x))return {...row,included:false,finalized:false,event:null,gas:null}
 check(txs.length===2&&txs.every(x=>x&&E.keccak256(x.input)===row.payloadHash),'PAYLOAD')
 const full={...row,tx:{...row.tx,data:txs[0].input}}
 const out=await M.receipt(rs,full,hash,D.event)
 return {...out,tx:row.tx}
}
async function handoff({review,next,wallet,store,valid,send}){
 D.fresh(review)
 check(valid()&&review.name===next.name&&review.nonce===next.nonce&&encode(review.tx)===encode(next.tx)&&
  (next.name==='approve'?encode(review.a)===encode(next.a):encode(review.v)===encode(next.v)),'CHANGED')
 const fee=G.within(review.fees.quote,next.fees.quote)
 const tx={...G.apply(next.tx,fee),chainId:E.toQuantity(99901),nonce:next.nonce}
 D.fresh(next)
 const attempt=store.reserve({...next,fees:{...next.fees,review:review.fees.quote}})
 let hash
 try{
  D.fresh(review);D.fresh(next)
 }catch(e){store.reject(attempt);throw e}
 try{
  hash=await send(wallet,{method:'eth_sendTransaction',params:[tx]})
  check(L.validHash(hash),'UNKNOWN')
 }catch(e){
  if(Number(e.code)===4001)store.reject(attempt)
  throw Error(Number(e.code)===4001?'REJECTED':'UNKNOWN')
 }
 store.save({...attempt,hash})
 return hash
}
function mount({section,t,state,exclusive,after}){
 const node=(parent,tag,txt,cls)=>{
  const n=document.createElement(tag)
  if(cls)n.className=cls
  if(txt)n.textContent=txt
  parent.append(n)
  return n
 }
 const root=node(section,'div')
 root.id='direct2311a'
 if(!D.active()){
  node(root,'small',t('Public swaps and opening proofs are offline. No automatic hedge.',
   'Swaps da pool pública e provas de abertura estão indisponíveis. Não há hedge automático.'))
  return ()=>{}
 }
 const rs=M.readers()
 node(root,'h3',t('Public pool · wallet-paid swap','Pool pública · swap com gas da carteira'))
 node(root,'small',t('You pay gas. No executor fee or automatic hedge. Buy and sell amounts are in WHYPE. Enter your USDC limit including the pool fee.',
  'Você paga o gas. Sem taxa de executor ou hedge automático. Informe a quantidade em WHYPE e o limite em USDC incluindo a taxa da pool.'))
 const bar=node(root,'div',null,'lp-buttons')
 const side=node(bar,'select')
 const titles={sell:t('Sell WHYPE','Vender WHYPE'),buy:t('Buy WHYPE','Comprar WHYPE'),
  approveOpening:t('Set first deposit limits','Autorizar limites do primeiro aporte'),
  prime:t('Verify opening price','Verificar preço de abertura'),reconcileAtomic:t('Refresh risk','Atualizar risco')}
 for(const [key,name] of Object.entries(titles))node(side,'option',name).value=key
 side.setAttribute('aria-label',t('Public market action','Operação da pool pública'))
 const field=()=>{const label=node(root,'label'),title=node(label,'span'),input=node(label,'input')
  input.inputMode='decimal';input.autocomplete='off';input.placeholder='0.00';return {label,title,input}}
 const size=field(),bound=field()
 size.title.textContent='WHYPE'
 const buttons=node(root,'div',null,'lp-buttons')
 const review=node(buttons,'button',t('Review public market','Revisar mercado público'),'primary')
 const recover=node(buttons,'button',t('Recover by hash','Recuperar pelo hash'))
 const status=node(root,'p')
 status.setAttribute('role','status')
 const feed=node(document.getElementById('activityFeed'),'div')
 feed.id='directActivity2311a';feed.hidden=true
 let epoch=0,scope='',owner=null,busy=false,controller,reading=false,last=0
 const verified=new Map()
 const setup=()=>{
  const trade=['sell','buy','approveOpening'].includes(side.value)
  size.label.hidden=bound.label.hidden=!trade
  size.title.textContent=side.value==='approveOpening'?t('Maximum WHYPE','Máximo em WHYPE'):'WHYPE'
  bound.title.textContent=side.value!=='sell'?t('Maximum USDC','Máximo em USDC'):t('Minimum USDC','Mínimo em USDC')
  let p
  try{p=owner&&journal(owner).pending()}catch{p=true}
  recover.hidden=!p||p===true||!!p.hash
  review.disabled=!owner||!!p||busy||state().busy||!navigator.locks
  recover.disabled=side.disabled=size.input.disabled=bound.input.disabled=busy
 }
 side.onchange=()=>{bound.input.value='';status.textContent='';setup()}
 function activity(){
  feed.hidden=!owner||state().tab!=='eventsTab'
  if(feed.hidden)return
  feed.replaceChildren()
  node(feed,'h3',t('Public market · wallet gas','Mercado público · gas da carteira'))
  for(const r of journal(owner).rows()){
   const v=verified.get(r.hash),a=v?.event
   const stage=!r.hash?t('Recover by hash','Recuperar pelo hash'):!v?.included?t('Pending verification','Pendente de verificação'):
    v.reverted?t('Reverted','Revertida'):v.finalized?t('Finalized','Finalizada'):t('Included','Incluída')
   const detail=[r.kind==='swapAtomic'?titles[r.v.buy?'buy':'sell']:titles[r.kind]||t('Approval','Aprovação'),stage]
   if(a?.id)detail.push(fmt(a.input,a.buy)+' → '+fmt(a.output,!a.buy),
    t('LP fee ','Taxa de LP ')+fmt(a.fee,true),t('Reserves ','Reservas ')+fmt(a.reserves[0],false)+' + '+fmt(a.reserves[1],true))
   if(a?.price)detail.push(fmt(a.price,true)+'/WHYPE')
   if(a?.amount)detail.push(fmt(a.amount,a.token===V.tokens[1]))
   if(v?.included)detail.push('#'+BigInt(v.block),v.gas?t('Gas paid ','Gas pago ')+E.formatEther(v.gas.chargedWei)+' HYPE':
    t('Gas unverified','Gas sem confirmação'))
   if(v?.gas?.deviation)detail.push(t('Check signed fee limits','Confira os limites assinados'))
   const line=node(feed,'div',detail.join(' · ')+' ')
   if(r.hash){const link=node(line,'a',short(r.hash)+' ↗');link.href='https://elysium.kinetiq.xyz/tx/'+r.hash
    link.rel='noopener noreferrer';link.target='_blank'}
  }
 }
 async function refresh(recovery=false){
  if(!owner||reading||busy||!navigator.locks||document.hidden)return
  const id=epoch,j=journal(owner),row=j.pending()||j.rows().find(r=>!verified.get(r.hash)?.finalized)
  if(!row||(!row.hash&&!recovery))return
  const lock=I.key(V,owner)
  reading=true
  try{
   const h=row.hash||await TxReview.ask({title:t('Recover by hash','Recuperar pelo hash'),input:true,
    rows:{Wallet:owner,Contract:row.tx.to,Nonce:row.nonce},label:t('Check','Verificar'),valid:()=>id===epoch})
   if(!h||id!==epoch)return
   const data=await receipt(rs,row,h)
   await navigator.locks.request(lock,{ifAvailable:true},async l=>{
    check(l&&epoch===id&&!busy&&j.rows().some(r=>r.nonce===row.nonce&&r.hash===row.hash),'CHANGED')
    j.save(data);verified.set(h,data)
    if(recovery)TxReview.finish(t('Transaction identified. Check Activity.','Transação identificada. Confira Atividade.'))
    if(data.included&&!row.included){
     status.textContent=data.reverted?t('Reverted. Check Activity.','Revertida. Confira Atividade.'):
      t('Included. Review the next action separately.','Incluída. Revise a próxima operação separadamente.')
     await after()
    }
    activity();setup()
   })
  }catch{
   if(recovery)TxReview.failure(Error(t('Cannot confirm this receipt.','Não foi possível confirmar o recibo.')))
   if(epoch===id)status.textContent=t('Receipt pending verification. Do not resend.','Recibo pendente de verificação. Não reenvie.')
  }finally{reading=false;last=Date.now()}
 }
 const problem=e=>({
  APPROVED:t('Both limits match. Verify the opening price next.','Os dois limites conferem. Agora verifique o preço de abertura.'),
  PRICE_LIMIT:t('Quote outside your USDC limit.','Cotação fora do limite em USDC.'),
  PROOFS_UNAVAILABLE:t('Fresh proofs are unavailable.','Provas recentes indisponíveis.'),
  EXPIRED:t('Proof expired. Review again.','Prova expirada. Revise novamente.'),
  REJECTED:t('Rejected by wallet.','Recusado na carteira.'),
  UNKNOWN:t('Submission uncertain. Recover by hash.','Envio incerto. Recupere pelo hash.'),
  PENDING:t('Check the pending operation.','Confira a operação pendente.'),
  GAS_REVIEW:t('Gas increased. Review again.','Gas aumentou. Revise novamente.'),
  GAS_BALANCE:t('Insufficient HYPE for gas.','HYPE insuficiente para o gas.')
 }[e.message]||t('Check the amounts, wallet, market state and proofs.','Confira valores, carteira, mercado e provas.'))
 async function run(){
  if(busy||review.disabled||document.getElementById('txReview').open)return
  const account=owner,id=epoch,wallet=window.ethereum,j=journal(owner),key=I.key(V,owner)
  const manual=L.journal(localStorage,99901,owner)
  const k=side.value,buy=k==='buy',trade=buy||k==='sell',prepare=k==='approveOpening',op=trade?'swapAtomic':k
  controller=new AbortController()
  const valid=()=>epoch===id&&owner===account&&state().account===account&&state().main&&state().tab==='readTab'&&
   !document.hidden&&window.ethereum===wallet&&D.active()
  const guard=()=>{
   check(valid()&&!j.pending()&&!manual.pending()&&!M.journal(localStorage,C,account).pending()&&
    !JSON.parse(localStorage.getItem(key)||'[]').some(r=>I.pending(r)&&!['APPROVAL_INCLUDED','INCLUDED'].includes(r.stage)),'PENDING')
  }
  const locked=async()=>{
   guard()
   const n=trade||prepare?amount(size.input.value,18):0n,limit=trade||prepare?amount(bound.input.value,6):0n
   const s=await M.snapshot(rs,account)
   guard()
   const p=prepare?D.openingAllowance(C,s,n,limit):await D.plan(rs,s,D.terms(C,s,op,buy,n,limit),controller.signal)
   check(p,'APPROVED')
   const first=await D.simulate(rs,p)
   guard()
   const {v,fees}=first,g=fees.quote,approval=p.name==='approve'
   const expires=Number(v.until)*1000-5000
   const rows={
    [t('Network','Rede')]:'Elysium · 99901',[t('Wallet','Carteira')]:account,
    [t('Public market','Mercado público')]:C.pool,[t('Destination','Destino')]:p.tx.to,
    ...(approval?{[t('Allowance','Aprovação')]:fmt(v.amount,v.token===V.tokens[1]),[t('Spender','Autorizado')]:v.spender||C.pool}:trade?{
     [t('Pay','Pagar')]:fmt(v.input,buy),[t('Receive','Receber')]:fmt(v.output,!buy),
     [bound.title.textContent]:fmt(limit,true),[t('LP fee included','Taxa de LP incluída')]:fmt(v.fee,true),
     [t('Executor fee','Taxa do executor')]:'0'}:k==='prime'?{[t('Opening','Abertura')]:fmt(v.price,true)+'/WHYPE'}:{}),
    [t('Gas estimate / limit','Estimativa / limite de gas')]:g.estimate+' / '+g.limit,
    [t('Price / max / priority in gwei','Preço / máximo / prioridade em gwei')]:[g.price,g.maxFee,g.priority].map(n=>E.formatUnits(n,9)).join(' / '),
    [t('Estimated / maximum HYPE','HYPE estimado / máximo')]:[g.projected,g.ceiling].map(n=>E.formatEther(n)).join(' / '),
    Nonce:first.nonce,[t('Review by','Revisar até')]:new Date(expires).toISOString()
   }
   const ok=await TxReview.ask({title:prepare?titles[k]:approval?t('Review market approval','Revisar aprovação do mercado'):titles[k],prepared:true,rows,
    notice:approval?t('Approval only. It remains until used or revoked.','Somente aprovação. Permanece até uso ou revogação.'):
     t('Reject gas increases. A revert can cost gas.','Recuse aumentos de gas. Reversões podem consumir gas.'),
    data:p.tx,visual:true,valid:()=>valid()&&Date.now()<expires,expires})
   if(!ok)return
   const [next,list,chain,nonce]=await Promise.all([D.simulate(rs,p),wallet.request({method:'eth_accounts'}),
    wallet.request({method:'eth_chainId'}),wallet.request({method:'eth_getTransactionCount',params:[account,'pending']})])
   guard()
   check(same(list?.[0],account)&&BigInt(chain)===99901n&&BigInt(nonce)===BigInt(first.nonce),'CHANGED')
   const h=await handoff({review:first,next,wallet,store:j,valid,send:TxReview.handoff})
   TxReview.finish(t('Submitted. Check Activity. ','Enviada. Confira a Atividade. ')+h)
  }
  await exclusive(async()=>{
   busy=true;setup()
   try{
    TxReview.start(t('Checking the public market','Consultando o mercado público'))
    await navigator.locks.request(key,{ifAvailable:true},async l=>{
     check(l,'PENDING')
     await navigator.locks.request(manual.key,{ifAvailable:true},async m=>{check(m,'PENDING');await locked()})
    })
   }catch(e){TxReview.failure(Error(problem(e)))}
   finally{busy=false;last=0;setup()}
  })
 }
 review.type=recover.type='button'
 review.onclick=()=>run().catch(e=>{status.textContent=problem(e)})
 recover.onclick=()=>refresh(true).catch(e=>{status.textContent=problem(e)})
 setInterval(()=>{if(owner&&Date.now()-last>5000&&!reading&&!busy){
  last=Date.now();refresh().catch(e=>{status.textContent=problem(e)})}},1800)
 return ()=>{
  const s=state(),now=s.main?[s.account,s.tab].join('/'):''
  if(now!==scope){
   scope=now;epoch++;controller?.abort();owner=s.main?s.account:null
   size.input.value=bound.input.value=status.textContent=''
   verified.clear();last=0;activity()
  }
  setup()
 }
}
module.exports={mount,pending,journal,handoff,receipt}
