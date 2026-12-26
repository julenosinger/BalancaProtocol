'use strict'
const E=require('ethers')
const {check,verify,terms,encode,erc,iface,predict}=require('./intent239.cjs')
const abi=new E.Interface(['function paused() view returns(bool)','function nonces(address) view returns(uint256)'])
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const busy=new Set()
const key=(c,owner)=>['prommx239',c.chain,c.router,owner].join('/')
const hash=x=>E.isHexString(x,32)&&x!==E.ZeroHash
function label(n,usdc){return E.formatUnits(n,usdc?6:18)+(usdc?' USDC':' WHYPE')}
function estimate(c,order,view){
 const fee=BigInt(c.executorFee),bps=BigInt(c.slippageBps)
 check(bps>=0n&&bps<=100n&&fee>=0n&&order.budget>fee,'BUDGET')
 check(view?.chain===c.chain&&view.market?.address===c.amm&&view.market.paused===false&&
  view.market.fee===10n&&!require('./depth237a.cjs').stale(view),'MARKET')
 const buy=order.buy,budget=order.budget-fee
 const size=buy?require('./payment236.cjs').input(E.formatUnits(budget,6),true,view).size:budget
 const q=require('./live-model.cjs').indicative(view,size,buy)
 check(q&&!q.markOnly&&q.value>0n&&q.fee>0n,'DEPTH')
 const limit=(q.value*(10000n+bps)+9999n)/10000n
 const cap=buy&&limit<budget?limit:budget
 check(!buy||q.value<=cap,'BUDGET')
 return {buy,budget:cap+fee,size,minOut:buy?size:q.value*(10000n-bps)/10000n,
  maxPoolFee:(q.fee*(10000n+bps)+9999n)/10000n,slippageBps:bps}
}
async function statusAt(rpc,c,owner,buy){
 const trader=predict(c.router,c.implementation,owner),token=c.tokens[+buy]
 const b=await rpc.getBlock('latest'),opts={blockTag:b.number}
 check(Math.abs(Date.now()-b.timestamp*1000)<15000,'STALE_BLOCK')
 const f=new E.Contract(c.router,iface,rpc),a=new E.Contract(c.amm,abi,rpc),t=new E.Contract(token,erc,rpc)
 const [chain,code,impl,market,address,nonce,marketNonce,paused,balance,allowance,dp,gas]=await Promise.all([
  rpc.send('eth_chainId',[]),rpc.getCode(c.router,b.number),rpc.getCode(c.implementation,b.number),f.pool(opts),
  f.traderFor(owner,opts),f.nonces(owner,opts),a.nonces(trader,opts),a.paused(opts),t.balanceOf(owner,opts),
  t.allowance(owner,trader,opts),t.decimals(opts),rpc.getBalance(owner,b.number)])
 check(Number(chain)===c.chain&&E.keccak256(code)===c.codeHash&&E.keccak256(impl)===c.implementationHash&&
  market===c.amm&&trader===address&&Number(dp)===(buy?6:18)&&!paused&&(await rpc.getBlock(b.number)).hash===b.hash,'RELEASE')
 return {nonce,marketNonce,paused,balance,allowance,gas,timestamp:b.timestamp,trader}
}
async function finalReceipt(c,providers,txHash){
 check(providers.length===2&&providers[0]!==providers[1]&&hash(txHash),'RPC')
 const rows=await Promise.all(providers.map(async p=>{
  check(Number(await p.send('eth_chainId',[]))===c.chain,'CHAIN')
  const r=await p.getTransactionReceipt(txHash)
  if(!r)return null
  const [b,f,t]=await Promise.all([p.getBlock(r.blockNumber),p.getBlock('finalized'),p.getTransaction(txHash)])
  check(r.hash===txHash&&b?.hash===r.blockHash&&b.transactions[r.index]===txHash&&t?.blockHash===b.hash&&t.chainId===BigInt(c.chain),'REORG')
  if(!f||f.number<b.number)return null
  return {r,t}
 }))
 if(!rows.every(Boolean))return null
 const [a,b]=rows
 check(a.r.blockHash===b.r.blockHash&&a.r.status===b.r.status&&a.t.data===b.t.data&&
  JSON.stringify(a.r.logs)===JSON.stringify(b.r.logs),'DISAGREEMENT')
 return a
}
async function track(ctx,row){
 const {c,providers,remote,valid,save}=ctx
 if(!row.hash&&row.id){
  const result=await remote.status(row.id)
  if(!result)return row
  check(result.id===row.id&&result.chain===c.chain&&result.router===c.router,'RELAY')
  if(!result.hash){
   if(['REFUSED','EXPIRED'].includes(result.stage))row.reason=result.reason||result.stage
   return row
  }
  check(hash(result.hash),'HASH')
  row.hash=result.hash;row.stage='PENDING';save(row)
 }
 if(!row.hash)return row
 const done=await finalReceipt(c,providers,row.hash)
 if(!done||!valid())return row
 const {r,t}=done,i=row.intent
 if(!row.id){
  check(t.from===i.owner&&t.to===i.tokenIn&&t.value===0n&&t.data===erc.encodeFunctionData('approve',[i.trader,row.amount]),'APPROVAL')
  if(r.status===1)check(r.logs.some(l=>{
   if(l.address!==i.tokenIn)return false
   const a=erc.parseLog(l)
   return a?.name==='Approval'&&a.args.owner===i.owner&&a.args.spender===i.trader&&a.args.value===BigInt(row.amount)
  }),'APPROVAL_EVENT')
 }else{
  check(t.to===c.router&&t.value===0n&&encode(c,i).digest===row.id,'TRANSACTION')
  if(r.status===1){
   const logs=r.logs.filter(l=>l.address===c.router).map(l=>iface.parseLog(l)).filter(l=>l?.name==='Settled')
   check(logs.length===1,'EVENT')
   const v=logs[0].args
   check(v.authorization===row.id&&v.owner===i.owner&&v.trader===i.trader&&v.executor===r.from&&
    v.nonce===BigInt(i.nonce)&&v.spent<=BigInt(i.maxIn)&&v.received>=BigInt(i.minOut)&&
    v.poolFee<=BigInt(i.maxPoolFee)&&v.executorFee===BigInt(i.executorFee),'LIMITS')
   Object.assign(row,{paid:label(v.spent,i.buy),received:label(v.received,!i.buy),trade:v.id})
  }
 }
 row.stage=r.status===1?(row.id?'FINALIZED':'APPROVED'):'REVERTED'
 row.gas=String(r.fee);row.block=r.blockNumber;save(row)
 await ctx.refresh(row)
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
 const t=(en,br)=>pt?br:en
 const account=async()=>{
  const [chain,accounts]=await Promise.all(['eth_chainId','eth_accounts'].map(method=>provider.request({method})))
  check(valid()&&Number(chain)===c.chain&&accounts.length&&E.getAddress(accounts[0])===owner,'ACCOUNT')
 }
 const snapshot=async()=>{await account();return statusAt(providers[0],c,owner,quote.buy)}
 const follow=async row=>{
  for(let n=0;n<90&&valid();n++){
   await track(ctx,row)
   if(!pending(row)||row.reason)return row
   ui.stage(row.stage+' · '+(row.hash||row.id||''))
   await wait(1700)
  }
  return row
 }
 check(!busy.has(k),'BUSY');busy.add(k)
 try{
  const prior=ctx.records().find(pending)
  if(prior)return await track(ctx,prior)
  let s=await snapshot()
  check(s.balance>=quote.budget,'BALANCE')
  for(let step=0;step<2&&s.allowance<quote.budget;step++){
   const i=terms(c,owner,quote,s),amount=s.allowance===0n?i.maxIn:'0'
   const tx={from:owner,to:i.tokenIn,data:erc.encodeFunctionData('approve',[s.trader,amount]),value:'0x0'}
   const rpc=providers[0], [out,estimate,fees]=await Promise.all([rpc.call(tx),rpc.estimateGas(tx),rpc.getFeeData()])
   check(erc.decodeFunctionResult('approve',out)[0]&&fees.maxFeePerGas>0n&&fees.maxPriorityFeePerGas!=null,'APPROVAL_SIMULATION')
   const gas=(estimate*115n+99n)/100n,cost=gas*fees.maxFeePerGas
   check(s.gas>=cost&&gas<=BigInt(c.approvalGasCap)&&fees.maxFeePerGas<=BigInt(c.approvalPriceCap),'GAS')
   Object.assign(tx,{gas:E.toQuantity(gas),maxFeePerGas:E.toQuantity(fees.maxFeePerGas),
    maxPriorityFeePerGas:E.toQuantity(fees.maxPriorityFeePerGas),chainId:E.toQuantity(c.chain)})
   const ask=await ui.ask({title:t('Review token approval','Revisar autorização'),valid,visual:true,expires:Date.now()+180000,
    rows:{[t('Network','Rede')]:c.chain,Token:i.tokenIn,[t('Spender · personal adapter','Destino · adaptador pessoal')]:i.trader,
     [t('Approval','Autorização')]:label(amount,i.buy),[t('Current allowance','Autorização atual')]:label(s.allowance,i.buy),
     [t('Maximum gas cost','Custo máximo de gas')]:E.formatEther(cost)+' HYPE'},data:tx,
    notice:t('This adapter is separate from the AMM. An approval is not a swap.','Este adaptador é separado do AMM. A aprovação não liquida o swap.')})
   if(!ask)return
   const next=await snapshot()
   if(next.allowance>=quote.budget){ui.close();s=next;break}
   check(next.allowance===s.allowance&&valid(),'ALLOWANCE_CHANGED')
   const row={uid:crypto.randomUUID(),intent:i,amount,stage:'APPROVAL_REQUESTED',at:Date.now()}
   save(row)
   try{row.hash=await ui.handoff(provider,{method:'eth_sendTransaction',params:[tx]})}
   catch(e){if(+e.code===4001){row.stage='REJECTED';save(row)}throw e}
   row.stage='APPROVAL_PENDING';save(row)
   if((await follow(row)).stage!=='APPROVED')return row
   ui.close()
   s=await snapshot()
   check(amount==='0'?s.allowance===0n:s.allowance>=quote.budget,'ALLOWANCE_CHANGED')
  }
  check(s.allowance>=quote.budget&&s.balance>=quote.budget,'FUNDING')
  const i=terms(c,owner,quote,s),{payload,digest}=encode(c,i)
  const ok=await ui.ask({title:t('Review swap intent','Revisar intenção de swap'),visual:true,valid,
   expires:Math.min(Date.now()+180000,Number(i.expires)*1000-30000),
   rows:{[t('Network','Rede')]:c.chain,[t('You pay at most','Pagamento máximo')]:label(i.maxIn,i.buy),
    [t('Minimum received','Recebimento mínimo')]:label(i.minOut,!i.buy),WHYPE:E.formatEther(i.size),
    Slippage:String(quote.slippageBps)+' bps',[t('Maximum pool fee','Taxa máxima da pool')]:label(i.maxPoolFee,true),
    [t('Executor fee · included','Taxa do executor · incluída')]:label(i.executorFee,i.buy),
    Gas:t('Executor pays settlement gas','Executor paga o gas da liquidação'),
    [t('Recipient','Destinatário')]:owner,AMM:i.market,[t('Personal adapter','Adaptador pessoal')]:i.trader,
    [t('Verifier','Verificador')]:c.router,Nonce:i.nonce,[t('Expires','Expira')]:new Date(+i.expires*1000).toISOString()},
   notice:t('Signature permits execution until expiry or on-chain cancellation. Proofs follow consent.',
    'A assinatura permite execução até expirar ou ser cancelada na rede. As provas vêm depois do consentimento.'),
   data:payload,label:t('Sign intent','Assinar intenção')})
  if(!ok)return
  await account()
  check(Date.now()+25000<Number(i.expires)*1000,'EXPIRED')
  const signature=await ui.handoff(provider,{method:'eth_signTypedData_v4',params:[owner,JSON.stringify(payload)]})
  await account()
  const packet={intent:i,signature}
  check(verify(c,packet)===digest&&valid()&&Date.now()+20000<Number(i.expires)*1000,'EXPIRED')
  const row={uid:crypto.randomUUID(),intent:i,stage:'AUTHORIZED',at:Date.now(),id:digest}
  save(row)
  await remote.add(packet)
  return await follow(row)
 }finally{busy.delete(k)}
}
module.exports={key,estimate,statusAt,session,perform,track,finalReceipt,pending}
