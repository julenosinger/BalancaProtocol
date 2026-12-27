'use strict'
// Only fixed, audited releases may select a financial path. There is no URL,
// browser storage, wallet RPC or relayer override for the approved deployment.
const E=require('ethers')
const feeView=require('./fees2310.cjs')
const live=typeof PROMMX_LIVE239!=='undefined'&&PROMMX_LIVE239
const releases=Object.freeze(live?{99901:Object.freeze({...require('../automation/live239/release.json'),canonicalInclusion:true})}:{})
const parallel=typeof PROMMX_PARALLEL2311!=='undefined'&&PROMMX_PARALLEL2311
const stable=live&&['https://prommx-2311a-preview.julenosinger.workers.dev','https://prommx-2311b-preview.julenosinger.workers.dev'].includes(releases[99901].origin)
let lastFee,inflight,blockedUntil=0,controller,generation=0,failures=0
function detach(drop=false){
 // A frame is anonymous. Amount changes invalidate callbacks, never a POST.
 quoteClock=null
 warm=null
 if(!drop)return
 generation++
 controller?.abort()
 inflight=null
 lastFee=null
}
function nextRead(){return Math.max(0,blockedUntil-performance.now())}
function phase(state){
 if(stable&&typeof window!=='undefined')window.dispatchEvent(new CustomEvent('prommx-phase',{detail:state}))
}
const early=parallel?globalThis.prommxEarly2311:null
if(early)delete globalThis.prommxEarly2311
let usedEarly=false
function schedule(c){
 if(!c||globalThis.location?.origin!==c.origin)return null
 return lastFee?.until>Date.now()+500?lastFee:null
}
function pricing(c,renew=false){
 const fresh=!renew&&schedule(c)
 if(fresh)return Promise.resolve(fresh)
 if(inflight)return inflight
 if(globalThis.location?.origin!==c.origin)return Promise.reject(Error('ORIGIN'))
 if(performance.now()<blockedUntil)return Promise.reject(Error('QUOTE_BUSY'))
 const index=generation
 controller=stable?new AbortController():null
 inflight=transport(c,'/intent/fees',undefined,controller?.signal).then(r=>{
  if(index!==generation)throw Error('OBSOLETE')
  if(!r||r.chain!==c.chain||r.router!==c.router||r.at>Date.now()+1500||!Number.isSafeInteger(r.at)||
     !Number.isSafeInteger(r.until)||r.until>r.at+12000||r.until<=Date.now()||
     !Array.isArray(r.executorFees)||r.executorFees.length!==2||!r.executorFees.every((v,k)=>
     typeof v==='string'&&/^[1-9][0-9]{0,20}$/.test(v)&&BigInt(v)<=BigInt(c.executorFeeCaps[k])))throw Error('FEE_POLICY')
  const frame=require('../automation/live239/execution-price.cjs').validate(r.frame,Date.now())
  if(r.until>frame.until||r.at<frame.at)throw Error('V5_FRAME')
  if(r.until<=Date.now()+500)throw Error('QUOTE_STALE')
  if(stable){
   if(lastFee&&(frame.height<lastFee.frame.height||r.at<lastFee.frame.at||frame.height===lastFee.frame.height&&frame.hash!==lastFee.frame.hash))throw Error('QUOTE_STALE')
   if(r.until<=Date.now()+500||Number(frame.feed.time)*1000+15000<=Date.now()+500)throw Error('QUOTE_STALE')
   failures=0
  }
  lastFee={frame,gasEstimateWei:feeView.estimates(r.gasEstimateWei),executorFees:Object.freeze([...r.executorFees]),until:stable?Math.min(r.until,Number(frame.feed.time)*1000+15000):r.until,feeExpiry:r.at+300000}
  return lastFee
 }).catch(error=>{
  if(index!==generation)throw error
  if(stable){
   const floor=['QUOTE_BUSY','QUOTE_THROTTLED'].includes(error.message)?2200:900
   blockedUntil=performance.now()+Math.max(error.retryMs||0,Math.min(30000,floor*2**Math.min(5,failures++)))+Math.random()*250
  }else if(['QUOTE_BUSY','QUOTE_THROTTLED'].includes(error?.message))blockedUntil=performance.now()+2200
  throw error
 }).finally(()=>{if(index===generation)inflight=null})
 return inflight
}
function anticipate(chain){
 const c=available(chain)
 if(c&&!document.hidden)pricing(c).catch(()=>{})
}
// On 2311A quote-start already owns the anonymous GET. The first
// balanca-network event invalidates pre-selection work. Consume it only
// after that event selects the matching release, not on module import.
if(!stable&&live&&globalThis.document&&globalThis.location?.origin===releases[99901].origin&&
   location.search==='?v5=99901'&&location.hash==='#mainnet/overview')anticipate(99901)
