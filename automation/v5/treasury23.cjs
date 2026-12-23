'use strict'
// Browser and Anvil use the same immutable, zero-value ceremony. No free-form transaction.
const F=require('./finality.cjs'),{check}=F
const {keccak256,id,getAddress,toQuantity}=require('./hash23.mjs')
const {pins}=require('../config.cjs')
const digest='0xa098c6ed318a7dce7e4f18817cf683d1a69bec196f020f459ad5fb456e95cc7c'
const zero='0x'+'0'.repeat(40)
function decode(raw){
 check(id(raw)===digest,'PACKAGE_CHANGED')
 const p=JSON.parse(raw)
 check(p.chain===99801&&p.roles.treasury===pins.treasury&&p.actions.length===8&&p.priceCapWei==='120000000'&&
  p.actions.reduce((s,a)=>s+a.gas,0)===16400000,'SCOPE')
 p.actions.forEach((a,i)=>check(a.value==='0x0'&&a.from===pins.treasury&&a.chainId===p.chain&&
  +a.nonce===17+i&&a.to===[null,null,p.amm,p.amm,p.mandate,p.amm,p.mandate,p.mandate][i]&&
  keccak256(a.data)===a.dataHash,'STEP'))
 return p
}
const match=(a,b)=>a&&b&&getAddress(a)===getAddress(b)
function inspectReceipt(p,i,hash,r,tx){
 const a=p.actions[i],addr=a.to||(i?p.mandate:p.amm)
 check(r&&r.transactionHash===hash&&r.status==='0x1'&&tx?.hash===hash&&tx.blockHash===r.blockHash&&
  tx.blockNumber===r.blockNumber&&+tx.chainId===p.chain&&+tx.nonce===+a.nonce&&match(tx.from,a.from)&&
  BigInt(tx.value)===0n&&keccak256(tx.input)===a.dataHash&&
  (a.to?match(tx.to,a.to):tx.to===null&&match(r.contractAddress,addr)),'TRANSACTION_MISMATCH')
 check(+r.gasUsed<=a.gas&&BigInt(r.effectiveGasPrice)<=BigInt(p.priceCapWei),'GAS_OUT_OF_SCOPE')
 const logs=r.logs.filter(l=>[p.amm,p.mandate,p.proofs].includes(getAddress(l.address)))
 check(logs.length===a.logs.length&&logs.every((l,j)=>match(l.address,addr)&&!l.removed&&l.blockHash===r.blockHash&&
  l.transactionHash===hash&&l.blockNumber===r.blockNumber&&l.data===a.logs[j].data&&
  JSON.stringify(l.topics)===JSON.stringify(a.logs[j].topics)),'EVENT_MISMATCH')
}
async function verifyHistory(p,history,rpc,clock=Date.now){
 check(history.length<=8&&history.every(F.hash)&&new Set(history).size===history.length,'BAD_HISTORY')
 check(rpc.length===2&&rpc[0]!==rpc[1],'SECOND_PROVIDER_REQUIRED')
 if(!history.length)return
 const reports=await Promise.all(rpc.map(async(batch,j)=>{
  const heads=['latest','safe','finalized'].map(x=>['eth_getBlockByNumber',[x,false]])
  const [chainId,latest,safe,finalized,...rows]=await batch([['eth_chainId',[]],...heads,
   ...history.flatMap(h=>[['eth_getTransactionReceipt',[h]],['eth_getTransactionByHash',[h]]])])
  check(+chainId===p.chain&&finalized,'CHECK_FINALITY')
  const heights=new Set([safe?.number,finalized.number].filter(Boolean))
  for(let i=0;i<history.length;i++){
   const r=rows[2*i]
   check(r,'RECEIPT_PENDING')
   check(r.status!=='0x0','REVERTED_STOP')
   inspectReceipt(p,i,history[i],r,rows[2*i+1])
   heights.add(r.blockNumber)
  }
  const blocks=await batch([...heights].map(t=>['eth_getBlockByNumber',[t,false]]))
  const at=t=>blocks[[...heights].indexOf(t)]
  for(const h of [safe,finalized].filter(Boolean))check(at(h.number)?.hash===h.hash,'REORG')
  return history.map((tx,i)=>{
   const receipt=rows[2*i],block=at(receipt.blockNumber)
   const result=F.advance(F.start(p.chain,tx,null,String(j)),{chainId,tx,receipt,block,latest,safe,finalized},clock())
   check(!result.quarantine&&result.canonical,'REORG')
   return result
  })
 }))
 for(let i=0;i<history.length;i++)F.assertPair(reports[0][i],reports[1][i])
 return reports[0].map(x=>x.inclusion)
}
async function review(p,history,rpc,clock=Date.now){
 const included=await verifyHistory(p,history,rpc,clock)
 const i=history.length,a=p.actions[i],from=p.roles.treasury
 const tx=a?{from,data:a.data,value:a.value,...(a.to?{to:a.to}:{})}:null
 const sample=async batch=>{
  const [chain,b,n,k,price]=await batch([['eth_chainId',[]],['eth_getBlockByNumber',['latest',false]],
   ['eth_getTransactionCount',[from,'latest']],['eth_getTransactionCount',[from,'pending']],['eth_gasPrice',[]]])
  check(+chain===p.chain,'WRONG_CHAIN')
  F.fresh(b,clock())
  if(a)check(+n===+a.nonce&&n===k,'NONCE_BUSY_OR_ALREADY_SENT')
  const t=b.number,q=[],tests=[]
  function read(method,args,test,fail){q.push([method,args]);tests.push(x=>check(test(x),fail))}
  const eq=(to,name,value,arg='')=>read('eth_call',[{to,data:id(name).slice(0,10)+arg},t],
   x=>/^0x[0-9a-f]{64}$/.test(x)&&BigInt(x)===BigInt(value),'STATE_CHANGED_'+name)
  for(const key of ['amm','proofs','mandate']){
   const exists=i>(key==='mandate'?1:0)
   read('eth_getCode',[p[key],t],x=>exists?keccak256(x)===p.expectedRuntime[key]:x==='0x','WRONG_CODE_OR_DUPLICATE')
   if(!exists)read('eth_getTransactionCount',[p[key],t],x=>x==='0x0','DUPLICATE')
  }
  read('eth_getCode',[from,t],x=>x==='0x','UNEXPECTED_TREASURY_CODE')
  for(const [j,token] of p.tokens.entries()){
   read('eth_getCode',[token,t],x=>keccak256(x)===(j?pins.code.usd:pins.code.base),'TOKEN_CHANGED')
   // A CREATE address may have received ERC-20s from anyone. Check the
   // authenticated vault ledger, never treat such surplus as Treasury capital.
   if(i)read('eth_call',[{to:p.amm,data:id('reconcile(address)').slice(0,10)+token.slice(2).padStart(64,'0')},t],
    x=>/^0x[0-9a-f]{64}0{64}$/.test(x),'CAPITAL_PRESENT')
  }
  const T=require('./tokens23.cjs').resolve(p.chain)
  for(const [addr,hash] of Object.entries(T.code))read('eth_getCode',[addr,t],x=>keccak256(x)===hash,'IMPLEMENTATION_CHANGED')
  for(const [j,slot,addr] of [[0,T.wrapSlot,T.wrapper],[1,T.beaconSlot,T.beacon]]){
   read('eth_getStorageAt',[p.tokens[j],slot,t],x=>BigInt(x)===BigInt(addr),'PROXY_CHANGED')
   eq(p.tokens[j],'decimals()',j?6:18)
  }
  eq(T.beacon,'implementation()',T.usdc)
  if(i){
   eq(p.amm,'base()',p.tokens[0]);eq(p.amm,'usd()',p.tokens[1]);eq(p.proofs,'vault()',p.amm)
   eq(p.amm,'guardian()',p.roles.guardian);eq(p.amm,'reporter()',p.roles.reporter);eq(p.amm,'verifier()',p.roles.verifier)
   if(i>=3)eq(p.amm,'recoveryAdmin()',p.roles.recoveryAdmin)
   eq(p.amm,'paused()',1);eq(p.amm,'treasury()',from);eq(p.amm,'proposedTreasury()',zero)
   eq(p.amm,'revision()',[0,0,0,1,2,2,3,4,5][i]);eq(p.amm,'proofs()',p.proofs)
   eq(p.amm,'hedgeMandate()',i>=6?p.mandate:zero)
   if(i>1){
    eq(p.mandate,'vault()',p.amm);eq(p.mandate,'account()',p.roles.account);eq(p.mandate,'reconciler()',p.roles.reconciler)
    eq(p.mandate,'marketId()',p.genesis.marketId)
    eq(p.mandate,'operator()',zero);eq(p.mandate,'sequence()',i>=7?1:0)
    eq(p.mandate,'epoch()',i===8?1:0)
    eq(p.mandate,'witness()',i>=7?p.roles.witness:p.roles.guardian)
   }
  }
  if(a){
   read('eth_getBalance',[from,t],x=>BigInt(x)>=BigInt(p.priceCapWei)*BigInt(p.actions.slice(i).reduce((s,a)=>s+a.gas,0)),'INSUFFICIENT_BUDGET')
   read('eth_call',[tx,t],x=>i<2?keccak256(x)===p.expectedRuntime[i?'mandate':'amm']:x==='0x','SIMULATION_FAILED')
  }
  // The time budget includes both RPC views. Do not authorize a stale block.
  const responses=await batch(q)
  check(responses.length===tests.length,'RPC_INCOMPLETE')
  tests.forEach((fn,index)=>fn(responses[index]))
  const [again,gas]=await batch([['eth_getBlockByNumber',[t,false]],...(a?[['eth_estimateGas',[tx]]]:[])])
  check(again.hash===b.hash,'REORG')
  F.fresh(b,clock())
  if(a)check(+gas>0&&+gas<=a.gas&&+price>0&&+price<=+p.priceCapWei,'GAS_LIMIT')
  return {gas:+gas,price:+price,block:b}
 }
 const views=await Promise.all(rpc.map(sample))
 if(!a)return {included,complete:true}
 const estimate=Math.max(...views.map(x=>x.gas)),price=Math.max(...views.map(x=>x.price))
 return {included,estimate,price,views,tx:{...tx,nonce:toQuantity(a.nonce),chainId:toQuantity(p.chain),
  gas:toQuantity(Math.min(a.gas,Math.ceil(estimate*1.15))),gasPrice:toQuantity(price)}}
}
module.exports={decode,inspectReceipt,review,verifyHistory}
