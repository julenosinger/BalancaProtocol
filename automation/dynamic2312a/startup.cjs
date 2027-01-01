'use strict'
// Isolated, proposed startup accounting. Returns a review, never a grant.
// Pricing has no access to a signer, queue mutator or RPC send operation.
const E=require('../../vault/node_modules/ethers')
const {cap,settleCaps,unwrap,recycle,batch,net,check,auxCaps,floor}=require('../live2311/cost-policy.cjs')
const {executorFeeCaps}=require('../live239/release.json')
const Gas=require('../../vault/gas2311.cjs')
const {pairedMaxFee}=require('./shipping/paired-gas.cjs')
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
 const seen=new Set(),blocks=new Map()
 const totals=[false,true].map(buy=>({buy,count:0,cost:0n,fees:0n,peak:0n}))
 let whype=0n,usdc=0n,approved=0n,output=0n,batchCost=0n
 let nonce=cfg.firstNonce,unwrapped=false,count=0,block=0
 check(integer(nonce),'Initial nonce')
 for(const r of state.receipts){
  check(r.market===cfg.market&&r.chain===99901&&same(r.pool,cfg.pool)&&same(r.executor,cfg.executor)&&
   r.nonce===nonce++&&r.confirmed===true&&r.reconciled===true&&word(r.hash)&&word(r.blockHash)&&
   !seen.has(r.hash.toLowerCase())&&Number.isSafeInteger(r.block)&&r.block>0&&r.block>=block&&
   integer(r.gas)&&r.gas>0n&&integer(r.cost)&&r.cost>0n&&r.cost%r.gas===0n,'Receipt')
  const blockId=r.blockHash.toLowerCase()
  check(!blocks.has(r.block)||blocks.get(r.block)===blockId,'Inconsistent block')
  blocks.set(r.block,blockId)
  seen.add(r.hash.toLowerCase());block=r.block
  const caps=['unwrap','approve'].includes(r.kind)?auxCaps:settleCaps
  check(r.gas<=caps.capUnits&&r.cost<=r.gas*caps.capPrice,'Expense cap')
  if(r.kind==='settle'){
   check(!approved&&!output,'Incomplete conversion')
   if(r.buy)usdc+=r.fee
   else whype+=r.fee
   check(r.policyHash===policyHash&&typeof r.buy==='boolean'&&integer(r.fee)&&r.fee>0n&&
    r.fee<=BigInt(executorFeeCaps[+r.buy])&&r.gas<=r.limit&&r.limit<=settleCaps.capUnits&&
    r.cost<=r.gas*settleCaps.capPrice,'Settlement')
   const total=totals[+r.buy]
   total.count++;total.cost+=r.cost;total.fees+=r.fee
   if(r.gas>total.peak)total.peak=r.gas
   if(r.buy===buy)count++
  }else if(r.kind==='unwrap'){
   check(!approved&&integer(r.converted)&&r.converted<=whype&&r.converted>=output&&r.converted>r.cost,'Conversion')
   whype-=r.converted
   if(output){
    check(batchCost+r.cost<=recycle&&output>=totals[1].cost+batchCost+r.cost,'Conversion deficit')
    totals[1].cost=0n;totals[1].fees=0n;batchCost=0n;output=0n
   }else{
    totals[0].cost+=r.cost
    unwrapped=true
   }
  }else if(r.kind==='approve'){
   check(!output&&!approved&&usdc>=batch&&integer(r.amount)&&r.amount>0n&&r.amount<=batch,'Conversion approval')
   approved=r.amount;batchCost=r.cost
  }else{
   check(r.kind==='batch'&&integer(r.spent)&&r.spent>0n&&r.spent===approved&&r.fee===0n&&
    r.buy===true&&integer(r.received)&&r.received>=floor,'Conversion batch')
   usdc-=r.spent;whype+=r.received;output=r.received;approved=0n;batchCost+=r.cost
   check(batchCost+unwrap<=recycle,'Conversion cost')
  }
 }
 check(nonce===state.nonce,'Incomplete ledger')
 if(!seen.size)check(state.usdc===0n&&state.whype===0n&&state.slots.every(x=>x.count===0&&x.fees===0n&&x.cost===0n),'No prior credit')
 check(state.slots.length===2&&totals.every((t,i)=>{
  const row=state.slots[i]
  return row.buy===t.buy&&row.count===t.count&&integer(row.fees)&&integer(row.cost)&&
   (row.peak===undefined||row.peak===t.peak)&&
   row.cost===t.cost&&row.fees===t.fees
 }),'Settlement totals')
 check(!approved&&!output&&state.usdc===usdc&&state.whype===whype,'Fee balance')
 const d=state.slots[+buy]
 check(d.buy===buy&&integer(d.fees)&&integer(d.cost)&&d.count===count&&
  (count!==0||d.cost===0n&&d.fees===0n)&&
  (d.cost===0n||d.fees>=cover(buy,d.cost)),'Prior deficit')
 return {d,count,totals,standard:count>=3&&(buy||unwrapped)}
}

