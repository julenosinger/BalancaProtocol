'use strict'
// Isolated, proposed startup accounting. Returns a review, never a grant.
// Pricing has no access to a signer, queue mutator or RPC send operation.
const E=require('../../vault/node_modules/ethers')
const {cap,settleCaps,unwrap,recycle,batch,net,check}=require('../live2311/cost-policy.cjs')
const {executorFeeCaps}=require('../live239/release.json')
const Gas=require('../../vault/gas2311.cjs')
const {policyHash,compatibleFee}=require('./mainnet.cjs')
const ceil=(a,b)=>(a+b-1n)/b
const same=(a,b)=>E.getAddress(a)===E.getAddress(b)
const word=x=>E.isHexString(x,32)&&BigInt(x)!==0n
const integer=x=>typeof x==='bigint'&&x>=0n
const nowOk=(x,now)=>Number.isSafeInteger(x)&&x>0&&x<=now&&now-x<15000
const cover=(buy,n)=>buy?ceil(n*batch,net):n+unwrap

// The caller supplies a segregated reconciliation, not the historical Trader239 ledger.
// Check a contiguous executor sequence from the independently recorded start nonce.
function inspect(cfg,state,buy,now){
 check(cfg.chain===99901&&word(cfg.market)&&word(cfg.startupPolicy)&&typeof buy==='boolean'&&
   state.chain===99901&&state.market===cfg.market&&same(state.pool,cfg.pool)&&same(state.executor,cfg.executor)&&
   state.policyHash===policyHash&&state.startupPolicy===cfg.startupPolicy,'Identity')
 check(state.reconciled===true&&state.exclusive===true&&state.pending===false&&nowOk(state.at,now)&&
   state.approval===0n&&state.output===0n&&integer(state.native)&&state.native>=cap+recycle+unwrap&&
   integer(state.usdc)&&integer(state.whype)&&integer(state.nonce)&&state.nonce===state.pendingNonce,'Reserve')
 const seen=new Set()
 let nonce=cfg.firstNonce,unwrapped=false,count=0,block=0
 check(integer(nonce),'Initial nonce')
 for(const r of state.receipts){
  check(r.market===cfg.market&&r.chain===99901&&same(r.pool,cfg.pool)&&same(r.executor,cfg.executor)&&
   r.nonce===nonce++&&r.confirmed===true&&r.reconciled===true&&word(r.hash)&&word(r.blockHash)&&
   !seen.has(r.hash.toLowerCase())&&Number.isSafeInteger(r.block)&&r.block>0&&r.block>=block&&
   integer(r.gas)&&r.gas>0n&&integer(r.cost)&&r.cost>0n&&r.cost%r.gas===0n,'Receipt')
  seen.add(r.hash.toLowerCase());block=r.block
  if(r.kind==='settle'){
   check(r.policyHash===policyHash&&typeof r.buy==='boolean'&&integer(r.fee)&&r.fee>0n&&
    r.fee<=BigInt(executorFeeCaps[+r.buy])&&r.gas<=r.limit&&r.limit<=settleCaps.capUnits&&
    r.cost<=r.gas*settleCaps.capPrice,'Settlement')
   if(r.buy===buy)count++
  }else if(r.kind==='unwrap'){
   check(r.cost<=unwrap&&r.converted>r.cost,'Conversion')
   unwrapped=true
  }else check(['approve','batch'].includes(r.kind),'Expense')
 }
 check(nonce===state.nonce,'Incomplete ledger')
 if(!seen.size)check(state.usdc===0n&&state.whype===0n&&state.slots.every(x=>x.count===0&&x.fees===0n&&x.cost===0n),'No prior credit')
 const d=state.slots[+buy]
 check(d.buy===buy&&integer(d.fees)&&integer(d.cost)&&d.count===count&&
  (count!==0||d.cost===0n&&d.fees===0n)&&
  (d.cost===0n||d.fees>=cover(buy,d.cost)),'Prior deficit')
 return {d,count,standard:count>=3&&(buy||unwrapped)}
}

