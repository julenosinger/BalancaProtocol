// Exchange orders and EVM submissions are independent. A receipt cannot prove a fill.
const {parseUnits}=require('ethers')
const H=require('./hypercore.cjs')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const abs=n=>n<0n?-n:n
const terminal=new Set(['filled','canceled','iocCancel','iocCancelRejected','rejected',
 'marketOrderNoLiquidityRejected','marginCanceled','perpMarginRejected','minTradeNtlRejected',
 'tickRejected','reduceOnlyRejected','reduceOnlyCanceled','selfTradeCanceled','scheduledCancel',
 'oracleRejected','badAloPxRejected','openInterestCapCanceled'])
function reconcile({result,cloid,core,pending,position,dp,proposedAt,quarantine=false}){
 const record=result?.order,o=record?.order
 check(result?.status==='order'&&o?.cloid===cloid&&o.coin===core.coin,'No matching exchange evidence. Keep the mandate open and check the original wallet submission.')
 check(terminal.has(record.status),'Order still open or status unrecognized. Do not resubmit.')
 check(Number.isSafeInteger(o.oid)&&o.oid>=0&&['A','B'].includes(o.side),'Unexpected exchange identity')
 check(!core.orders.some(x=>x.oid===o.oid||x.cloid===cloid),'Conflicting open order')
 if(proposedAt)check(Number.isSafeInteger(o.timestamp)&&BigInt(o.timestamp)>=proposedAt*1000n,'Order predates the proposal')
 const signed=o.side==='A'?-1n:1n
 const original=parseUnits(o.origSz,dp),remaining=parseUnits(o.sz,dp)
 check(original>0n&&remaining>=0n&&remaining<=original&&pending*signed>0n&&abs(pending)<=original,'Proposal side or quantity mismatch')
 const observed=H.reconcileFills(core.rows,o,core.coin),total=parseUnits(observed.observed,dp)
 check(total===original-remaining&&(record.status!=='filled'||remaining===0n),'Incomplete exchange fill history')
 if(/Rejected$|^rejected$/.test(record.status))check(total===0n,'Contradictory rejection')
 // A prior partial on-chain report must cover a complete, unambiguous prefix.
 const rows=[...new Map(core.rows.filter(r=>r.coin===o.coin&&r.oid===o.oid).map(r=>[String(r.tid),r])).values()]
 for(const row of rows)check(Number.isSafeInteger(row.time)&&Number.isSafeInteger(row.tid)&&row.time>=o.timestamp,'Invalid trade chronology')
 rows.sort((a,b)=>a.time-b.time||a.tid-b.tid)
 let prior=original-abs(pending),i=0
 while(prior>0n&&i<rows.length)prior-=parseUnits(rows[i++].sz,dp)
 check(prior===0n&&!(i&&i<rows.length&&rows[i-1].time===rows[i].time),'Ambiguous earlier report')
 const delta=H.reconcileFills(rows.slice(i),o,core.coin)
 const fill=signed*parseUnits(delta.observed,dp),fees=parseUnits(delta.fees,6)
 check(fees>=0n&&abs(fill)<=abs(pending)&&(core.position===position+fill||(quarantine&&core.orders.length===0)),'Exchange position, fees or remaining amount differs. Review history.')
 return {status:record.status,oid:o.oid,fill,fees,positionDrift:core.position-position-fill,ids:delta.trades,observed,remaining,priorTrades:i}
}
function decision({core,base,qty,guard,reported,limit,proposing,time,progressive}){
 const order=H.decision(core,base,qty,guard.minMargin)
 const next=abs(core.position+order),cut=next<abs(core.position)
 check(qty<=limit&&(next<=guard.maxPosition||(guard.marginFresh===true&&cut)),'Mandate order or position limit exceeded')
 if(progressive){
  check(!guard.marginDeficit||cut,'Recover margin or reduce the absolute position first')
  const used=guard.day===BigInt(Math.floor(time/86400000))?guard.dailyUsed:0n
  if(proposing)check(qty+used<=guard.dailyLimit,'Daily proposal limit exceeded')
  check(core.position===reported.position,'Reconcile last fill first')
 }else{
  check(abs(base+core.position+order)<=guard.maxResidual&&(!guard.riskBreach||cut),'Legacy mandate limits exceeded')
 }
 return order
}
// A replacement is admissible only for the same nonce, account, chain and call
// or a mined zero-value self-cancellation. Never release a pending transaction.
async function recoverWriter(call,a,hint){
 const block=n=>call('eth_getBlockByNumber',[n,false])
 const same=(x,y)=>typeof x==='string'&&x.toLowerCase()===y?.toLowerCase()
 check(a?.nonce!=null&&same((await block(a.height))?.hash,a.anchor),'Missing or reorganized wallet reference')
 let hash=hint||a.hash
 if(!hint){
  let lo=BigInt(a.height)+1n,hi=BigInt((await block('latest')).number)
  const hex=n=>'0x'+n.toString(16)
  const consumed=async n=>BigInt(await call('eth_getTransactionCount',[a.from,hex(n)]))>BigInt(a.nonce)
  if(hi>=lo&&await consumed(hi)){
   while(lo<hi){const mid=(lo+hi)/2n;if(await consumed(mid))hi=mid;else lo=mid+1n}
   const b=await call('eth_getBlockByNumber',[hex(hi),true])
   hash=b.transactions.find(t=>same(t.from,a.from)&&BigInt(t.nonce)===BigInt(a.nonce))?.hash||hash
  }
 }
 check(/^0x[0-9a-f]{64}$/i.test(hash),'Submission unresolved. Check wallet history. Do not send again.')
 const tx=await call('eth_getTransactionByHash',[hash]),r=await call('eth_getTransactionReceipt',[hash])
 check(same(tx?.hash,hash)&&same(tx.from,a.from)&&BigInt(tx.nonce)===BigInt(a.nonce)&&BigInt(tx.chainId)===BigInt(a.chain)&&BigInt(tx.value)===0n,'Wrong writer attempt')
 const canceled=same(tx.to,a.from)&&tx.input==='0x'
 check(canceled||(same(tx.to,a.to)&&same(tx.input,a.data)),'Replacement has different effects')
 check(same(r?.transactionHash,hash)&&same(r.from,a.from)&&same(r.to,tx.to)&&same(tx.blockHash,r.blockHash)&&
  BigInt(tx.blockNumber)===BigInt(r.blockNumber)&&BigInt(r.blockNumber)>BigInt(a.height)&&['0x1','0x0'].includes(r.status),'No matching inclusion yet')
 const f=await block('finalized')
 check(f?.hash&&BigInt(f.number)>=BigInt(r.blockNumber)&&same((await block(f.number)).hash,f.hash)&&same((await block(r.blockNumber)).hash,r.blockHash),'Await canonical finality')
 return {hash,blockHash:r.blockHash,block:r.blockNumber,failed:canceled||r.status==='0x0'}
}
module.exports={reconcile,decision,recoverWriter}