// Price a declared upper bound, NOT estimated consumption. Fee terms must be
// pinned by proofs before signing. A cold route has no sample utilization.
function propose(cfg,state,buy,head,now){
 const {d,count,standard}=inspect(cfg,state,buy,now)
 check(head.chain===99901&&word(head.hash)&&integer(head.block)&&head.block>0n&&nowOk(head.at,now)&&
  head.sources.length===2&&head.sources.every(x=>typeof x==='string'&&x.trim()===x&&x.length)&&
  head.sources[0].toLowerCase()!==head.sources[1].toLowerCase()&&integer(head.maxFee)&&head.maxFee>0n&&head.maxFee<=settleCaps.capPrice,'Gas observation')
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
 check(providers.length===2&&providers[0].rpc!==providers[1].rpc&&providers.every(p=>typeof p.origin==='string'&&p.origin.trim()===p.origin&&p.origin.length)&&
  providers[0].origin.toLowerCase()!==providers[1].origin.toLowerCase(),'Gas sources')
 const at=clock()
 const rows=await Promise.all(providers.map(async({rpc})=>{
  // Pin history to the same head even when rate limiting spaces out reads.
  const [chain,head]=await Promise.all([rpc.send('eth_chainId',[]),rpc.send('eth_getBlockByNumber',['latest',false])])
  check(BigInt(chain)===99901n&&word(head.hash)&&BigInt(head.number)>=4n,'Gas head')
  const [gas,h]=await Promise.all([rpc.send('eth_gasPrice',[]),rpc.send('eth_feeHistory',['0x5',E.toQuantity(head.number),[50]])])
  const quantity=v=>typeof v==='string'&&/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(v)
  check([chain,head.number,head.baseFeePerGas,gas,h.oldestBlock].every(quantity)&&Array.isArray(h.reward)&&
   h.reward.every(row=>Array.isArray(row)&&row.length===1&&quantity(row[0]))&&Array.isArray(h.baseFeePerGas)&&
   h.baseFeePerGas.every(quantity),'Gas reward')
  const block=BigInt(head.number),end=BigInt(h.oldestBlock)+4n
  check(BigInt(head.baseFeePerGas)>0n&&BigInt(gas)>0n,'Gas price')
  check(h.reward.length===5&&h.baseFeePerGas.length===6,'Gas history length')
  check(end===block,'Gas history height')
  check(BigInt(h.baseFeePerGas[4])===BigInt(head.baseFeePerGas),'Gas history base')
  // Require a five-block reward median from each source.
  const rewards=h.reward.map(x=>BigInt(x[0]))
  check(rewards.every(n=>n>=0n),'Gas reward')
  const priority=rewards.sort((a,b)=>a<b?-1:a>b?1:0)[2]
  return {block,hash:head.hash,base:head.baseFeePerGas,parent:head.parentHash,
   gas:BigInt(gas),priority,forecast:BigInt(h.baseFeePerGas[5])}
 }))
 rows.sort((a,b)=>a.block<b.block?-1:1)
 const [lo,hi]=rows
 check(hi.block-lo.block<=8n,'Gas head')
 const anchors=await Promise.all(providers.map(({rpc})=>rpc.send('eth_getBlockByNumber',[E.toQuantity(lo.block),false])))
 const same=h=>h.hash===lo.hash&&h.base===lo.base&&h.parent===lo.parent
 check(anchors.every(h=>BigInt(h.number)===lo.block&&same({hash:h.hash,base:h.baseFeePerGas,parent:h.parentHash}))&&
  (hi.block!==lo.block||same(hi))&&(hi.block!==lo.block+1n||hi.parent===lo.hash),'Gas reorg')
 return {chain:99901,sources:providers.map(x=>x.origin),at,block:lo.block,hash:lo.hash,maxFee:pairedMaxFee(lo,hi)}
}

// Post-consent dry run only. Neither this function nor a success return
// transfers a signed order to a queue or enables a write.
function measuredCost(offer,g){
 const estimate=BigInt(g.estimate),price=BigInt(g.price),projected=estimate*price
 const limit=BigInt(g.limit),maxFee=BigInt(g.maxFee),ceiling=limit*maxFee
 check(g.chain===99901&&!g.legacy&&estimate>0n&&price>0n&&price<=maxFee&&maxFee<=settleCaps.capPrice&&
  limit===ceil(estimate*115n,100n)&&limit<=settleCaps.capUnits&&projected===BigInt(g.projected)&&
  ceiling===BigInt(g.ceiling)&&ceiling<=offer.ceiling&&maxFee<=offer.maxFee,'GAS_REVIEW')
 // The proof commits to an exact fee. Never replace it, transmit it here or
 // treat excess safety headroom as verified income.
 const fullCoverage=cover(offer.buy,ceiling)
 return Object.freeze({projected,ceiling,conversionReserve:offer.buy?0n:unwrap,fullCoverage,
  reviewedFee:offer.fee,actualCost:null,submissionEnabled:false,
  status:offer.fee!==fullCoverage?'GAS_REVIEW':'ECONOMIC_AUTHORIZATION_REQUIRED'})
}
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
 return {gas:g,fee:offer.fee,comparison:measuredCost(offer,g),submissionEnabled:false}
}
// The original estimator is only reachable with real same-route samples,
// including a confirmed conversion for WHYPE sales. Never fabricate a row.
function standardRate(cfg,state,ticket,quote,g,now){
 const buy=ticket.message.buy
 const verified=inspect(cfg,state,buy,now)
 check(verified.standard&&ticket.s.key===require('./client.cjs').identity(cfg),'History not ready')
 // The historical comparator expects numeric nonces when two receipts share a block.
 const rows=state.receipts.map(r=>{
  check(r.nonce<=BigInt(Number.MAX_SAFE_INTEGER),'Nonce range')
  return {...r,nonce:Number(r.nonce)}
 })
 compatibleFee(rows,quote,ticket,cfg,BigInt(Math.floor(now/1000)))
 const estimate=require('../live2312a/policy.cjs').rate({...state,slots:verified.totals},rows,buy,BigInt(g.price),BigInt(g.ceiling),g)
 check(estimate.fee===quote.fee&&BigInt(g.ceiling)<=quote.gasCeiling,'GAS_REVIEW')
 return {estimate,submissionEnabled:false}
}
module.exports={measuredCost,inspect,propose,observeFees,verifyExact,standardRate}