// Price a declared upper bound, NOT estimated consumption. Fee terms must be
// pinned by proofs before signing. A cold route has no sample utilization.
function propose(cfg,state,buy,head,now){
 const {d,count,standard}=inspect(cfg,state,buy,now)
 check(head.chain===99901&&word(head.hash)&&integer(head.block)&&head.block>0n&&nowOk(head.at,now)&&
  head.sources.length===2&&head.sources.every(x=>typeof x==='string'&&x.trim()===x&&x.length)&&
  head.sources[0]!==head.sources[1]&&integer(head.maxFee)&&head.maxFee>0n&&head.maxFee<=settleCaps.capPrice,'Gas observation')
 if(standard)return {mode:'Price2312A',samples:count,submissionEnabled:false}
 const ceiling=settleCaps.capUnits*head.maxFee
 const fee=cover(buy,ceiling)
 check(fee<=BigInt(executorFeeCaps[+buy])&&d.fees+fee>=cover(buy,d.cost+ceiling),'Budget')
 if(buy&&state.usdc+fee>=batch)check(d.cost+ceiling<=net,'Batch')
 return Object.freeze({mode:'STARTUP_MAXIMUM',submissionEnabled:false,chain:99901,market:cfg.market,policy:cfg.startupPolicy,
  nonce:state.nonce,buy,samples:count,fee,ceiling,maxFee:head.maxFee,hash:head.hash,block:head.block,
  at:Math.min(state.at,head.at),estimatedConsumption:null,conversionReserve:buy?0n:unwrap})
}

// Observe the contemporary fee market before asking for consent. The gas
// required by settle() is unknown until its exact signature exists.
async function observeFees(providers,clock=Date.now){
 check(providers.length===2&&providers[0].rpc!==providers[1].rpc&&providers[0].origin!==providers[1].origin,'Gas sources')
 const at=clock()
 const rows=await Promise.all(providers.map(async({rpc})=>{
  const [chain,head,gas,h]=await Promise.all([rpc.send('eth_chainId',[]),rpc.send('eth_getBlockByNumber',['latest',false]),
   rpc.send('eth_gasPrice',[]),rpc.send('eth_feeHistory',['0x5','latest',[50]])])
  const block=BigInt(head.number),end=BigInt(h.oldestBlock)+4n
  check(BigInt(chain)===99901n&&word(head.hash)&&BigInt(head.baseFeePerGas)>0n&&BigInt(gas)>0n&&
   end<=block+3n&&end+3n>=block&&h.reward.length===5&&h.baseFeePerGas.length===6,'Gas head')
  const max=(a,b)=>a>b?a:b
  // Same five-block median as Gas.quote. A suggested tip is not an
  // additional charge on top of the live total price. Require actual rewards.
  const rewards=h.reward.map(x=>BigInt(x[0]))
  check(rewards.every(n=>n>=0n),'Gas reward')
  const priority=rewards.sort((a,b)=>a<b?-1:a>b?1:0)[2]
  return {block,hash:head.hash,maxFee:max(BigInt(gas),priority+max(BigInt(head.baseFeePerGas),BigInt(h.baseFeePerGas[5])))}
 }))
 rows.sort((a,b)=>a.block<b.block?-1:1)
 const [lo,hi]=rows
 check(hi.block-lo.block<=8n,'Gas head')
 const anchors=await Promise.all(providers.map(({rpc})=>rpc.send('eth_getBlockByNumber',[E.toQuantity(lo.block),false])))
 check(anchors.every(h=>h.hash===lo.hash&&BigInt(h.number)===lo.block)&&
  (hi.block!==lo.block||hi.hash===lo.hash),'Gas reorg')
 return {chain:99901,sources:providers.map(x=>x.origin),at,block:lo.block,hash:lo.hash,maxFee:hi.maxFee>lo.maxFee?hi.maxFee:lo.maxFee}
}

