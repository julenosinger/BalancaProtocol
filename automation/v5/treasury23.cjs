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
// An irreversible execution, its canonical inclusion and its cost are separate facts.
// Never treat a policy exception as a missing transaction or as authority to spend.
const Gas=require('./gas233a.cjs'),Fees=require('./fees233a.cjs')
function execution(p,i,hash,r,tx){
 const a=p.actions[i],addr=a.to||(i?p.mandate:p.amm)
 check(r&&r.transactionHash===hash&&r.status==='0x1'&&tx?.hash===hash&&tx.blockHash===r.blockHash&&
  tx.blockNumber===r.blockNumber&&+tx.chainId===p.chain&&+tx.nonce===+a.nonce&&match(tx.from,a.from)&&
  BigInt(tx.value)===0n&&keccak256(tx.input)===a.dataHash&&
  (a.to?match(tx.to,a.to):tx.to===null&&match(r.contractAddress,addr)),'TRANSACTION_MISMATCH')
 check((!r.from||match(r.from,a.from))&&(!r.to||match(r.to,a.to))&&
  (tx.transactionIndex==null||tx.transactionIndex===r.transactionIndex),'TRANSACTION_MISMATCH')
 const logs=r.logs.filter(l=>[p.amm,p.mandate,p.proofs].includes(getAddress(l.address)))
 check(logs.length===a.logs.length&&logs.every((l,j)=>match(l.address,addr)&&!l.removed&&l.blockHash===r.blockHash&&
  l.transactionHash===hash&&l.blockNumber===r.blockNumber&&l.data===a.logs[j].data&&
  JSON.stringify(l.topics)===JSON.stringify(a.logs[j].topics)),'EVENT_MISMATCH')
}
function assessReceipt(p,i,hash,r,tx){
 execution(p,i,hash,r,tx)
 return Fees.bill(p,i,hash,Fees.evidence(i,r,tx))
}
function inspectReceipt(p,i,hash,r,tx){
 const bill=assessReceipt(p,i,hash,r,tx)
 check(!bill.deviations.length,'GAS_OUT_OF_SCOPE')
 return bill
}
function reconcileFees(p,entries,handoffs={}){
 const rows=entries.map(({bill},i)=>{
  check(bill?.step===i+1&&F.hash(bill.hash),'BAD_GAS_EVIDENCE')
  const req=handoffs[i]
  const changed=[]
  if(req){
   check(req.planHash===p.planHash&&+req.nonce===+p.actions[i].nonce&&req.dataHash===p.actions[i].dataHash,'BAD_HANDOFF')
   if(bill.gasLimit!==req.gas)changed.push('GAS_LIMIT')
   if(bill.maxWei!==req.price)changed.push('FEE_CAP')
   if(bill.type!=null&&(bill.type>=2)!==(req.type===2))changed.push('FEE_MODEL')
   if(req.type===2&&bill.priorityWei!==req.tip)changed.push('PRIORITY_FEE')
  }
  return {...bill,handoff:req?'RECORDED':'UNKNOWN',changed,
   estimate:req?.estimate??null,requestedGas:req?.gas??null,requestedPrice:req?.price??null,
   signedMaximumWei:bill.gasLimit&&bill.maxWei?String(BigInt(bill.gasLimit)*BigInt(bill.maxWei)):null}
 })
 const sum=k=>String(rows.reduce((n,x)=>n+BigInt(x[k]),0n))
 return {rows,feeWei:sum('feeWei'),excessPriceWei:sum('excessPriceWei'),
  ceilingWei:String(Gas.budget(p)),
  incidents:rows.filter(x=>x.compliance!=='WITHIN_SCOPE'||x.changed.length).map(x=>x.step)}
}
function handoff(p,i,tx,gasPlan){
 const a=p.actions[i]
 check(a&&tx.chainId===toQuantity(p.chain)&&tx.from===a.from&&(tx.to??null)===a.to&&tx.value==='0x0'&&
  tx.nonce===toQuantity(a.nonce)&&keccak256(tx.data)===a.dataHash,'BAD_HANDOFF')
 return {planHash:p.planHash,nonce:a.nonce,dataHash:a.dataHash,...Gas.request(p,i,tx,gasPlan)}
}

const {Interface}=require('./hash23.mjs')
const {address:multicall,codeHash}=require('../group.cjs')
const aggregate=new Interface(['function aggregate((address target,bytes callData)[]) returns(uint256,bytes[])',
 'function getCurrentBlockTimestamp() view returns(uint256)','function getChainId() view returns(uint256)'])
