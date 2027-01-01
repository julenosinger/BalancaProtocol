'use strict'
const E=require('../../vault/node_modules/ethers')
const amounts=['address owner','address executor','bool buy','uint128 size','uint256 maxIn','uint256 minOut',
 'uint256 maxPoolFee','uint256 executorFee','uint256 nonce','uint64 deadline','bytes32 frame']
const types={Order:amounts.map(s=>{const [type,name]=s.split(' ');return {type,name}})}
const tokenABI=['function balanceOf(address) view returns(uint256)','function allowance(address,address) view returns(uint256)',
 'function approve(address,uint256) returns(bool)']
const assert=(value,reason)=>{if(!value) throw Error(reason)}
const same=(x,y)=>E.getAddress(x)===E.getAddress(y)
function checkFrame(f,now){
 assert(BigInt(f.observed)/60n===BigInt(f.validUntil)/60n && BigInt(f.observed)<=now && now<=BigInt(f.validUntil) && BigInt(f.validUntil)-BigInt(f.observed)<=15n,'Expired evidence')
}
function identity({chain,pool,market,owner}) {
 assert([99801,99901].includes(chain)&&E.isHexString(market,32)&&market!==E.ZeroHash,'Unknown market')
 return ['prommx-dynamic',chain,E.getAddress(pool),market,E.getAddress(owner)].join('/')
}
function route(config,provider,abi) {
 const cfg=Object.freeze({...config})
 const key=identity(cfg)
 const {chain,pool,market,owner}=cfg
 const m=new E.Contract(pool,abi,provider)
 const domain={name:'PROMMX Dynamic',version:'2.3.12A',chainId:chain,verifyingContract:pool}
 const token=t=>new E.Contract(t,tokenABI,provider)
 let flight
 function snapshot(){
  if(!flight)flight=readAccount().finally(()=>{flight=null})
  return flight
 }
 async function snapshotAt(height){
  assert(Number.isSafeInteger(height)&&height>0,'Invalid height')
  return readAccount(height)
 }
 async function readAccount(height){
  const [network,block]=await Promise.all([provider.send('eth_chainId',[]),provider.getBlock(height??'latest')])
  assert(BigInt(network)===BigInt(chain)&&block?.hash,'Wrong network')
  if(height!==undefined)assert(block.number===height,'Snapshot changed')
  const at={blockTag:block.number}
  const [state,code]=await Promise.all([m.accountState(owner,at),provider.getCode(pool,block.number)])
  const [id,base,usd,x,y,supply,shares,fee,rev,capital,nonce,paused,a,b,aa,ab]=state
  assert(id===market&&E.keccak256(code)===cfg.codeHash&&same(base,cfg.base)&&same(usd,cfg.usd),'Market identity changed')
  const confirm=await provider.send('eth_getBlockByNumber',[E.toQuantity(block.number),false])
  assert(confirm?.hash===block.hash&&(height===undefined||BigInt(confirm.number)===BigInt(height)&&
    BigInt(confirm.timestamp)===BigInt(block.timestamp)),'Snapshot changed')
  return {key,at,block:block.hash,now:BigInt(block.timestamp),base,usd,x,y,supply,shares,fee,rev,capital,nonce,paused,a,b,aa,ab}
 }
 const request=(to,data)=>({from:owner,to,data,value:0n})
 function funding(s,a,b) {
  assert(s.a>=a&&s.b>=b,'Insufficient balance')
  return [[s.base,s.aa,a],[s.usd,s.ab,b]].filter(([,allowed,need])=>allowed<need)
   .map(([t,,need])=>request(t,token(t).interface.encodeFunctionData('approve',[pool,need])))
 }
 async function review(plan,height){
  const s=height===undefined?await snapshot():await snapshotAt(height)
  const {kind,f,sig}=plan
  const call=(method,args)=>request(pool,m.interface.encodeFunctionData(method,args))
  if(kind==='exit'){
   const n=BigInt(plan.shares)
   assert(n>0n&&n<=s.shares,'LP balance')
   const [a,b]=await m.previewExit(n,s.at)
   const deadline=BigInt(plan.deadline)
   assert(deadline>s.now,'Expired withdrawal')
   const tx=call('exit',[n,a,b,s.capital,deadline])
   await provider.call(tx)
   return {s,kind,n,a,b,tx,approvals:[],deadline}
  }
  checkFrame(f,s.now)
  assert(!s.paused&&BigInt(f.revision)===s.rev,'Review changed')
  // Old EL1Read data calls revert beyond four blocks. Use a live read;
  // the market still verifies the reviewed revision, frame, nonce and exact limits.
  const quoteAt=chain===99901?{blockTag:'latest'}:s.at
  if(kind==='join'){
   const [n,a,b]=await m.firmJoin(plan.a,plan.b,f,sig,quoteAt)
   const tx=call('join',[plan.a,plan.b,n,f.validUntil,f,sig])
   const approvals=funding(s,a,b)
   if(!approvals.length) await provider.call(tx)
   return {s,kind,n,a,b,tx,approvals,deadline:BigInt(f.validUntil)}
  }
  assert(kind==='swap','Unsupported route')
  const o=plan.order
  assert(same(o.owner,owner)&&same(o.executor,cfg.executor)&&BigInt(o.nonce)===s.nonce,'Wrong parties or nonce')
  let q,digest
  try{[q,digest]=await m.firm(o,f,sig,quoteAt)}
  catch(e){
   if(e.reason==='capacity or precision'){
    const hint=await m.indicative(f,o.buy,o.size,s.at)
    if(hint.capacity<BigInt(o.size))throw Object.assign(Error('Capacity'),{code:'CAPACITY',available:E.formatUnits(hint.capacity,18)})
   }
   throw e
  }
  const tuple=m.interface.getFunction('firm').inputs[1]
  const frame=E.keccak256(E.AbiCoder.defaultAbiCoder().encode([tuple],[f]))
  const message={...o,frame}
  assert(E.TypedDataEncoder.hash(domain,types,message)===digest,'Different consent')
  const total=q.input+BigInt(o.executorFee)
  const approvals=funding(s,o.buy?0n:total,o.buy?total:0n)
  return {s,kind,digest,domain,types,message,total,q,approvals,deadline:BigInt(o.deadline)}
 }
 async function recheck(old,plan){
  const next=await review(plan)
  assert(next.s.key===old.s.key&&next.kind===old.kind&&!next.approvals.length&&!old.approvals.length&&
   (old.kind==='swap'?old.digest===next.digest:old.tx.data===next.tx.data),'Review again')
  return next
 }
 function callIdentity(request,nonce){
  assert(Number.isSafeInteger(nonce)&&nonce>=0,'Missing transaction nonce')
  return E.keccak256(E.AbiCoder.defaultAbiCoder().encode(
   ['uint256','bytes32','address','address','address','uint256','uint256','bytes32'],
   [chain,market,pool,owner,request.to,nonce,request.value,E.keccak256(request.data)]))
 }
 // A one-way commitment is enough to verify the emitted amounts after reload.
 // Never store the frame, calldata, signed intent, signature or raw balance.
 function resultKey(t){
  const values=t.kind==='swap'?[t.digest,t.s.nonce,t.message.buy,t.q.input,t.q.output,t.message.executorFee,t.q.poolFee]:
   [t.n,t.a,t.b]
  return E.keccak256(E.toUtf8Bytes(JSON.stringify([key,t.kind,...values.map(String)])))
 }
 function event(kind,r){
  const names={swap:'Settled',join:'Joined',exit:'Exited'}
  const rows=r.logs.filter(l=>same(l.address,pool)).map(l=>m.interface.parseLog(l))
   .filter(l=>l?.name===names[kind])
  assert(rows.length===1,'Event count')
  return rows[0].args
 }
 function restore(record,r,tx){
  if(record.kind==='approval')return {approvals:[tx]}
  assert(['join','exit','swap'].includes(record.kind)&&same(tx.to,pool)&&
   E.isHexString(record.result,32)&&/^[0-9]+$/.test(record.rev),'Original evidence required')
  const t=event(record.kind,r)
  const recovered={kind:record.kind,tx,s:{rev:BigInt(record.rev),nonce:t.nonce}}
  if(record.kind==='swap')Object.assign(recovered,{digest:t.intent,message:{buy:t.buy,executorFee:t.executorFee},
    q:{input:t.input,output:t.output,poolFee:t.poolFee}})
  else Object.assign(recovered,{n:t.shares,a:t.amountBase,b:t.amountUSD})
  assert(resultKey(recovered)===record.result,'Wrong settlement')
  return recovered
 }
 async function bind(ticket,approval){
  const tx=approval||ticket.tx
  const proof=approval?{}:{result:resultKey(ticket),rev:String(ticket.s.rev)}
  if(!tx)return {...proof,digest:ticket.digest,kind:'swap'}
  const [confirmed,pending]=await Promise.all(['latest','pending'].map(tag=>provider.getTransactionCount(owner,tag)))
  assert(confirmed===pending,'Reconcile wallet nonce first')
  return {...proof,digest:callIdentity(tx,pending),kind:approval?'approval':ticket.kind,nonce:pending}
 }
 async function reverted(record,hash,source){
  assert(E.isHexString(hash,32)&&hash!==E.ZeroHash&&record&&(!record.hash||record.hash===hash)&&
   ['swap','join','exit','approval'].includes(record.kind),'Original delivery required')
  const [r,tx,final,network]=await Promise.all([provider.getTransactionReceipt(hash),provider.getTransaction(hash),
   provider.getBlock('finalized'),provider.send('eth_chainId',[])])
  assert(BigInt(network)===BigInt(chain)&&r?.status===0&&tx?.hash===hash&&r.hash===hash&&r.logs.length===0&&
   tx.chainId===BigInt(chain)&&tx.blockHash===r.blockHash&&tx.blockNumber===r.blockNumber&&
   final?.number>=r.blockNumber&&tx.value===0n&&same(tx.to,r.to)&&same(tx.from,r.from)&&r.gasUsed>0n,'Revert not final')
  const [canonical,after]=await Promise.all([provider.getBlock(r.blockNumber),provider.getTransactionCount(tx.from,r.blockNumber)])
  assert(canonical?.hash===r.blockHash&&after>tx.nonce,'Reorg or sender nonce')
  let orderNonce=null
  if(record.kind==='swap'){
   assert(same(tx.from,cfg.executor)&&same(tx.to,pool),'Executor mismatch')
   const args=m.interface.decodeFunctionData('settle',tx.data)
   const order=args[0].toObject()
   assert(m.interface.encodeFunctionData('settle',args)===tx.data&&same(order.owner,owner)&&same(order.executor,cfg.executor)&&
    BigInt(final.timestamp)>order.deadline,'Unexpired or unrelated order')
   const frame=E.keccak256(E.AbiCoder.defaultAbiCoder().encode([m.interface.getFunction('settle').inputs[1]],[args[1]]))
   assert(E.TypedDataEncoder.hash(domain,types,{...order,frame})===record.digest,'Wrong failed intent')
   orderNonce=order.nonce
   const [settled,current,pending]=await Promise.all(['finalized','latest','pending'].map(blockTag=>m.nonces(owner,{blockTag})))
   assert(settled===orderNonce&&current===orderNonce&&pending===orderNonce,'Investigate other settlements')
  }else{
   assert(same(tx.from,owner)&&record.nonce===tx.nonce&&record.digest===callIdentity(tx,tx.nonce),'Wrong failed transaction')
   if(record.kind==='approval'){
    const [spender]=token(tx.to).interface.decodeFunctionData('approve',tx.data)
    assert((same(tx.to,cfg.base)||same(tx.to,cfg.usd))&&same(spender,pool),'Wrong failed approval')
   }else assert(same(tx.to,pool)&&m.interface.parseTransaction({data:tx.data})?.name===record.kind,'Wrong LP action')
  }
  return {source,outcome:'REVERTED',key,kind:record.kind,digest:record.digest,hash,block:r.blockHash,gas:r.gasUsed,
   cost:r.fee,txNonce:tx.nonce,orderNonce}
 }
 async function inspect(ticket,record,hash,source){
  const [r,tx,final,network]=await Promise.all([provider.getTransactionReceipt(hash),provider.getTransaction(hash),
   provider.getBlock('finalized'),provider.send('eth_chainId',[])])
  assert(BigInt(network)===BigInt(chain)&&r?.status===1&&tx?.hash===hash&&r.hash===hash&&
   tx.chainId===BigInt(chain)&&tx.blockHash===r.blockHash&&final?.number>=r.blockNumber,'Not final')
  const canonical=await provider.getBlock(r.blockNumber)
  assert(canonical?.hash===r.blockHash&&same(tx.to,r.to)&&same(tx.from,r.from)&&tx.value===0n,'Noncanonical')
  if(!ticket)ticket=restore(record,r,tx)
  if(record.kind==='swap'){
   assert(record.digest===ticket.digest&&same(tx.from,cfg.executor)&&tx.data.startsWith(m.interface.getFunction('settle').selector),'Executor')
   return receipt(ticket,r,source)
  }
  assert(same(tx.from,owner)&&record.nonce===tx.nonce&&callIdentity(tx,tx.nonce)===record.digest,'Transaction mismatch')
  if(record.kind!=='approval'){
   assert(record.kind===ticket.kind&&same(ticket.tx.to,tx.to)&&ticket.tx.data===tx.data,'Call mismatch')
   return {...receipt(ticket,r,source),digest:record.digest}
  }
  const request=ticket.approvals[0]
  assert(request&&same(request.to,tx.to)&&request.data===tx.data,'Approval mismatch')
  const [spender,amount]=token(tx.to).interface.decodeFunctionData('approve',tx.data)
  assert(same(spender,pool),'Allowance spender')
  const matches=r.logs.filter(l=>same(l.address,tx.to)&&l.topics[0]===E.id('Approval(address,address,uint256)')&&
   l.topics[1]===E.zeroPadValue(owner,32).toLowerCase()&&l.topics[2]===E.zeroPadValue(pool,32).toLowerCase()&&BigInt(l.data)===amount)
  assert(matches.length===1&&await token(tx.to).allowance(owner,pool,{blockTag:r.blockNumber})===amount,'Allowance receipt')
  return {source,kind:record.kind,digest:record.digest,hash,block:r.blockHash,gas:r.gasUsed,cost:r.fee,revision:tx.nonce}
 }
 function receipt(ticket,r,source){
  assert(r.status===1&&same(r.to,pool),'Unconfirmed')
  const t=event(ticket.kind,r)
  assert(same(t.owner,owner)&&t.revision>ticket.s.rev&&
   (ticket.kind==='exit'||t.revision===ticket.s.rev+1n),'Beneficiary or revision')
  if(ticket.kind==='swap') assert(t.intent===ticket.digest&&t.nonce===ticket.s.nonce&&t.buy===ticket.message.buy&&
   t.input===ticket.q.input&&t.output===ticket.q.output&&t.executorFee===BigInt(ticket.message.executorFee)&&
   t.poolFee===ticket.q.poolFee,'Settlement mismatch')
  else assert(t.shares===ticket.n&&t.amountBase===ticket.a&&t.amountUSD===ticket.b,'Liquidity mismatch')
  return {source,kind:ticket.kind,digest:ticket.digest||E.keccak256(ticket.tx.data),hash:r.hash,block:r.blockHash,gas:r.gasUsed,cost:r.fee,revision:t.revision}
 }
 return {snapshot,snapshotAt,review,recheck,receipt,bind,inspect,reverted,key}
}
// Acquire an exclusive browser lock before entering. Never persist signed packets.
async function deliver({store,key,digest,send,kind,nonce,result,rev}) {
 assert(!store.getItem(key),'Reconcile pending delivery')
 const original=JSON.stringify({digest,kind,nonce,result,rev,status:'DELIVERY_UNCERTAIN'})
 store.setItem(key,original)
 assert(store.getItem(key)===original,'Journal failure')
 const hash=await send()
 assert(E.isHexString(hash,32)&&hash!==E.ZeroHash&&store.getItem(key)===original,'DELIVERY_UNCERTAIN')
 const pending=JSON.stringify({digest,kind,nonce,result,rev,hash,status:'PENDING'})
 store.setItem(key,pending)
 assert(store.getItem(key)===pending,'DELIVERY_UNCERTAIN')
 return hash
}
function reconcile(store,key,a,b) {
 assert(!a.outcome&&!b.outcome&&a.source&&b.source&&a.source.trim().toLowerCase()!==b.source.trim().toLowerCase(),'Distinct providers required')
 const encoded=store.getItem(key),previous=JSON.parse(encoded||'null')
 assert(previous&&(!previous.kind||previous.kind===a.kind)&&a.hash===b.hash&&E.isHexString(a.hash,32)&&a.hash!==E.ZeroHash&&
  a.block===b.block&&E.isHexString(a.block,32)&&a.block!==E.ZeroHash&&a.gas===b.gas&&
  a.revision===b.revision&&a.cost===b.cost&&a.kind===b.kind&&(!previous.hash||a.hash===previous.hash)&&
  a.digest===previous.digest&&a.digest===b.digest,'Independent confirmation missing')
 assert(store.getItem(key)===encoded,'Delivery changed')
 store.removeItem(key)
 assert(store.getItem(key)==null,'Journal failure')
}
// A failed transaction and a closed financial intent are different facts.
// Call under the same exclusive lock used for delivery. Never send anything.
async function closeReverted(store,key,a,b,inspectQueue){
 const raw=store.getItem(key),original=JSON.parse(raw||'null')
 assert(original&&a.outcome==='REVERTED'&&a.key===key&&a.source&&b.source&&
  a.source.trim().toLowerCase()!==b.source.trim().toLowerCase()&&
  ['outcome','key','kind','digest','hash','block','gas','cost','txNonce','orderNonce'].every(k=>a[k]===b[k])&&
  original.kind===a.kind&&original.digest===a.digest&&(!original.hash||original.hash===a.hash)&&
  E.isHexString(a.block,32)&&E.isHexString(a.hash,32)&&a.gas>0n&&a.cost>=0n,'Reversion not independently verified')
 if(a.kind==='swap'){
  const row=await inspectQueue(key,a.digest)
  assert(row?.status==='EXPIRED'&&row.pending===false&&row.key===key&&row.digest===a.digest&&row.hash===a.hash&&
   row.txNonce===a.txNonce&&row.orderNonce===a.orderNonce&&row.cost===a.cost&&row.gasReconciled===true,'Reconcile original queue first')
 }
 assert(store.getItem(key)===raw,'Delivery changed')
 const archive=key+'/failed/'+a.hash
 const entry=JSON.stringify({outcome:a.outcome,kind:a.kind,digest:a.digest,hash:a.hash,block:a.block,
  gas:String(a.gas),cost:String(a.cost),nonce:a.txNonce})
 assert(!store.getItem(archive)||store.getItem(archive)===entry,'Conflicting journal')
 store.setItem(archive,entry)
 assert(store.getItem(archive)===entry&&store.getItem(key)===raw,'Journal failure')
 store.removeItem(key)
 return {status:'REVERTED',submissionEnabled:false}
}
module.exports={closeReverted,route,identity,deliver,reconcile,checkFrame}