// Post-consent dry run only. Neither this function nor a success return
// transfers a signed order to a queue or enables a write.
async function verifyExact({cfg,state,offer,ticket,tx,abi,providers,clock=Date.now}){
 const now=clock(),o=ticket.message
 check(cfg.mode==='SIGNED'&&providers.length===2&&BigInt(tx.chainId)===99901n&&
  ticket.s.key===require('./client.cjs').identity(cfg)&&!ticket.approvals.length,'Route')
 check(!tx.accessList?.length&&Object.keys(tx).every(k=>['from','to','nonce','data','value','chainId','accessList'].includes(k)),'Unexpected transaction fields')
 const q=propose(cfg,state,o.buy,{chain:99901,at:offer.at,block:offer.block,hash:offer.hash,
  maxFee:offer.maxFee,sources:providers.map(x=>x.origin)},now)
 check(offer.mode==='STARTUP_MAXIMUM'&&Object.keys(q).every(k=>q[k]===offer[k])&&
  q.mode===offer.mode&&providers[0].rpc!==providers[1].rpc&&same(tx.to,cfg.pool)&&same(tx.from,cfg.executor)&&
  same(o.executor,cfg.executor)&&same(o.owner,cfg.owner)&&BigInt(o.nonce)===ticket.s.nonce&&
  BigInt(tx.nonce)===state.nonce&&BigInt(tx.value||0)===0n&&BigInt(o.executorFee)===offer.fee&&
  ticket.total===ticket.q.input+offer.fee&&ticket.total<=BigInt(o.maxIn)&&ticket.q.output>=BigInt(o.minOut)&&
  ticket.q.poolFee<=BigInt(o.maxPoolFee)&&ticket.deadline*1000n>BigInt(now),'Review changed')
 const iface=new E.Interface(abi)
 const args=iface.decodeFunctionData('settle',tx.data)
 check(iface.encodeFunctionData('settle',args)===tx.data&&args[3]!=='0x','Settlement calldata')
 const frame=E.keccak256(E.AbiCoder.defaultAbiCoder().encode([iface.getFunction('settle').inputs[1]],[args[1]]))
 const actual={...args[0].toObject(),frame}
 const domain={name:'PROMMX Dynamic',version:'2.3.12A',chainId:99901,verifyingContract:cfg.pool}
 check(E.TypedDataEncoder.hash(domain,ticket.types,actual)===ticket.digest&&
  E.TypedDataEncoder.hash(domain,ticket.types,o)===ticket.digest,'Wrong intent')
 const rpc=providers.map(({rpc})=>(method,params)=>rpc.send(method,params))
 const previous={chain:99901,block:String(offer.block),hash:offer.hash}
 const g=await Gas.quote({chain:99901,rpc,tx,previous,capWei:cap,...settleCaps})
 check(!g.legacy&&BigInt(g.ceiling)<=offer.ceiling&&BigInt(g.maxFee)<=offer.maxFee,'GAS_REVIEW')
 const call=Gas.apply(tx,g)
 for(const read of rpc){
  const [latest,pending,balance]=await Promise.all(['latest','pending'].map(t=>read('eth_getTransactionCount',[cfg.executor,t]))
   .concat([read('eth_getBalance',[cfg.executor,'latest'])]))
  check(BigInt(latest)===state.nonce&&BigInt(pending)===state.nonce&&BigInt(balance)>=state.native,'Executor changed')
  await read('eth_call',[call,'latest'])
 }
 const done=clock()
 check(nowOk(offer.at,done)&&ticket.deadline*1000n>BigInt(done),'Expired review')
 return {gas:g,fee:offer.fee,submissionEnabled:false}
}
// The original estimator is only reachable with real same-route samples,
// including a confirmed conversion for WHYPE sales. Never fabricate a row.
function standardRate(cfg,state,ticket,quote,g,now){
 const buy=ticket.message.buy
 check(inspect(cfg,state,buy,now).standard&&ticket.s.key===require('./client.cjs').identity(cfg),'History not ready')
 const rows=state.receipts
 compatibleFee(rows,quote,ticket,cfg,BigInt(Math.floor(now/1000)))
 const estimate=require('../live2312a/policy.cjs').rate(state,rows,buy,BigInt(g.price),BigInt(g.ceiling),g)
 check(estimate.fee===quote.fee&&BigInt(g.ceiling)<=quote.gasCeiling,'GAS_REVIEW')
 return {estimate,submissionEnabled:false}
}
module.exports={inspect,propose,observeFees,verifyExact,standardRate}