const block=t=>['eth_getBlockByNumber',[t,false]]
const cache=new WeakMap(),waiting=new WeakMap()
function invalidate(rpc){cache.set(rpc,{});waiting.delete(rpc)}
// While one finalized cursor is demonstrably behind, poll just that path
// before downloading more historical payloads. This hint can only defer work.
// A higher cursor always triggers the regular two-provider proof.
async function pendingHeight(rpc,p,key,history){
 const lag=waiting.get(rpc)
 if(!lag||lag.key!==key||lag.history!==history.join('/')||rpc[lag.j]!==lag.provider)return
 const {j,included}=lag
 try{
  const [id,b]=await rpc[j]([['eth_chainId',[]],block('finalized')],'Finality progress')
  check(+id===p.chain,'WRONG_CHAIN')
  if(b&&+F.header(b).number<included)throw Object.assign(Error('FINALITY_NOT_VERIFIED'),{
   view:{stage:'Finality',source:j?'Public RPC':'Wallet RPC'},pending:{included,finalized:+b.number}})
 }catch(e){if(e.message!=='UNSUPPORTED_READ')throw e}
 waiting.delete(rpc)
}
async function both(rpc,stage,fn){
 // Wait for both paths to drain even on error. No orphaned requests on retry.
 const results=await Promise.allSettled(rpc.map(async(batch,j)=>{
  try{return await fn(batch,j)}
  catch(e){
   if(e instanceof Error&&!e.rpc)e.view={source:j?'Public RPC':'Wallet RPC',stage}
   throw e
  }
 }))
 for(const v of results)if(v.status==='rejected')throw v.reason
 return results.map(v=>v.value)
}
async function verifyHistory(p,history,rpc,clock=Date.now,options={}){
 const {checkpoint,progress=()=>{}}=options
 check(history.length<=8&&history.every(F.hash)&&new Set(history).size===history.length,'BAD_HISTORY')
 check(rpc.length===2&&rpc[0]!==rpc[1],'SECOND_PROVIDER_REQUIRED')
 if(!history.length)return []
 const key=[p.chain,p.planHash,p.roles.treasury,p.priceCapWei].join('/')
 await pendingHeight(rpc,p,key,history)
 const previous=cache.get(rpc)
 const hit=previous?.key===key&&previous.providers.every((v,i)=>rpc[i]===v)&&
  previous.history.every((h,i)=>history[i]===h)?previous:null
 // Only an already settled pair can skip raw receipt and creation input downloads.
 // Neither a persistent journal nor a server flag is trusted as a checkpoint.
 const now=clock(),reuse=hit&&now>=hit.at&&now-hit.at<120000
 progress(reuse?'Rechecking finalized blocks…':'Checking deployment receipts and finality…')
 const reports=await both(rpc,'Finality',async(batch,j)=>{
  const prior=hit?.reports[j]
  const verifiedCount=reuse?hit.history.length:0
  const missing=history.slice(verifiedCount).flatMap(h=>[['eth_getTransactionReceipt',[h]],['eth_getTransactionByHash',[h]]])
  const [chainId,...rows]=await batch([['eth_chainId',[]],...missing],'Receipts')
  check(+chainId===p.chain,'WRONG_CHAIN')
  const receipts=history.map((tx,i)=>{
   if(i<verifiedCount)return prior.receipts[i]
   const j=2*(i-verifiedCount),r=rows[j]
   check(r&&rows[j+1],'RECEIPT_PENDING')
   check(r.status!=='0x0','REVERTED_STOP')
   execution(p,i,tx,r,rows[j+1])
   const fee=Fees.evidence(i,r,rows[j+1])
   const {transactionHash,transactionIndex,blockNumber,blockHash,status}=r
   F.quantity(blockNumber);F.quantity(transactionIndex)
   return {transactionHash,transactionIndex,blockNumber,blockHash,status,fee}
  })
  const heights=[...new Set(receipts.map(r=>r.blockNumber))]
  // Optional safe is never used in lieu of finalized. Some wallets reject
  // named tags. Only a separately attested finalized tag may replace one.
  let safe,finalized,blocks
  try{
   ;[safe,finalized,...blocks]=await batch([block('safe'),block('finalized'),...heights.map(block)],'Finality')
  }catch(e){
   if(e.message!=='UNSUPPORTED_READ'||!['safe','finalized'].includes(e.rpc?.tag))throw e
   if(e.rpc.tag==='safe'){
    try{[finalized]=await batch([block('finalized')],'Finality')}
    catch(x){if(x.message!=='UNSUPPORTED_READ'||x.rpc?.tag!=='finalized')throw x}
   }
   blocks=await batch(heights.map(block),'Inclusion')
  }
  if(!finalized&&j===0&&checkpoint){
   progress('Checking the independent finalized checkpoint…')
   const c=await checkpoint()
   check(c?.chain===p.chain&&c.source==='Alchemy'&&c.scope==='HISTORICAL_ONLY'&&c.maySign===false&&c.writes===0,'CHECK_FINALITY')
   finalized=c.finalized
  }
  check(finalized,'CHECK_FINALITY')
  F.header(finalized)
  if(safe)F.header(safe)
  const anchors=[...new Set([safe?.number,finalized.number,prior?.finalized.number].filter(Boolean))]
  const headers=await batch(anchors.map(block),'Canonical blocks')
  const [latest]=await batch([block('latest')],'History head')
  for(const tag of [safe,finalized,prior?.finalized].filter(Boolean)){
   const b=headers[anchors.indexOf(tag.number)]
   check(b?.number===tag.number&&b.hash===tag.hash&&b.timestamp===tag.timestamp,'REORG')
  }
  if(prior)check(+finalized.number>=+prior.finalized.number,'FINALITY_REGRESSED')
  const results=history.map((tx,i)=>{
   const receipt=receipts[i],inclusion=blocks[heights.indexOf(receipt.blockNumber)]
   if(prior?.receipts[i])check(prior.receipts[i].blockHash===receipt.blockHash&&prior.receipts[i].blockNumber===receipt.blockNumber,'REORG')
   const result=F.advance(F.start(p.chain,tx,null,String(j)),
    {chainId,tx,receipt,block:inclusion,latest,safe,finalized},clock())
   check(!result.quarantine&&result.canonical,'REORG')
   if(!result.settled){
    const included=+receipt.blockNumber
    if(previous===cache.get(rpc))waiting.set(rpc,{key,history:history.join('/'),included,j,provider:batch})
    throw Object.assign(Error('FINALITY_NOT_VERIFIED'),{pending:{included,finalized:+finalized.number}})
   }
   return result
  })
  return {results,receipts,finalized,fees:receipts.map(r=>({...r.fee,
   base:Fees.uint(blocks[heights.indexOf(r.blockNumber)].baseFeePerGas)}))}
 })
 for(let i=0;i<history.length;i++)F.assertPair(reports[0].results[i],reports[1].results[i])
 // Two honest finalized cursors can advance at different times. Compare the
 // same height on both paths before recording a checkpoint, never two tip hashes.
 const older=+reports[0].finalized.number<=+reports[1].finalized.number?0:1
 const common=reports[older].finalized,other=reports[1-older].finalized
 const peer=common.number===other.number?other:
  (await rpc[1-older]([block(common.number)],'Shared finalized block'))[0]
 check(peer?.number===common.number&&peer.hash===common.hash&&peer.timestamp===common.timestamp,'REORG')
 const checked=[],settled=[],messages=[]
 // Cache only complete proofs in this provider session. A cache hit still
 // requires both finality cursors, inclusion and the same base fee above.
 for(const [i,x] of reports[0].results.entries()){
  const fees=reports.map(v=>v.fees[i])
  const display=message=>{messages[i]=message;options.onFeeRead?.(message,i)}
  let bill
  if(reuse&&i<hit.history.length){
   check(fees.every((f,j)=>f.base===hit.reports[j].fees[i].base),'BASE_FEE_CONFLICT')
   bill=structuredClone(hit.settled[i])
   display(hit.messages[i])
  }else{
   bill=await require('./fee-proof.cjs').settle(p,i,history[i],fees[0],fees[1],
    x.inclusion,reports.map(v=>v.receipts[i].transactionIndex),{...options,onFeeRead:display})
  }
  settled.push(structuredClone(bill))
  checked.push({...x.inclusion,bill})
 }
 if(previous===cache.get(rpc))cache.set(rpc,{key,history:history.slice(),providers:rpc.slice(),at:reuse?hit.at:clock(),reports,settled,messages})
 return checked
}