let quoteClock
function display(x,input,buy,redraw,pt=false){
 const c=available(x.chain)
 if(!c)return null
 const prices=schedule(c),id=[x.chain,buy,input].join('/')
 if(!quoteClock||quoteClock.id!==id)quoteClock={id,start:performance.now(),cold:!prices}
 const sample=quoteClock
 if(!prices){
  if(sample.failed){
   quoteClock=null
   const cause=sample.failed
   if(cause==='THROTTLED')return {overBudget:pt?'O provedor limitou as leituras. Aguarde antes de atualizar.':'The provider limited reads. Wait before refreshing.'}
   if(cause==='COVERAGE')return {overBudget:pt?'Gas do executor insuficiente. Nenhuma assinatura necessária.':'Insufficient executor gas coverage. No signature needed.'}
   return {overBudget:(pt?'Cotação indisponível. Atualize o mercado. ':'Quote unavailable. Refresh the market. ')+cause}
  }
  // A new projection can arrive while the same amount is loading.
  // Use its redraw closure instead of one bound to a stale projection.
  sample.redraw=redraw
  if(!sample.queued){
   sample.queued=true
   pricing(c).then(()=>{if(quoteClock===sample){sample.queued=false;if(!schedule(c))sample.failed='STALE';sample.redraw()}}).catch(e=>{
    if(quoteClock===sample){
     history.record({priceFailure:performance.now()-sample.start})
     // One deferred repaint of the current indicative amount only. No
     // automatic review, wallet method, expired offer or signed POST here.
     if(['QUOTE_BUSY','QUOTE_THROTTLED'].includes(e?.message)&&!sample.deferred&&!document.hidden){
      sample.deferred=true
      setTimeout(()=>{
       if(quoteClock!==sample)return
       sample.queued=false
       if(!document.hidden)sample.redraw()
      },Math.ceil(Math.max(0,blockedUntil-performance.now()))+75)
      return
     }
     sample.failed=/^QUOTE_(THROTTLED|BUSY|TIMEOUT|STALE|INCONSISTENT|NO_MARKET|COVERAGE)$/.test(e?.message)?e.message.slice(6):'UNAVAILABLE'
     sample.redraw()
     if(quoteClock===sample)quoteClock=null
    }
   })
  }
  return {waiting:true}
 }
 const fee=BigInt(prices.executorFees[+buy]),dp=buy?6:18
 const budget=E.parseUnits(input.replace(',','.'),dp)
 if(budget<=fee)return {overBudget:feeView.tooSmall(buy,fee,pt),label:E.formatUnits(fee,dp)+(buy?' USDC':' WHYPE')}
 const size=require('./payment236.cjs').input(E.formatUnits(budget-fee,dp),buy,x).size
 const pool=require('../automation/live239/execution-price.cjs').quote(prices.frame,buy,size)
 const book=require('./live-model.cjs').indicative(x,size,buy)
 if(!book||!book.value||!book.fee){
  if(parallel){
   const info=require('./sale2311.cjs').duringDepth(x,buy,input,prices,Date.now())
   if(info)return info
  }
  throw Error('DEPTH')
 }
 const difference=pool.value-book.value
 const costs=feeView.breakdown({buy,size,fee,reference:pool.value,estimate:prices.gasEstimateWei?.[+buy]},pt)
 if(!sample.finished){
  sample.finished=true
  const record=()=>{
   if(quoteClock!==sample)return
   const ms=performance.now()-sample.start
   history.record({indicative:ms,[sample.cold?'indicativeCold':'indicativeWarm']:ms})
  }
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(record)
  else record()
 }
 return {size,pool,book,difference,costs,label:costs.feeText,until:prices.until}
}
// Indicative only. Neither the order builder nor the wallet receives this
// result. The full book, external floor, risk and consent checks still run.
async function firstSale(raw){
 const c=available(99901)
 if(!parallel||!c||globalThis.location?.origin!==c.origin)return null
 const a=await pricing(c)
 return require('./sale2311.cjs').indicative(raw,a,Date.now())
}
function available(chain){return releases[chain]}
function diagnostic({chain,view,order,owner,valid,ui,pt}){
 const t=(en,br)=>pt?br:en
 const q=view?.chain===chain&&view.atomic&&!require('./depth237a.cjs').stale(view)?
  require('./live-model.cjs').indicative(view,order.size,order.buy):null
 const shown=q&&!q.markOnly&&q.fee!=null
 const unavailable=t('Unavailable','Indisponível')
 const unconfigured=t('Not deployed','Sem implantação')
 const title=t('Swap intent · review only','Intenção de swap · somente revisão')
 const amount=(n,usdc)=>E.formatUnits(n,usdc?6:18)+(usdc?' USDC':' WHYPE')
 const rows={
  [t('Network','Rede')]:chain,
  [t('You pay up to','Pagamento máximo')]:amount(order.budget,order.buy),
  [t('Indicative output','Saída indicativa')]:shown?amount(order.buy?order.size:q.value,!order.buy):unavailable,
  [t('Indicative pool fee','Taxa indicativa da pool')]:shown?amount(q.fee,true):unavailable,
  [t('Minimum received','Recebimento mínimo')]:t('No authorized limit','Sem limite autorizado'),
  [t('Executor and fee','Executor e taxa')]:unconfigured,
  Gas:t('No transaction','Sem transação'),
  [t('Recipient','Destinatário')]:owner||t('Wallet disconnected','Carteira desconectada'),
  AMM:view?.chain===chain&&view.atomic?view.market?.address||unavailable:unavailable,
  [t('Personal adapter','Adaptador pessoal')]:unconfigured,
  [t('Market','Mercado')]:view?.market?.paused?t('Paused','Pausado'):t('Read only','Somente leitura')
 }
 const notice=t('Preview only. Settlement is disabled. No approval, signature or transaction will be requested.',
  'Somente prévia. Liquidação desativada. Nenhuma aprovação, assinatura ou transação será solicitada.')
 ui.start(title)
 // A completed status dialog has no confirm action or evidence timer.
 const root=document.getElementById('txReview'),dl=root.querySelector('dl')
 for(const [name,value] of Object.entries(rows)){
  const dt=document.createElement('dt'),dd=document.createElement('dd')
  dt.textContent=name;dd.textContent=String(value);dl.append(dt,dd)
 }
 ui.finish(notice)
 return {stage:'DISABLED'}
}
async function transport(c,url,body,signal){
 const pre=early&&!usedEarly&&!body&&url==='/intent/fees'
 if(pre)usedEarly=true
 const initial=pre?await early.start:null
 const result=initial&&initial.url===c.origin+url&&(!initial.ok||Number(initial.headers.get('X-Quote-Until'))>Date.now()+500)?initial:await fetch((c.relayOrigin||c.origin)+url,{method:body?'POST':'GET',redirect:'error',credentials:'omit',cache:'no-store',
  signal:signal?AbortSignal.any([signal,AbortSignal.timeout(stable?7500:15000)]):AbortSignal.timeout(15000),...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
 if(result.status===404&&!body)return null
 if(!result.ok&&url==='/intent/fees'&&!body){
  const reason=await result.json().catch(()=>null)
  const code=reason?.error||(result.status===429?'THROTTLED':result.status===409?'BUSY':'UNAVAILABLE')
  const retry=result.headers?.get('retry-after')||'0'
  const ms=/^[0-9]+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()
  throw Object.assign(Error('QUOTE_'+String(code)),{retryMs:Number.isFinite(ms)?Math.max(0,ms):0})
 }
 if(!result.ok)throw Error('RELAY_'+result.status)
 return result.json()
}
const history=require('./latency239.cjs').history()
let warm
function reader(url,c){
 const req=new E.FetchRequest(url)
 req.timeout=5500
 return new E.JsonRpcProvider(req,c.chain,{cacheTimeout:-1,batchMaxCount:new URL(url).hostname==='rpc.elysium.kinetiq.xyz'?1:16})
}
function prepare(chain,owner,buy,provider){
 const c=available(chain)
 if(!c||!owner||!provider||typeof buy!=='boolean')return
 pricing(c).catch(()=>{})
 if(warm&&warm.c===c&&warm.owner===owner&&warm.buy===buy&&warm.provider===provider&&performance.now()-warm.start<1300)return
 const rpc=reader(c.rpc[0],c)
 const read=require('./intent239-ui.cjs').statusAt(rpc,c,owner,buy).catch(()=>null).finally(()=>rpc.destroy())
 warm={c,owner,buy,provider,start:performance.now(),read}
}
function connect(opts,c){
 const {session}=require('./intent239-ui.cjs')
 const providers=c.rpc.map(url=>reader(url,c))
 return session({...opts,c,providers,store:localStorage,remote:{
  add:packet=>transport(c,'/intent',packet),status:id=>transport(c,'/intent/'+id)}})
}
async function route(opts){
 const c=available(opts.chain)
 if(!c)return diagnostic(opts)
 if(!opts.owner||!opts.valid())throw Error('ACCOUNT')
 if(stable){
  const M=require('./lp2311-model.cjs')
  if(M.enabled()&&(M.journal(localStorage,M.C,opts.owner).pending()||require('./direct2311a.cjs').pending(opts.owner)))throw Error('PENDING')
 }
 const client=require('./intent239-ui.cjs')
 const reviewStart=opts.reviewStart??performance.now()
 // On a cold review overlap the independent public state and fee reads.
 // openingState still checks block number, hash, chain, account and side.
 if(!schedule(c)&&globalThis.location?.origin===c.origin)prepare(opts.chain,opts.owner,opts.order.buy,opts.provider)
 const prices=await pricing(c)
 if(!opts.valid())throw Error('ACCOUNT')
 const fee=BigInt(prices.executorFees[+opts.order.buy])
 if(opts.order.budget<=fee)throw Error(feeView.tooSmall(opts.order.buy,fee,opts.pt))
 const priced={...c,...prices}
 if(!prices.frame)throw Error('V5_FRAME')
 const ctx=connect(opts,priced)
 if(warm?.c===c)ctx.warm={...warm,c:priced}
 warm=null
 if(stable)ctx.phase=phase
 if(parallel)ctx.recheck=async intent=>{
  const active=await pricing(c),k=+intent.buy
  const pool=require('../automation/live239/execution-price.cjs').quote(active.frame,intent.buy,BigInt(intent.size))
  if(stable){
   const current=opts.latest?opts.latest():opts.view
   const book=current&&require('./live-model.cjs').indicative(current,BigInt(intent.size),intent.buy)
   if(!current?.atomic||current.chain!==c.chain||current.market?.address!==c.amm||current.market.paused!==false||
    current.market.fee!==10n||require('./depth237a.cjs').stale(current)||!book?.fee||
    (!intent.buy&&(pool.value*10000n<book.value*9950n||pool.fee*10000n>book.fee*10050n+9999n))||
    active.until<=Date.now()+500)throw Error('QUOTE_STALE')
  }
  if(!opts.valid()||active.executorFees[k]!==String(intent.executorFee)||pool.fee>BigInt(intent.maxPoolFee)||
     (intent.buy?pool.value+BigInt(intent.executorFee)>BigInt(intent.maxIn):pool.value<BigInt(intent.minOut)))
   throw Error(opts.pt?'A cotação mudou. Revise os limites.':'Quote changed. Review the limits again.')
  return active.until
 }
 ctx.metrics=history
 ctx.reviewStart=reviewStart
 try{
  phase('Reviewing')
  const run=()=>client.perform(ctx,client.estimate(priced,opts.order,opts.view),opts.ui,opts.pt)
  const result=await navigator.locks.request(ctx.k,{ifAvailable:true},l=>{
   if(!l)throw Error('BUSY')
   return run()
  })
  if(result){
   if(result.id)phase(({INCLUDED:'Included',FINALIZED:'Finalized',REVERTED:'Reverted',ATTEMPT_REVERTED:'Reverted',PENDING:'Submitted'})[result.stage]||'')
   const message=[result.stage,result.reason,result.hash||result.id].filter(Boolean).join(' · ')
   if(document.getElementById('txReview').open)opts.ui.finish(message,result.stage!=='FINALIZED')
   opts.notify(message)
  }
 }finally{phase('');ctx.providers.forEach(p=>p.destroy())}
}
const watches=new Map()
function watch(id,run){
 const old=watches.get(id)
 if(old){old.run=run;return}
 const job={run,delay:1000}
 watches.set(id,job)
 async function poll(){
  const fn=job.run
  let keep=true
  try{keep=await fn()}catch{}
  if(!keep&&job.run===fn){watches.delete(id);return}
  job.delay=Math.min(job.delay*2,20000)
  setTimeout(poll,job.delay)
 }
 setTimeout(poll,job.delay)
}
function activity(box,c,owner,pt,ui,isCurrent,refresh){
 const profile=available(c.chain)
 if(!profile)return
 const {key,cancel,track,pending,finalReceipt}=require('./intent239-ui.cjs')
 let local=[]
 try{
  const saved=JSON.parse(localStorage.getItem(key(profile,owner))||'[]')
  const codec=require('./intent239.cjs')
  if(Array.isArray(saved))local=saved.filter(x=>{
   try{
    if(!Number.isSafeInteger(x?.at)||!Number.isFinite(new Date(x.at).valueOf())||typeof x.uid!=='string'||
       typeof x.stage!=='string'||x.intent?.owner!==owner||x.intent.market!==profile.amm)return false
    const id=codec.encode(profile,x.intent).digest
    return x.id?x.id===id:x.amount==='0'||x.amount===x.intent.maxIn
   }catch{return false}
  })
 }catch{}
 // A corrupt entry must not suppress canonical history. Never mutate the execution journal here.
 // Remote results supply only candidate tx hashes. Rebuild every displayed
 // entry on two finalized canonical chains, including in a fresh browser.
 if(owner&&E.isAddress(owner)){
  const dest=E.getAddress(owner)
  const seen=new Set(local.map(x=>x.id).filter(Boolean))
  const scan=async()=>{
   const rows=await transport(profile,'/intent/activity/'+dest)
   if(!isCurrent()||!Array.isArray(rows))return
   const sources=profile.rpc.map(url=>reader(url,profile))
   try{
    for(const hint of rows.slice(-50).reverse()){
     if(!isCurrent()||!box.isConnected)return
     if(!E.isHexString(hint.hash,32)||seen.has(hint.id))continue
     const entry=await finalReceipt(profile,sources,hint.hash).catch(()=>null)
     if(!entry||!isCurrent()||entry.t.to!==profile.router||entry.r.status!==1||entry.t.value!==0n)continue
     const {iface,predict,erc}=require('./intent239.cjs')
     const logs=entry.r.logs.filter(l=>l.address===profile.router&&!l.removed).map(l=>iface.parseLog(l)).filter(l=>l?.name==='Settled')
     if(logs.length!==1)continue
     const e=logs[0].args
     if(e.owner!==dest||e.executor!==entry.r.from||e.authorization!==hint.id||e.trader!==predict(profile.router,profile.implementation,dest))continue
     const delta=token=>entry.r.logs.filter(l=>l.address===token&&!l.removed).map(l=>erc.parseLog(l)).filter(l=>l?.name==='Transfer')
      .reduce((n,{args:a})=>n+(a.to===dest?a.value:0n)-(a.from===dest?a.value:0n),0n)
     const changes=profile.tokens.map(delta),buy=changes[1]<0n
     if(e.spent<=0n||e.received<=0n||changes[+buy]!==-e.spent||changes[+!buy]!==e.received)continue
     if(e.executor!==dest&&e.executorFee>0n){
      const credit=entry.r.logs.filter(l=>l.address===profile.tokens[+buy]&&!l.removed)
       .map(l=>erc.parseLog(l)).filter(l=>l?.name==='Transfer')
       .reduce((n,{args:t})=>n+(t.to===e.executor?t.value:0n)-(t.from===e.executor?t.value:0n),0n)
      if(credit!==e.executorFee)continue
     }
     if(!isCurrent()||!box.isConnected||box.querySelector('a[href$="'+hint.hash+'"]'))continue
     const a=document.createElement('a'),d=document.createElement('div')
     d.textContent='Swap · '+(pt?'Finalizado':'Finalized')+' · '+E.formatUnits(e.spent,buy?6:18)+(buy?' USDC → ':' WHYPE → ')+
      E.formatUnits(e.received,buy?18:6)+(buy?' WHYPE · ':' USDC · ')
     a.href='https://elysium.kinetiq.xyz/tx/'+hint.hash
     a.textContent=hint.hash.slice(0,10)+' ↗';a.rel='noopener noreferrer';a.target='_blank'
     d.append(a)
     const detail=feeView.receiptText({id:hint.id,buy,poolFee:String(e.poolFee),executorFee:String(e.executorFee),
      gasUsed:String(entry.r.gasUsed),gasLimit:String(entry.t.gasLimit),effectivePrice:String(entry.r.gasPrice),block:entry.r.blockNumber,blockTime:entry.blockTime,gas:String(entry.r.fee)},pt)
     if(detail)d.append(' · '+detail)
     d.title=dest
     // The host hides a fresh browser's empty history before either RPC
     // returns. Reveal only verified entries from the same active context.
     if(!isCurrent()||!box.isConnected)return
     box.append(d);box.hidden=false;seen.add(e.authorization)
    }
   }finally{sources.forEach(p=>p.destroy())}
  }
  scan().catch(()=>{})
 }
 for(const x of local){
  if(x.intent?.owner!==owner||x.intent.market!==profile.amm)continue
  const line=document.createElement('div')
  const name={PENDING:['Pending','Pendente'],INCLUDED:['Included','Incluída'],FINALIZED:['Finalized','Finalizada'],
   REVERTED:['Failed','Falhou'],ATTEMPT_REVERTED:['Attempt failed','Tentativa falhou'],CANCELLED:['Cancelled','Cancelada'],
   EXPIRED:['Expired','Expirada'],APPROVED:['Approved','Aprovada'],APPROVAL_INCLUDED:['Included','Incluída']}
  line.textContent=[new Date(x.at).toISOString(),x.id?'Swap':pt?'Aprovação':'Approval',name[x.stage]?.[+!!pt]||x.stage,x.paid,x.received].filter(Boolean).join(' · ')
  line.title=owner
  if(['INCLUDED','FINALIZED','APPROVAL_INCLUDED','APPROVED','ATTEMPT_REVERTED','REVERTED'].includes(x.stage)&&E.isHexString(x.hash,32)){
   const detail=feeView.receiptText({...x,buy:x.intent.buy},pt)
   if(detail)line.append(' · '+detail)
  }
  if(pending(x)){
   if(navigator.locks&&x.uid)watch(key(profile,owner)+'/'+x.uid,async()=>{
    const valid=()=>isCurrent()&&box.isConnected&&box.contains(line)
    if(!valid())return false
    if(document.hidden)return true
    return navigator.locks.request(key(profile,owner),{ifAvailable:true},async lock=>{
     if(!lock||!valid())return valid()
     const ctx=connect({owner,valid,refresh:async()=>{}},profile)
     try{
      const current=ctx.records().find(r=>r.uid===x.uid)
      if(!pending(current)){if(valid())await refresh();return false}
      const result=await track(ctx,current)
      if(valid()&&(result.stage!==x.stage||result.hash!==x.hash||result.reason!==x.reason))await refresh(result)
      return valid()&&pending(result)
     }finally{ctx.providers.forEach(p=>p.destroy())}
    })
   })
   const manage=async operation=>{
    const provider=window.ethereum
    const valid=()=>isCurrent()&&provider===window.ethereum&&box.contains(line)
    const ctx=connect({provider,owner,valid,refresh},profile)
    try{
     await navigator.locks.request(ctx.k,{ifAvailable:true},async lock=>{
      if(!lock||!valid())throw Error('BUSY')
      const current=ctx.records().find(v=>v.uid===x.uid)
      if(!pending(current))return refresh()
      const result=await track(ctx,current)
      if(!pending(result)||!valid())return
      if(operation==='cancel')return cancel(ctx,result,ui,pt)
      await refresh()
     })
    }catch(e){ui.failure(e)}
    finally{ctx.providers.forEach(p=>p.destroy())}
   }
   const button=(action,label)=>{
    const b=document.createElement('button')
    b.type='button';b.textContent=label;b.onclick=()=>manage(action)
    line.append(' ',b)
   }
   button('check',pt?'Conferir na rede':'Check on-chain')
   if(x.id&&!x.cancelHash&&x.stage!=='INCLUDED')button('cancel',pt?'Revisar cancelamento':'Review cancellation')
  }
  for(const hash of [x.hash,x.cancelHash].filter(h=>E.isHexString(h,32))){
   const a=document.createElement('a')
   a.href=(c.chain===99801?'https://testnet.elysium.kinetiq.xyz':'https://elysium.kinetiq.xyz')+'/tx/'+hash
   a.textContent=hash.slice(0,10)+' ↗';a.target='_blank';a.rel='noopener noreferrer';line.append(' ',a)
  }
  box.append(line)
 }
}
module.exports={stable,detach,pricing,schedule,nextRead,anticipate,display,firstSale,available,diagnostic,route,activity,prepare,history}
