'use strict'
// Only fixed, audited releases may select a financial path. There is no URL,
// browser storage, wallet RPC or relayer override for the approved deployment.
const E=require('ethers')
const live=typeof PROMMX_LIVE239!=='undefined'&&PROMMX_LIVE239
const releases=Object.freeze(live?{99901:Object.freeze({...require('../automation/live239/release.json'),canonicalInclusion:true})}:{})
let lastFee,inflight
function schedule(c){
 if(!c||globalThis.location?.origin!==c.origin)return null
 return lastFee?.until>Date.now()+500?lastFee:null
}
function pricing(c){
 const fresh=schedule(c)
 if(fresh)return Promise.resolve(fresh)
 if(inflight)return inflight
 if(globalThis.location?.origin!==c.origin)return Promise.reject(Error('ORIGIN'))
 inflight=transport(c,'/intent/fees').then(r=>{
  if(!r||r.chain!==c.chain||r.router!==c.router||r.at>Date.now()+1500||!Number.isSafeInteger(r.at)||
     !Number.isSafeInteger(r.until)||r.until>r.at+12000||r.until<=Date.now()||
     !Array.isArray(r.executorFees)||r.executorFees.length!==2||!r.executorFees.every((v,k)=>
     typeof v==='string'&&/^[1-9][0-9]{0,20}$/.test(v)&&BigInt(v)<=BigInt(c.executorFeeCaps[k])))throw Error('FEE_POLICY')
  lastFee={executorFees:Object.freeze([...r.executorFees]),until:r.until,feeExpiry:r.at+300000}
  return lastFee
 }).finally(()=>{inflight=null})
 return inflight
}
function anticipate(chain){
 const c=available(chain)
 if(c&&!document.hidden)pricing(c).catch(()=>{})
}
function display(x,input,buy,redraw){
 const c=available(x.chain)
 if(!c)return null
 const prices=schedule(c)
 if(!prices){pricing(c).then(redraw).catch(()=>{});return {waiting:true}}
 const start=performance.now(),fee=BigInt(prices.executorFees[+buy]),dp=buy?6:18
 const budget=E.parseUnits(input,dp)
 if(budget<=fee)throw Error('BUDGET')
 const size=require('./payment236.cjs').input(E.formatUnits(budget-fee,dp),buy,x).size
 history.record({indicative:performance.now()-start})
 return {size,label:E.formatUnits(fee,dp)+(buy?' USDC':' WHYPE')}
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
async function transport(c,url,body){
 const result=await fetch((c.relayOrigin||c.origin)+url,{method:body?'POST':'GET',redirect:'error',credentials:'omit',cache:'no-store',
  signal:AbortSignal.timeout(15000),...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
 if(result.status===404&&!body)return null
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
 const client=require('./intent239-ui.cjs')
 const prices=await pricing(c)
 const priced={...c,...prices}
 const ctx=connect(opts,priced)
 if(warm?.c===c)ctx.warm={...warm,c:priced}
 warm=null
 ctx.metrics=history
 try{
  const run=()=>client.perform(ctx,client.estimate(priced,opts.order,opts.view),opts.ui,opts.pt)
  const result=await navigator.locks.request(ctx.k,{ifAvailable:true},l=>{
   if(!l)throw Error('BUSY')
   return run()
  })
  if(result){
   const message=[result.stage,result.reason,result.hash||result.id].filter(Boolean).join(' · ')
   if(document.getElementById('txReview').open)opts.ui.finish(message,result.stage!=='FINALIZED')
   opts.notify(message)
  }
 }finally{ctx.providers.forEach(p=>p.destroy())}
}
function activity(box,c,owner,pt,ui,isCurrent,refresh){
 const profile=available(c.chain)
 if(!profile)return
 const {key,cancel,track,pending,finalReceipt}=require('./intent239-ui.cjs')
 const local=JSON.parse(localStorage.getItem(key(profile,owner))||'[]')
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
     const entry=await finalReceipt(profile,sources,hint.hash)
     if(!entry||!isCurrent()||entry.t.to!==profile.router||entry.r.status!==1||entry.t.value!==0n)continue
     const {iface,predict,erc}=require('./intent239.cjs')
     const logs=entry.r.logs.filter(l=>l.address===profile.router&&!l.removed).map(l=>iface.parseLog(l)).filter(l=>l?.name==='Settled')
     if(logs.length!==1)continue
     const e=logs[0].args
     if(e.owner!==dest||e.executor!==entry.r.from||e.authorization!==hint.id||e.trader!==predict(profile.router,profile.implementation,dest))continue
     const delta=token=>entry.r.logs.filter(l=>l.address===token&&!l.removed).map(l=>erc.parseLog(l)).filter(l=>l?.name==='Transfer')
      .reduce((n,{args:a})=>n+(a.to===dest?a.value:0n)-(a.from===dest?a.value:0n),0n)
     const changes=profile.tokens.map(delta),buy=changes[1]<0n
     if(changes[+buy]!==-e.spent||changes[+!buy]!==e.received)continue
     if(!isCurrent()||!box.isConnected||box.querySelector('a[href$="'+hint.hash+'"]'))continue
     const a=document.createElement('a'),d=document.createElement('div')
     d.textContent='Swap · '+(pt?'Finalizado':'Finalized')+' · '+E.formatUnits(e.spent,buy?6:18)+(buy?' USDC → ':' WHYPE → ')+
      E.formatUnits(e.received,buy?18:6)+(buy?' WHYPE · ':' USDC · ')
     a.href='https://elysium.kinetiq.xyz/tx/'+hint.hash
     a.textContent=hint.hash.slice(0,10)+' ↗';a.rel='noopener noreferrer';a.target='_blank'
     d.append(a)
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
  line.textContent=[new Date(x.at).toISOString(),x.id?'Swap':pt?'Aprovação':'Approval',x.stage,x.paid,x.received].filter(Boolean).join(' · ')
  if(pending(x)){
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
module.exports={anticipate,display,available,diagnostic,route,activity,prepare,history}