// A proposal can be closed with zero fill after an identified reverted writer call.
// Neither an absent order, a disconnect nor a user-supplied hash alone is evidence.
async function revertedIOC({call,chain,account,cloid,hash,proposedAt,core,reported,pending,paused,exchangeStatus,quarantine=false}){
 check(paused&&pending!==0n&&proposedAt>0n,'Pause the market before reviewing a failed writer call')
 check([998,999].includes(chain)&&/^0x[\da-f]{64}$/i.test(hash),'Enter the reverted HyperEVM writer transaction hash')
 check(exchangeStatus==='unknownOid'&&core.orders.length===0&&(core.position===reported||quarantine),'Reconcile the exchange position or open orders first')
 const {Interface,getAddress}=require('ethers')
 const [tx,r]=await Promise.all([call('eth_getTransactionByHash',[hash]),call('eth_getTransactionReceipt',[hash])])
 check(tx?.hash===hash&&r?.transactionHash===hash&&r.status==='0x0'&&tx.blockHash===r.blockHash&&r.blockNumber===tx.blockNumber&&
  tx.to?.toLowerCase()==='0x3333333333333333333333333333333333333333'&&getAddress(tx.from)===getAddress(account)&&
  getAddress(r.from)===getAddress(account)&&getAddress(tx.to)===getAddress(r.to)&&Number(tx.chainId)===chain&&BigInt(tx.value)===0n,'No matching reverted writer transaction')
 const [data]=new Interface(['function sendRawAction(bytes)']).decodeFunctionData('sendRawAction',tx.input)
 const words=data.slice(10).match(/.{64}/g)?.map(x=>BigInt('0x'+x))
 check(data.startsWith('0x01000001')&&data.length===10+7*64&&words[0]===BigInt(core.index)&&words[1]===(pending>0n?1n:0n)&&
  words[3]*10n**10n===abs(pending)&&words[5]===3n&&words[6]===BigInt(cloid),'Unrelated writer payload')
 const block=n=>call('eth_getBlockByNumber',[n,false])
 const f=await block('finalized'),b=await block(r.blockNumber)
 check(b?.hash&&b.hash===r.blockHash&&BigInt(b.timestamp)>=proposedAt&&f?.hash&&BigInt(f.number)>=BigInt(b.number)&&
  (await block(f.number)).hash===f.hash,'Wait for canonical finality')
 return {status:'EVM reverted',fill:0n,fees:0n,ids:[],oid:hash,blockHash:b.hash}
}
module.exports.revertedIOC=revertedIOC