// Only fixed no-argument, caller-independent getters. The CREATE, administrative
// eth_call, token reconciliation and gas estimate are always direct sender calls.
function group(getters,p){
 const entries=getters.map(g=>[g.to,g.data])
 for(const name of ['getChainId','getCurrentBlockTimestamp'])entries.push([multicall,aggregate.encodeFunctionData(name)])
 const data=aggregate.encodeFunctionData('aggregate',[entries])
 function unpack(raw,b){
  const [height,values]=aggregate.decodeFunctionResult('aggregate',raw)
  check(height>0n&&values.length===entries.length&&aggregate.encodeFunctionResult('aggregate',[height,values])===raw.toLowerCase()&&
   BigInt(values.at(-2))===BigInt(p.chain)&&BigInt(values.at(-1))===BigInt(b.timestamp),'INVALID_GETTER_BATCH')
  return values.slice(0,-2)
 }
 return {data,unpack}
}
async function review(p,history,rpc,clock=Date.now,options={}){
 const included=await verifyHistory(p,history,rpc,clock,options)
 const i=history.length,a=p.actions[i],from=p.roles.treasury
 const fees=reconcileFees(p,included,options.handoffs)
 if(included.length)options.onFees?.(fees)
 const nonceOk=(v,pending)=>a?F.quantity(v)===+p.limits.nonce+i&&v===pending:F.quantity(v)>=+p.limits.nonce+i
 const tx=a?{from,data:a.data,value:a.value,...(a.to?{to:a.to}:{})}:null

 const sample=async(batch,b)=>{
  const t=b.number,q=[],tests=[],getters=[]
  function read(method,args,test,fail){q.push([method,args]);tests.push(x=>check(test(x),fail))}
  const eq=(to,name,value)=>getters.push({to,name,data:id(name).slice(0,10),value})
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
  let balance
  if(a){
   read('eth_getBalance',[from,t],x=>{balance=Fees.uint(x);return balance!==null},'INSUFFICIENT_BUDGET')
   read('eth_call',[tx,t],x=>i<2?keccak256(x)===p.expectedRuntime[i?'mandate':'amm']:x==='0x','SIMULATION_FAILED')
  }

  // Verify the helper's pinned runtime at this exact height. Anvil and chains
  // without the helper execute the same checks individually.
  const helper=q.length
  read('eth_getCode',[multicall,t],x=>x==='0x'||keccak256(x)===codeHash,'MULTICALL_CHANGED')
  const responses=await batch(q,'Code, reserves and simulation')
  check(responses.length===tests.length,'RPC_INCOMPLETE')
  tests.forEach((fn,index)=>fn(responses[index]))
  F.fresh(b,clock())
  const packed=responses[helper]!=='0x',g=group(getters,p)
  const calls=packed?[['eth_call',[{to:multicall,data:g.data},t]]]:getters.map(({to,data})=>['eth_call',[{to,data},t]])
  const results=await batch(calls,'Roles and limits')
  const values=packed?g.unpack(results[0],b):results
  check(values.length===getters.length,'RPC_INCOMPLETE')
  getters.forEach(({name,value},idx)=>check(/^0x[0-9a-f]{64}$/i.test(values[idx])&&
    BigInt(values[idx])===BigInt(value),'STATE_CHANGED_'+name))
  const [again,live,pending,price,gas]=await batch([block(t),['eth_getTransactionCount',[from,'latest']],
   ['eth_getTransactionCount',[from,'pending']],...(a?[['eth_gasPrice',[]],['eth_estimateGas',[tx]]]:[])],'Nonce and gas')
  check(again?.number===t&&again.hash===b.hash&&again.timestamp===b.timestamp,'REORG')
  check(nonceOk(live,pending),'NONCE_BUSY_OR_ALREADY_SENT')
  F.fresh(b,clock())
  if(a)check(F.quantity(gas)>0&&F.quantity(price)>0,'GAS_LIMIT')
  return {gas:+gas,price:+price,block:b,balance:balance?.toString(),base:again.baseFeePerGas}
 }
 let views
 for(let n=0;n<2;n++){
  try{
   options.progress?.(n?'Block expired. Refreshing all live checks…':'Simulating on a fresh block with both providers…')
   const heads=await both(rpc,'Live block',async batch=>{
    const [chain,h,nonce,pending]=await batch([['eth_chainId',[]],block('latest'),
     ['eth_getTransactionCount',[from,'latest']],['eth_getTransactionCount',[from,'pending']]],'Live block')
    check(+chain===p.chain,'WRONG_CHAIN')
    check(nonceOk(nonce,pending),'NONCE_BUSY_OR_ALREADY_SENT')
    F.fresh(h,clock())
    return h
   })
   const b=heads.reduce((x,y)=>+x.number<=+y.number?x:y)
   check(heads.every(h=>h.number!==b.number||h.hash===b.hash)&&included.every(x=>+b.number>=+x.number),'REORG')
   F.fresh(b,clock())
   views=await both(rpc,'Simulation',batch=>sample(batch,b))
   // A slow extension can consume the rest of this block's usable life.
   // Include its final identity check in the bounded live resample.
   await options.checkAccount?.()
   F.fresh(b,clock())
   break
  }catch(e){
   if(n||e.message!=='STALE_BLOCK')throw e
  }
 }
 if(!a)return {included,fees,block:views[0].block,complete:true}
 check(fees.rows.every(x=>x.gasLimit!==null&&x.maxWei!==null&&x.type!==null&&(x.type<2||x.priorityWei!==null)),'UNPROVEN_GAS_FIELDS')
 const gasPlan=Gas.quote(p,i,fees,views,options.gas,options.previous)
 return {included,fees,estimate:gasPlan.estimate,price:gasPlan.price,views,gasPlan,
  tx:{...tx,nonce:toQuantity(a.nonce),chainId:toQuantity(p.chain),...gasPlan.fields}}
}
module.exports={decode,assessReceipt,reconcileFees,handoff,inspectReceipt,review,verifyHistory,invalidate}
