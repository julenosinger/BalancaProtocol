'use strict'
const E=require('ethers')
const feeView=require('./fees2310.cjs')
const {check,verifyNow,feeFor,terms,encode,erc,iface,predict}=require('./intent239.cjs')
const abi=new E.Interface(['function paused() view returns(bool)','function nonces(address) view returns(uint256)'])
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const busy=new Set()
const Gas=require('./gas2311.cjs')
const dynamic=typeof PROMMX_PARALLEL2311!=='undefined'&&PROMMX_PARALLEL2311
const adaptive=ctx=>dynamic&&ctx.c.origin==='https://prommx-2311b-preview.julenosinger.workers.dev'
async function walletGas(ctx,tx,previous=null){
 const {c,providers}=ctx
 if(dynamic){
  if(adaptive(ctx))check(providers.length===2&&providers[0]!==providers[1],'GAS_RPC')
  const g=await Gas.quote({previous,chain:c.chain,rpc:providers.map(p=>async(m,args)=>{
   try{return await p.send(m,args)}catch{throw Error('GAS_RPC')}
  }),tx,
   capUnits:c.approvalGasCap,capPrice:c.approvalPriceCap,
   capWei:adaptive(ctx)?BigInt(c.approvalGasCap)*BigInt(c.approvalPriceCap):null})
  return {g,limit:BigInt(g.limit),cost:BigInt(g.ceiling),envelope:Gas.apply(tx,g)}
 }
 const rpc=providers[0]
 const [estimate,fees]=await Promise.all([rpc.estimateGas(tx),feeData(rpc,c)])
 const limit=(estimate*115n+99n)/100n,cost=limit*fees.maxFeePerGas
 check(fees.maxFeePerGas>0n&&fees.maxPriorityFeePerGas!=null&&limit<=BigInt(c.approvalGasCap)&&fees.maxFeePerGas<=BigInt(c.approvalPriceCap),'GAS')
 return {limit,cost,envelope:{gas:E.toQuantity(limit),maxFeePerGas:E.toQuantity(fees.maxFeePerGas),maxPriorityFeePerGas:E.toQuantity(fees.maxPriorityFeePerGas)}}
}
function quoteRows(g,t){
 return g?{[t('Gas estimate / limit','Gas estimado / limite')]:g.estimate+' / '+g.limit,
  [t('Gas price · gwei','Preço do gas · gwei')]:E.formatUnits(g.price,9),
  ...(!g.legacy?{[t('Max fee / priority · gwei','Taxa máxima / prioridade · gwei')]:E.formatUnits(g.maxFee,9)+' / '+E.formatUnits(g.priority,9)}:{}),
  [t('Projected gas cost','Custo estimado de gas')]:E.formatEther(g.projected)+' HYPE'}:{}
}
// Reuse the open modal only after ask has resolved. Each pass gets a fresh
// confirmation and full revalidation. No journal entry or send inside this loop.
async function consentGas(ctx,tx,ui,t,ask,initial,review,inspect){
 const {valid,provider}=ctx,renew=adaptive(ctx),expires=Date.now()+180000
 const labels={limit:t('limit','limite'),maxFee:t('max fee','taxa máxima'),priority:t('priority','prioridade'),ceiling:t('total cap','teto total')}
 let plan=initial,changes=[],previous
 for(let attempt=0;attempt<3;attempt++){
  check(valid()&&(!renew||typeof window==='undefined'||provider===window.ethereum),'ACCOUNT')
  check(Date.now()<expires,'REVIEW_EXPIRED')
  const updated=attempt>0
  if(updated)ui.start(review.title,true)
  const notice=updated?t('Gas increased','O gas aumentou')+' ('+changes.map(k=>labels[k]).join(', ')+'). '+
   t('Confirm the updated limits. ','Confirme os limites atualizados. '):''
  const data={...tx,...plan.envelope}
  const ok=await ask({title:review.title,valid,visual:true,expires,prepared:updated,data,notice:notice+review.notice,
   rows:{...review.rows,...quoteRows(plan.g,t),
    ...(updated?{[t('Previous gas cap','Teto anterior de gas')]:E.formatEther(previous.cost)+' HYPE'}:{}),
    [review.maximum]:E.formatEther(plan.cost)+' HYPE'}})
  if(!ok)return null
  const action=performance.now()
  const [state,current]=await Promise.all([inspect(),dynamic?walletGas(ctx,tx,renew?plan.g:null):null])
  check(valid()&&(!renew||typeof window==='undefined'||provider===window.ethereum),'ACCOUNT')
  check(Date.now()<expires,'REVIEW_EXPIRED')
  if(renew)check(performance.now()-action<15000,'GAS_STALE')
  if(state.skip)return {state,action,current,expires}
  if(dynamic){
   check(state.gas>=current.cost,'INSUFFICIENT_GAS_BALANCE')
   changes=renew?Gas.increases(plan.g,current.g):[]
   if(changes.length){
    check(attempt<2,t('Gas keeps changing. Start a new review. No wallet request sent.',
     'O gas continua variando. Abra nova revisão. Nenhum pedido enviado à carteira.'))
    previous=plan
    plan=current
    continue
   }
   Gas.within(plan.g,current.g)
  }
  Object.assign(tx,dynamic?current.envelope:plan.envelope)
  return {state,action,current,expires}
 }
 throw Error('REVIEW_EXPIRED')
}
async function feeData(rpc,c){
 if(!c.canonicalInclusion)return rpc.getFeeData()
 const h=await rpc.getBlock('latest')
 check(h.baseFeePerGas>0n&&h.baseFeePerGas+1000000n<=BigInt(c.approvalPriceCap),'GAS')
 return {maxFeePerGas:BigInt(c.approvalPriceCap),maxPriorityFeePerGas:1000000n}
}
const key=(c,owner)=>['prommx239',c.chain,c.router,owner].join('/')
const hash=x=>E.isHexString(x,32)&&x!==E.ZeroHash
function label(n,usdc){return E.formatUnits(n,usdc?6:18)+(usdc?' USDC':' WHYPE')}
function estimate(c,order,view){
 const fee=feeFor(c,order.buy),bps=BigInt(c.slippageBps)
 check(bps>=0n&&bps<=100n&&fee>=0n&&order.budget>fee,'BUDGET')
 check(view?.chain===c.chain&&view.market?.address===c.amm&&view.market.paused===false&&
  view.market.fee===10n&&!require('./depth237a.cjs').stale(view),'MARKET')
 const buy=order.buy,budget=order.budget-fee
 const size=buy?require('./payment236.cjs').input(E.formatUnits(budget,6),true,view).size:budget
 const q=require('./live-model.cjs').indicative(view,size,buy)
 check(q&&!q.markOnly&&q.value>0n&&q.fee>0n,'DEPTH')
 if(c.frame){
  check(bps===50n,'SLIPPAGE')
  const model=require('../automation/live239/execution-price.cjs')
  const pool=model.quote(c.frame,buy,BigInt(size)),verified=model.protect(pool,{
   value:q.value,minimum:buy?size:(q.value*9950n+9999n)/10000n,maximum:buy?q.value*10050n/10000n:size,
   maxPoolFee:(q.fee*10050n+9999n)/10000n
  },buy)
  const cap=verified.maximum<budget?verified.maximum:budget
  check(!buy||verified.value<=cap,'BUDGET')
  return {buy,budget:cap+fee,size,minOut:verified.minimum,maxPoolFee:verified.maxPoolFee,slippageBps:bps,
   poolFee:verified.fee,priceImpact:model.impact(verified),
   reference:verified.value,book:verified.external,difference:verified.value-verified.external}
 }
 const limit=q.value*(10000n+bps)/10000n
 const cap=buy&&limit<budget?limit:budget
 check(!buy||q.value<=cap,'BUDGET')
 return {buy,budget:cap+fee,size,minOut:buy?size:(q.value*(10000n-bps)+9999n)/10000n,
  maxPoolFee:(q.fee*(10000n+bps)+9999n)/10000n,slippageBps:bps}
}
async function statusAt(rpc,c,owner,buy,anchor){
 const trader=predict(c.router,c.implementation,owner),token=c.tokens[+buy]
 const b=anchor??await rpc.getBlock('latest'),opts={blockTag:b.number}
 check(Math.abs(Date.now()-b.timestamp*1000)<15000,'STALE_BLOCK')
 const f=new E.Contract(c.router,iface,rpc),a=new E.Contract(c.amm,abi,rpc),t=new E.Contract(token,erc,rpc)
 const [chain,code,impl,market,address,nonce,marketNonce,paused,balance,allowance,dp,gas]=await Promise.all([
  rpc.send('eth_chainId',[]),rpc.getCode(c.router,b.number),rpc.getCode(c.implementation,b.number),f.pool(opts),
  f.traderFor(owner,opts),f.nonces(owner,opts),a.nonces(trader,opts),a.paused(opts),t.balanceOf(owner,opts),
  t.allowance(owner,trader,opts),t.decimals(opts),rpc.getBalance(owner,b.number)])
 check(Number(chain)===c.chain&&E.keccak256(code)===c.codeHash&&E.keccak256(impl)===c.implementationHash&&
  market===c.amm&&trader===address&&Number(dp)===(buy?6:18)&&!paused&&(await rpc.getBlock(b.number)).hash===b.hash,'RELEASE')
 return {nonce,marketNonce,paused,balance,allowance,gas,timestamp:b.timestamp,block:b.number,anchor:b.hash,trader}
}
// Reuse only for opening a review, on the same release, owner, side,
// provider, chain, latest block number and canonical hash. Never consume
// a warm snapshot after confirmation or to validate an actual signature.
async function openingState(ctx,buy){
 const {c,owner,providers}=ctx,rpc=providers[0],warm=ctx.warm
 ctx.warm=null
 if(warm&&warm.c===c&&warm.owner===owner&&warm.buy===buy&&warm.provider===ctx.provider){
  const cached=await warm.read
  if(cached&&Number.isFinite(cached.timestamp)&&Math.abs(Date.now()-cached.timestamp*1000)<10000){
   const [head,n]=await Promise.all([rpc.getBlock('latest'),rpc.send('eth_chainId',[])])
   check(Number(n)===c.chain,'CHAIN')
   if(cached.anchor&&head?.number===cached.block&&head.hash===cached.anchor&&head.timestamp===cached.timestamp)return cached
   // Reuse the head we just obtained for a fresh read. The exact block
   // is pinned and rechecked in statusAt, including the chain and hash.
   if(head?.hash)return statusAt(rpc,c,owner,buy,head)
  }
 }
 return statusAt(rpc,c,owner,buy)
}
async function finalReceipt(c,providers,txHash,canonical=false){
 check(providers.length===2&&providers[0]!==providers[1]&&hash(txHash),'RPC')
 const rows=await Promise.all(providers.map(async p=>{
  const [chain,r]=await Promise.all([p.send('eth_chainId',[]),p.getTransactionReceipt(txHash)])
  check(Number(chain)===c.chain,'CHAIN')
  if(!r)return null
  const [b,f,t]=await Promise.all([p.getBlock(r.blockNumber),p.getBlock('finalized'),p.getTransaction(txHash)])
  check(r.hash===txHash&&b?.hash===r.blockHash&&b.transactions[r.index]===txHash&&t?.blockHash===b.hash&&t.chainId===BigInt(c.chain),'REORG')
  if(!f||(!canonical&&f.number<b.number))return null
  return {r,t,final:f.number>=b.number,blockTime:b.timestamp}
 }))
 if(!rows.every(Boolean))return null
 const [a,b]=rows
 check(a.r.blockHash===b.r.blockHash&&a.r.status===b.r.status&&a.t.data===b.t.data&&
  a.blockTime===b.blockTime&&a.r.gasUsed===b.r.gasUsed&&a.r.fee===b.r.fee&&
  JSON.stringify(a.r.logs)===JSON.stringify(b.r.logs),'DISAGREEMENT')
 return {...a,final:a.final&&b.final}
}
// A contract wallet may bundle an approval or a cancellation. Trust only
// the canonical event emitted by the pinned token/router for that owner.
// For conventional accounts still require the exact direct transaction.
async function contractAt(providers,owner,height){
 const [a,b]=await Promise.all(providers.map(p=>p.getCode(owner,height)))
 check(a===b&&E.isHexString(a,true),'ACCOUNT_CODE')
 return a!=='0x'
}
// Treat the relay as a hint, never as a source of finality. Look for an
// independent fill, cancellation or lost approval even after a reload.
async function discover(ctx,row){
 const {providers,c,owner,save,valid}=ctx,i=row.intent
 check(i.owner===owner&&(!row.id||encode(c,i).digest===row.id),'OWNER')
 const heights=await Promise.all(providers.map(async rpc=>{
  check(Number(await rpc.send('eth_chainId',[]))===c.chain,'CHAIN')
  return (await rpc.getBlock('finalized')).number
 }))
 const end=Math.min(...heights)
 const start=row.cursor??row.startBlock
 if(!Number.isSafeInteger(start)||start<0||end<start)return row
 const stop=Math.min(end,start+999)
 const filters=row.id?[
  {address:c.router,topics:iface.encodeFilterTopics('Settled',[row.id,null,owner])},
  {address:c.router,topics:iface.encodeFilterTopics('Cancelled',[owner,i.nonce])}
 ]:[{address:i.tokenIn,topics:erc.encodeFilterTopics('Approval',[owner,i.trader])}]
 const scan=async rpc=>{
  const ref=await rpc.getBlock(stop)
  const rows=await Promise.all(filters.map(async filter=>(await rpc.getLogs({...filter,fromBlock:start,toBlock:stop}))
   .filter(l=>!l.removed&&(row.id||erc.parseLog(l)?.args.value===BigInt(row.amount)))
   .map(l=>l.transactionHash)))
  const nonce=row.id?String(await new E.Contract(c.router,iface,rpc).nonces(owner,{blockTag:stop})):null
  check(ref.hash===(await rpc.getBlock(stop)).hash,'REORG')
  return {anchor:ref.hash,time:ref.timestamp,nonce,rows}
 }
 const [a,b]=await Promise.all(providers.map(scan))
 check(valid()&&a&&b&&JSON.stringify(a)===JSON.stringify(b),'DISAGREEMENT')
 if(a.rows[1]?.length){
  const hash=a.rows[1][0],done=await finalReceipt(c,providers,hash)
  check(done?.r.status===1&&done.r.logs.some(l=>{
   if(l.address!==c.router||l.removed)return false
   const ev=iface.parseLog(l)
   return ev?.name==='Cancelled'&&ev.args.owner===owner&&ev.args.nonce===BigInt(i.nonce)
  }),'CANCEL_EVENT')
  const direct=done.t.from===owner&&done.t.to===c.router&&done.t.value===0n&&
   done.t.data===iface.encodeFunctionData('cancel',[i.nonce])
  check(direct||await contractAt(providers,owner,done.r.blockNumber),'CANCEL_TRANSACTION')
  Object.assign(row,{stage:'CANCELLED',cancelHash:hash,cancelGas:String(done.r.fee),block:done.r.blockNumber})
 }else if(a.rows[0].length){
  check(a.rows[0].length===1,'AMBIGUOUS')
  row.hash=a.rows[0][0];row.stage='PENDING'
 }else if(row.id&&a.time>=Number(i.expires)&&a.nonce===i.nonce)row.stage='EXPIRED'
 else row.cursor=stop+1
 if(!valid())return row
 save(row)
 if(a.rows[0].length&&row.hash&&row.stage==='PENDING')return track(ctx,row)
 if(!pending(row))await ctx.refresh(row)
 return row
}
async function track(ctx,row){
 const {c,providers,remote,valid,save}=ctx,previous=row.stage
 if(row.stage==='ATTEMPT_REVERTED'||((row.cancelHash||row.cancelRequested)&&row.stage!=='PENDING'))return discover(ctx,row)
 if(!row.hash&&row.id){
  const result=await remote.status(row.id).catch(()=>null)
  if(!result)return discover(ctx,row)
  check(result.id===row.id&&result.chain===c.chain&&result.router===c.router,'RELAY')
  if(!result.hash){
   if(['REFUSED','EXPIRED'].includes(result.stage)){
    row.reason=result.reason||result.stage
    return discover(ctx,row)
   }
   if(Date.now()>=Number(row.intent.expires)*1000)return discover(ctx,row)
   return row
  }
  check(hash(result.hash),'HASH')
  if(!valid())return row
  row.hash=result.hash;row.stage='PENDING';save(row)
 }
 if(!row.hash)return discover(ctx,row)
 const done=await finalReceipt(c,providers,row.hash,c.canonicalInclusion===true)
 if(!valid())return row
 if(!done){
  if(['APPROVAL_INCLUDED','INCLUDED'].includes(row.stage)){
   row.stage='PENDING'
   for(const k of ['block','blockHash','blockTime','paid','received','trade','gas','gasUsed','gasLimit','effectivePrice','poolFee','executorFee'])delete row[k]
   save(row)
   if(valid())await ctx.refresh(row)
  }
  return row
 }
 const {r,t}=done,i=row.intent
 if(c.canonicalInclusion)check(i.owner===ctx.owner&&t.hash===row.hash&&r.from===t.from,'OWNER')
 if(!row.id){
  check(i.owner===ctx.owner&&i.trader===predict(c.router,c.implementation,i.owner)&&i.tokenIn===c.tokens[+i.buy],'APPROVAL_OWNER')
  const direct=t.from===i.owner&&t.to===i.tokenIn&&t.value===0n&&t.data===erc.encodeFunctionData('approve',[i.trader,row.amount])
  check(direct||await contractAt(providers,i.owner,r.blockNumber),'APPROVAL')
  if(r.status===1)check(r.logs.some(l=>{
   if(l.address!==i.tokenIn||l.removed)return false
   const a=erc.parseLog(l)
   return a?.name==='Approval'&&a.args.owner===i.owner&&a.args.spender===i.trader&&a.args.value===BigInt(row.amount)
  }),'APPROVAL_EVENT')
 }else{
  check(t.to===c.router&&t.value===0n&&encode(c,i).digest===row.id,'TRANSACTION')
  if(r.status===1){
   const logs=r.logs.filter(l=>l.address===c.router&&!l.removed).map(l=>iface.parseLog(l)).filter(l=>l?.name==='Settled')
   check(logs.length===1,'EVENT')
   const v=logs[0].args
   check(v.authorization===row.id&&v.owner===i.owner&&v.trader===i.trader&&v.executor===r.from&&
    v.nonce===BigInt(i.nonce)&&v.spent<=BigInt(i.maxIn)&&v.received>=BigInt(i.minOut)&&
    v.poolFee<=BigInt(i.maxPoolFee)&&v.executorFee===BigInt(i.executorFee),'LIMITS')
   if(c.canonicalInclusion){
    const delta=(token,who)=>r.logs.filter(l=>!l.removed&&l.address===token)
     .map(l=>erc.parseLog(l)).filter(e=>e?.name==='Transfer')
     .reduce((n,{args:a})=>n+(a.to===who?a.value:0n)-(a.from===who?a.value:0n),0n)
    check(v.spent>0n&&v.received>0n&&delta(i.tokenIn,i.owner)===-v.spent&&delta(i.tokenOut,i.owner)===v.received,'TRANSFER')
    if(r.from!==i.owner)check(delta(i.tokenIn,r.from)===v.executorFee,'EXECUTOR_CREDIT')
   }
   Object.assign(row,{paid:label(v.spent,i.buy),received:label(v.received,!i.buy),trade:v.id,
    poolFee:String(v.poolFee),executorFee:String(v.executorFee)})
  }
 }
 if(!done.final&&r.status!==1)return row
 row.stage=r.status===1?(done.final?(row.id?'FINALIZED':'APPROVED'):(row.id?'INCLUDED':'APPROVAL_INCLUDED')):(row.id?'ATTEMPT_REVERTED':'REVERTED')
 row.blockHash=r.blockHash;row.blockTime=done.blockTime
 if(dynamic){
  row.gasUsed=String(r.gasUsed);row.effectivePrice=String(r.gasPrice)
  row.gasLimit=String(t.gasLimit)
 }
 row.gas=String(r.fee);row.block=r.blockNumber;save(row)
 if(valid()&&previous!==row.stage&&row.stage!=='APPROVAL_INCLUDED')await ctx.refresh(row)
 return row
}
function session({c,provider,owner,providers,remote,store,valid,refresh}){
 const k=key(c,owner)
 return {c,provider,owner,providers,remote,valid,refresh,k,
  save(row){
   const all=JSON.parse(store.getItem(k)||'[]').filter(v=>v.uid!==row.uid)
   store.setItem(k,JSON.stringify([row,...all].slice(0,100)))
  },
  records(){return JSON.parse(store.getItem(k)||'[]')}}
}
const pending=r=>r&&!['FINALIZED','REVERTED','APPROVED','REJECTED','CANCELLED','EXPIRED'].includes(r.stage)
async function perform(ctx,quote,ui,pt=false){
 const {c,provider,owner,providers,valid,k,save,remote}=ctx
 const started=ctx.reviewStart??performance.now()
 let reviewed=false
 const elapsed=(key,from)=>ctx.metrics?.record({[key]:performance.now()-from})
 function review(args){
  const answer=ui.ask(args)
  if(!reviewed){reviewed=true;elapsed('review',started)}
  return answer
 }
 const t=(en,br)=>pt?br:en
 const account=async()=>{
  const [chain,accounts]=await Promise.all(['eth_chainId','eth_accounts'].map(method=>provider.request({method})))
  check(valid()&&Number(chain)===c.chain&&accounts.length&&E.getAddress(accounts[0])===owner,'ACCOUNT')
 }
 const snapshot=async(initial=false)=>{
  if(!providers?.length){await account();throw Error('RPC')}
  const [s]=await Promise.all([initial?openingState(ctx,quote.buy):statusAt(providers[0],c,owner,quote.buy),account()])
  check(valid(),'ACCOUNT')
  return s
 }
 const follow=async row=>{
  for(let n=0;valid()&&n<240;n++){
   await track(ctx,row)
   if(!pending(row)||row.reason||['APPROVAL_INCLUDED','INCLUDED'].includes(row.stage))return row
   ui.stage(row.stage+' · '+(row.hash||row.id||''))
   await wait(n<6?650:n<15?1400:row.hash?6500:3500)
  }
  return row
 }
 check(!busy.has(k),'BUSY');busy.add(k)
 try{
  const prior=ctx.records().find(x=>pending(x)&&!['APPROVAL_INCLUDED','INCLUDED'].includes(x.stage))
  if(prior)return await track(ctx,prior)
  let s=await snapshot(true)
  if(c.canonicalInclusion)check(ctx.records().every(r=>r.stage!=='INCLUDED'||BigInt(r.intent.nonce)<s.nonce),'NONCE_CHANGED')
  check(s.balance>=quote.budget,'BALANCE')
  // The estimates shown here are descriptive only. The signed intent is
  // still built below from terms() and the original verified V5 limits.
  const costs=quote.reference?feeView.breakdown({buy:quote.buy,size:quote.size,reference:quote.reference,
   fee:feeFor(c,quote.buy),estimate:c.gasEstimateWei?.[+quote.buy]},pt):null
  const details=costs?{
   [t('To AMM','Para o AMM')]:costs.tradedText,
   [t('Estimated total debit','Débito total estimado')]:costs.totalText,
   [t('Executor share of debit','Executor sobre o débito')]:costs.percentage,
   [t('Est. gas paid by executor','Gas estimado do executor')]:costs.gasText
  }:{}
  const warn=costs?.warning?costs.warning+' ':''
  for(let step=0;step<2&&s.allowance<quote.budget;step++){
   if(adaptive(ctx)&&step===0){
    const open=ctx.records().find(x=>x.stage==='APPROVAL_INCLUDED'&&x.intent?.tokenIn===c.tokens[+quote.buy])
    if(open){
     const known=await track(ctx,open)
     if(known.stage!=='APPROVED')return known
     s=await snapshot()
     if(s.allowance>=quote.budget)break
    }
   }
   const i=terms(c,owner,quote,s),amount=s.allowance===0n?i.maxIn:'0'
   const tx={from:owner,to:i.tokenIn,data:erc.encodeFunctionData('approve',[s.trader,amount]),value:'0x0'}
   const [out,plan]=await Promise.all([providers[0].call(tx),walletGas(ctx,tx)])
   check(erc.decodeFunctionResult('approve',out)[0],'APPROVAL_SIMULATION')
   check(s.gas>=plan.cost,'GAS')
   tx.chainId=E.toQuantity(c.chain)
   const approved=await consentGas(ctx,tx,ui,t,review,plan,{
    title:t('Review token approval','Revisar autorização'),
    rows:{[t('Network','Rede')]:c.chain,Token:i.tokenIn,[t('Spender · personal adapter','Destino · adaptador pessoal')]:i.trader,
     [t('Approval','Autorização')]:label(amount,i.buy),[t('Current allowance','Autorização atual')]:label(s.allowance,i.buy),
     ...details,...(costs?{[t('Swap executor fee · included','Taxa do executor do swap · incluída')]:costs.feeText}:{})},
    maximum:t('Maximum approval gas cost','Gas máximo da aprovação'),
    notice:warn+t('This adapter is separate from the AMM. An approval is not a swap.','Este adaptador é separado do AMM. A aprovação não liquida o swap.')
   },async()=>{
    const [next,sim]=await Promise.all([snapshot(),adaptive(ctx)?providers[0].call(tx):null])
    if(next.allowance>=quote.budget)return {...next,skip:true}
    check(next.allowance===s.allowance&&valid(),'ALLOWANCE_CHANGED')
    if(adaptive(ctx)){
     check(next.nonce===s.nonce&&next.marketNonce===s.marketNonce,'NONCE_CHANGED')
     check(next.balance>=quote.budget,'BALANCE')
     check(erc.decodeFunctionResult('approve',sim)[0],'APPROVAL_SIMULATION')
    }
    return next
   })
   if(!approved)return
   const {action:approvalAction,state:next,current}=approved
   if(next.skip){ui.close();s=next;break}
   if(ctx.phase||adaptive(ctx)){
    const until=await ctx.recheck(i)
    check(valid()&&Date.now()+500<until,'QUOTE_STALE')
    if(adaptive(ctx)){
     await account()
     check(Date.now()+500<until&&Date.now()<approved.expires&&performance.now()-approvalAction<15000,'QUOTE_STALE')
     check(typeof window==='undefined'||provider===window.ethereum,'ACCOUNT')
    }
    ctx.phase?.('Awaiting wallet')
   }
   const row={uid:crypto.randomUUID(),...(dynamic?{gasQuote:current.g}:{}),startBlock:next.block,intent:i,amount,stage:'APPROVAL_REQUESTED',at:Date.now()}
   save(row)
   elapsed('approvalRequest',approvalAction)
   const prompt=performance.now()
   try{row.hash=await ui.handoff(provider,{method:'eth_sendTransaction',params:[tx]});elapsed('approvalWallet',prompt)}
   catch(e){if(+e.code===4001){row.stage='REJECTED';save(row)}throw e}
   ctx.phase?.('Reviewing')
   row.stage='APPROVAL_PENDING';save(row)
   if(!['APPROVED','APPROVAL_INCLUDED'].includes((await follow(row)).stage))return row
   ui.close()
   s=await snapshot()
   if(row.stage==='APPROVAL_INCLUDED'){
    const [other,...blocks]=await Promise.all([statusAt(providers[1],c,owner,quote.buy),...providers.map(p=>p.getBlock(row.block))])
    check(other.allowance===s.allowance&&s.block>=row.block&&other.block>=row.block&&blocks.every(b=>b?.hash===row.blockHash),'ALLOWANCE_CHANGED')
   }
   check(amount==='0'?s.allowance===0n:s.allowance>=quote.budget,'ALLOWANCE_CHANGED')
  }
  check(s.allowance>=quote.budget&&s.balance>=quote.budget,'FUNDING')
  const i=terms(c,owner,quote,s),{payload,digest}=encode(c,i)
  if(c.canonicalInclusion)check(Date.now()<c.feeExpiry,'FEE_EXPIRED')
  const intentNotice=warn+t('Your signature permits settlement until expiry or on-chain cancellation. Proofs follow consent.',
    'Sua assinatura permite a liquidação até expirar ou ser cancelada na rede. As provas vêm depois do consentimento.')
  const ok=await review({actionState:()=>({mode:'direct',label:t('Sign intent','Assinar intenção'),
   clock:t('Economic review','Revisão econômica'),notice:intentNotice}),title:t('Review swap intent','Revisar intenção de swap'),visual:true,valid,
   expires:Math.min(Date.now()+180000,Number(i.expires)*1000-30000,c.canonicalInclusion?c.feeExpiry:Infinity),
   rows:{[t('Network','Rede')]:c.chain,[t('You pay at most','Pagamento máximo')]:label(i.maxIn,i.buy),
    [t('Minimum received','Recebimento mínimo')]:label(i.minOut,!i.buy),WHYPE:E.formatEther(i.size),
    ...details,
    ...(quote.reference?{
     [t('Pool fee','Taxa da pool')]:label(quote.poolFee,true),
     [t('Price impact vs V5 mid','Impacto sobre a média V5')]:quote.priceImpact,
     [t('V5 quote with pool fee','Cotação V5 com taxa da pool')]:label(quote.reference,true),
     [t('External book with same fee','Livro externo com a mesma taxa')]:label(quote.book,true),
     [t('V5 minus book','Diferença entre V5 e livro')]:label(quote.difference,true)
    }:{}),
    [t('Slippage','Deslizamento')]:String(quote.slippageBps)+' bps',[t('Maximum pool fee','Taxa máxima da pool')]:label(i.maxPoolFee,true),
    [t('Executor fee · included','Taxa do executor · incluída')]:label(i.executorFee,i.buy),
    Gas:t('Executor pays settlement gas. No extra debit.','O executor paga o gas da liquidação. Sem débito adicional.'),
    [t('Recipient','Destinatário')]:owner,AMM:i.market,[t('Personal adapter','Adaptador pessoal')]:i.trader,
    [t('Verifier','Verificador')]:c.router,Nonce:i.nonce,[t('Expires','Expira')]:new Date(+i.expires*1000).toISOString()},
   notice:intentNotice,
   data:payload,label:t('Sign intent','Assinar intenção')})
  if(!ok)return
  const intentAction=performance.now()
  const [,until]=await Promise.all([account(),ctx.recheck?.(i)])
  if(ctx.phase)check(Date.now()+500<until,'QUOTE_STALE')
  check(valid(),'ACCOUNT')
  check(Date.now()+25000<Number(i.expires)*1000,'EXPIRED')
  if(c.canonicalInclusion)check(Date.now()<c.feeExpiry,'FEE_EXPIRED')
  elapsed('intentRequest',intentAction)
  const prompt=performance.now()
  ctx.phase?.('Awaiting wallet')
  const signature=await ui.handoff(provider,{method:'eth_signTypedData_v4',params:[owner,JSON.stringify(payload)]})
  const consent=performance.now()
  elapsed('intentWallet',prompt)
  const packet={intent:i,signature}
  const [verified]=await Promise.all([verifyNow(c,packet,providers),account()])
  check(verified===digest&&valid()&&Date.now()+20000<Number(i.expires)*1000,'EXPIRED')
  if(c.canonicalInclusion)check(Date.now()<c.feeExpiry,'FEE_EXPIRED')
  if(ctx.phase){
   const fresh=await ctx.recheck(i)
   check(valid()&&Date.now()+500<fresh&&Date.now()+20000<Number(i.expires)*1000,'QUOTE_STALE')
  }
  const row={uid:crypto.randomUUID(),...(dynamic&&c.gasEstimateWei?.[+i.buy]!=null?{gasProjection:String(c.gasEstimateWei[+i.buy])}:{}),startBlock:s.block,intent:i,consent:Date.now()-Math.round(performance.now()-consent),stage:'AUTHORIZED',at:Date.now(),id:digest}
  save(row)
  const delivery=performance.now()
  try{await remote.add(packet);ctx.phase?.('Submitted');elapsed('relayAcceptance',delivery)}
  catch{
   row.stage='DELIVERY_UNCERTAIN'
   save(row)
   return await track(ctx,row)
  }
  const result=await follow(row)
  if(result?.stage==='INCLUDED'){
   elapsed('consentToInclusion',consent)
   elapsed('reviewToInclusion',started)
  }
  if(result?.stage==='FINALIZED'){
   elapsed('consentToFinality',consent)
   elapsed('total',started)
  }
  return result
 }finally{busy.delete(k)}
}
async function cancel(ctx,row,ui,pt=false){
 const {c,provider,owner,providers,valid,save}=ctx,i=row.intent,rpc=providers[0]
 const t=(en,ptBR)=>pt?ptBR:en
 check(row.id&&i.owner===owner&&encode(c,i).digest===row.id&&pending(row)&&!row.cancelHash,'ORDER')
 check(!row.cancelRequested,'CANCELLATION_PENDING')
 async function validate(){
  const [chain,accounts,code,nonce]=await Promise.all([provider.request({method:'eth_chainId'}),
   provider.request({method:'eth_accounts'}),rpc.getCode(c.router),new E.Contract(c.router,iface,rpc).nonces(owner)])
  check(valid()&&Number(chain)===c.chain&&E.getAddress(accounts[0])===owner&&E.keccak256(code)===c.codeHash&&
   BigInt(i.nonce)===nonce,'ACCOUNT_OR_NONCE')
 }
 await validate()
 const tx={from:owner,to:c.router,data:iface.encodeFunctionData('cancel',[i.nonce]),value:'0x0',chainId:E.toQuantity(c.chain)}
 const [plan,balance]=await Promise.all([walletGas(ctx,tx),rpc.getBalance(owner)])
 check(plan.cost<=balance,'GAS')
 const approved=await consentGas(ctx,tx,ui,t,args=>ui.ask(args),plan,{
  title:t('Cancel swap intent','Cancelar intenção de swap'),
  rows:{[t('Network','Rede')]:c.chain,[t('Contract','Contrato')]:c.router,Nonce:i.nonce,
   [t('Owner','Titular')]:owner,ID:row.id},
  maximum:t('Maximum gas cost','Custo máximo de gas'),
  notice:t('The first included operation wins. Gas can be charged if the cancellation reverts. The token approval remains.',
   'A primeira operação incluída prevalece. Se o cancelamento reverter, pode haver cobrança de gas. A autorização do token permanece.')
 },async()=>{
  const [,gas]=await Promise.all([validate(),dynamic?rpc.getBalance(owner):null])
  return {gas}
 })
 if(!approved)return
 if(dynamic)row.cancelGasQuote=approved.current.g
 if(adaptive(ctx)){row.cancelRequested=true;save(row)}
 try{row.cancelHash=await ui.handoff(provider,{method:'eth_sendTransaction',params:[tx]})}
 catch(e){
  if(adaptive(ctx)&&+e.code===4001){delete row.cancelRequested;save(row)}
  throw e
 }
 save(row)
 ui.finish(t('Cancellation submitted. Check Activity for finality.','Cancelamento enviado. Confira a finalidade em Atividade.'))
 return row
}
module.exports={key,estimate,statusAt,openingState,session,perform,track,finalReceipt,pending,cancel,discover}
