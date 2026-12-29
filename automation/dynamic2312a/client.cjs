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
 async function snapshot(){
  const network=await provider.send('eth_chainId',[])
  assert(BigInt(network)===BigInt(chain),'Wrong network')
  const block=await provider.getBlock('latest')
  const at={blockTag:block.number}
  const [id,code,base,usd,x,y,supply,shares,fee,rev,capital,nonce,paused]=await Promise.all([
   m.market(at),provider.getCode(pool,block.number),m.base(at),m.usd(at),m.x(at),m.y(at),m.totalSupply(at),
   m.balanceOf(owner,at),m.lifetimeFees(at),m.revision(at),m.capitalRevision(at),m.nonces(owner,at),m.paused(at)])
  assert(id===market&&E.keccak256(code)===cfg.codeHash&&same(base,cfg.base)&&same(usd,cfg.usd),'Market identity changed')
  const [a,b,aa,ab]=await Promise.all([token(base).balanceOf(owner,at),token(usd).balanceOf(owner,at),
   token(base).allowance(owner,pool,at),token(usd).allowance(owner,pool,at)])
  return {key,at,block:block.hash,now:BigInt(block.timestamp),base,usd,x,y,supply,shares,fee,rev,capital,nonce,paused,a,b,aa,ab}
 }
 const request=(to,data)=>({from:owner,to,data,value:0n})
 function funding(s,a,b) {
  assert(s.a>=a&&s.b>=b,'Insufficient balance')
  return [[s.base,s.aa,a],[s.usd,s.ab,b]].filter(([,allowed,need])=>allowed<need)
   .map(([t,,need])=>request(t,token(t).interface.encodeFunctionData('approve',[pool,need])))
 }
 async function review(plan){
  const s=await snapshot()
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
  if(kind==='join'){
   const [n,a,b]=await m.firmJoin(plan.a,plan.b,f,sig,s.at)
   const tx=call('join',[plan.a,plan.b,n,f.validUntil,f,sig])
   const approvals=funding(s,a,b)
   if(!approvals.length) await provider.call(tx)
   return {s,kind,n,a,b,tx,approvals,deadline:BigInt(f.validUntil)}
  }
  assert(kind==='swap','Unsupported route')
  const o=plan.order
  assert(same(o.owner,owner)&&same(o.executor,cfg.executor)&&BigInt(o.nonce)===s.nonce,'Wrong parties or nonce')
  const [q,digest]=await m.firm(o,f,sig,s.at)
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
 function receipt(ticket,r,source){
  assert(r.status===1&&same(r.to,pool),'Unconfirmed')
  const names={swap:'Settled',join:'Joined',exit:'Exited'}
  const rows=r.logs.filter(l=>same(l.address,pool)).map(l=>m.interface.parseLog(l))
   .filter(l=>l?.name===names[ticket.kind])
  assert(rows.length===1,'Event count')
  const t=rows[0].args
  assert(same(t.owner,owner),'Beneficiary')
  if(ticket.kind==='swap') assert(t.intent===ticket.digest&&t.nonce===ticket.s.nonce&&t.buy===ticket.message.buy&&
   t.input===ticket.q.input&&t.output===ticket.q.output&&t.executorFee===BigInt(ticket.message.executorFee)&&
   t.poolFee===ticket.q.poolFee,'Settlement mismatch')
  else assert(t.shares===ticket.n&&t.amountBase===ticket.a&&t.amountUSD===ticket.b,'Liquidity mismatch')
  return {source,kind:ticket.kind,digest:ticket.digest||E.keccak256(ticket.tx.data),hash:r.hash,block:r.blockHash,gas:r.gasUsed,cost:r.fee,revision:t.revision}
 }
 return {snapshot,review,recheck,receipt,key}
}
// Acquire an exclusive browser lock before entering. Never persist signed packets.
async function deliver({store,key,digest,send}) {
 assert(!store.getItem(key),'Reconcile pending delivery')
 store.setItem(key,JSON.stringify({digest,status:'DELIVERY_UNCERTAIN'}))
 const hash=await send()
 assert(E.isHexString(hash,32),'DELIVERY_UNCERTAIN')
 store.setItem(key,JSON.stringify({digest,hash,status:'PENDING'}))
 return hash
}
function reconcile(store,key,a,b) {
 assert(a.source&&b.source&&a.source!==b.source,'Distinct providers required')
 const previous=JSON.parse(store.getItem(key)||'null')
 assert(previous&&a.hash===b.hash&&E.isHexString(a.hash,32)&&a.block===b.block&&a.block&&a.gas===b.gas&&
  a.revision===b.revision&&a.cost===b.cost&&a.kind===b.kind&&(!previous.hash||a.hash===previous.hash)&&
  a.digest===previous.digest&&a.digest===b.digest,'Independent confirmation missing')
 store.removeItem(key)
}
module.exports={route,identity,deliver,reconcile,checkFrame}
