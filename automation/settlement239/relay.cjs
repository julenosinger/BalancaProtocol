'use strict'
// Run one writer per chain, router and dedicated gas account. The transaction
// signer is an injected capability separate from the four proof services.

const E=require('../../vault/node_modules/ethers')
const {encode,verify,iface,erc,check,feeFor}=require('../../vault/intent239.cjs')
const V5=new E.Interface(require('../v5/compiler232.json').AtomicAMM.abi)
const terminal=['FINALIZED','REVERTED','EXPIRED','REFUSED','CANCELLED']
const TRANSIENT=new Set(['BUSY','UNORDERED','CANDLE_ROLLOVER','STALE_CANDLES','HYPER_RPC_UNAVAILABLE','RPC_THROTTLED',
 'EXPIRED_PROOF','SIGNER_UNAVAILABLE','STALE_READING','SOURCE_UNAVAILABLE','NETWORK_ERROR','TIMEOUT','SERVER_ERROR','STATE_CHANGED'])
const same=(a,b)=>typeof a==='string'&&a.toLowerCase()===b?.toLowerCase()
function verifyEvents(c,i,id,receipt){
 const events=(address,abi,name)=>receipt.logs.filter(l=>same(l.address,address)&&!l.removed).map(l=>{
  try{return abi.parseLog(l)}catch{return null}
 }).filter(l=>l?.name===name).map(l=>l.args)
 const single=(address,abi,name)=>{
  const rows=events(address,abi,name)
  check(rows.length===1,'LOG_'+name)
  return rows[0]
 }
 const e=single(c.router,iface,'Settled'),s=single(c.amm,V5,'Swap'),a=single(c.amm,V5,'AtomicTrade')
 check(e.authorization===id&&e.id===a.id&&s[0]===a.id&&e.owner===i.owner&&e.nonce===BigInt(i.nonce)&&
  e.trader===i.trader&&s[1]===i.trader&&s[2]===i.buy&&s[3]===BigInt(i.size)&&e.executor===receipt.from,'FILL')
 const feeNet=events(i.tokenIn,erc,'Transfer').reduce((n,l)=>n+(l.to===receipt.from?l.value:0n)-(l.from===receipt.from?l.value:0n),0n)
 if(receipt.from!==i.owner)check(feeNet===e.executorFee,'EXECUTOR_CREDIT')
 check(e.spent<=BigInt(i.maxIn)&&e.received>=BigInt(i.minOut)&&e.poolFee<=BigInt(i.maxPoolFee)&&
  e.executorFee===BigInt(i.executorFee)&&s[4].fee===e.poolFee&&s[4].input+e.executorFee===e.spent&&s[4].output===e.received,'AMOUNTS')
 const net=token=>events(token,erc,'Transfer').reduce((n,l)=>n+(l.to===i.owner?l.value:0n)-(l.from===i.owner?l.value:0n),0n)
 check(net(i.tokenIn)===-e.spent&&net(i.tokenOut)===e.received,'TRANSFER')
 return {trade:e.id,paid:String(e.spent),received:String(e.received),poolFee:String(e.poolFee),executorFee:String(e.executorFee)}
}
function create({file,config:c,primary,audit,signer,proof,abi,price,storage,admit,tip,protect,clock=Date.now,log=()=>{}}){
 check(primary!==audit&&file&&typeof price==='function'&&signer.address&&BigInt(c.gasCap)>0n&&BigInt(c.gasPriceCap)>0n,'CONFIG')
 const db=storage||new (require('node:sqlite').DatabaseSync)(file)
 db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS queue(id TEXT PRIMARY KEY,network TEXT,owner TEXT,nonce TEXT,packet TEXT,stage TEXT,hash TEXT,tries INTEGER,due INTEGER,details TEXT, UNIQUE(network,owner,nonce));')
 const network=[c.chain,c.router,signer.address].join('/')
 const row=id=>db.prepare('SELECT * FROM queue WHERE network=? AND id=?').get(network,id)
 const update=(id,stage,details={},delay=0,hash=null)=>{
  db.prepare('UPDATE queue SET stage=?,details=?,hash=COALESCE(?,hash),due=? WHERE network=? AND id=?').run(stage,JSON.stringify(details),hash,clock()+delay,network,id)
  log({stage,id,at:clock(),...details})
 }
 const status=id=>{
  const x=row(id)
  return x&&{id,chain:c.chain,router:c.router,stage:x.stage,hash:x.hash,tries:x.tries,...JSON.parse(x.details),timings:latency(id)}
 }
 // Persist milestones for restart-safe latency measurement. No wallet data in metrics.
 db.exec('CREATE TABLE IF NOT EXISTS timings239(id TEXT PRIMARY KEY,received INTEGER,started INTEGER,proofStart INTEGER,proofEnd INTEGER,sent INTEGER,ack INTEGER,included INTEGER,final INTEGER,blockHash TEXT)')
 const mark=(id,phase)=>{
  check(['started','proofStart','proofEnd','sent','ack','final'].includes(phase),'TIMING')
  db.prepare('UPDATE timings239 SET '+phase+'=? WHERE id=?').run(clock(),id)
 }
 const latency=(id)=>{
  const t=db.prepare('SELECT * FROM timings239 WHERE id=?').get(id)
  const ms=(b,a)=>b!=null&&a!=null&&b>=a?b-a:null
  return t?{queue:ms(t.started,t.received),proofs:ms(t.proofEnd,t.proofStart),
   admissionToProofs:ms(t.proofEnd,t.received),dispatch:ms(t.sent,t.proofEnd),
   rpcAcceptance:ms(t.ack,t.sent),inclusion:ms(t.included,t.sent),finality:ms(t.final,t.included),
   admissionToFinality:ms(t.final,t.received)}:{}
 }
 const router=new E.Contract(c.router,abi,primary)
 const mandate=new E.Contract(c.mandate,['function lastObservation() view returns(uint256)'],primary)
 const ready=async(i,signature,id,preparing=false)=>{
  const heads=await Promise.all([primary,audit].map(p=>p.getBlock('latest')))
  const head=heads[0].number<=heads[1].number?heads[0]:heads[1]
  check(head&&Math.abs(clock()-head.timestamp*1000)<15000,'STALE_BLOCK')
  const blockTag=head.number
  const [networkId,code,implementation,market,confirmed,impl,otherId,canonical,verified,mirror,mirrorImpl,source,ownerCode,otherCode,prev,otherPrev]=await Promise.all([
   primary.send('eth_chainId',[]),primary.getCode(c.router,blockTag),router.implementation({blockTag}),
   router.pool({blockTag}),router.validate(i,signature,{blockTag}),primary.getCode(c.implementation,blockTag),
   audit.send('eth_chainId',[]),audit.getBlock(blockTag),router.connect(audit).validate(i,signature,{blockTag}),
   audit.getCode(c.router,blockTag),audit.getCode(c.implementation,blockTag),primary.getBlock(blockTag),
   primary.getCode(i.owner,blockTag),audit.getCode(i.owner,blockTag),
   preparing?mandate.lastObservation({blockTag}):null,
   preparing?mandate.connect(audit).lastObservation({blockTag}):null])
  check(mirror===code&&mirrorImpl===impl&&source?.hash===head.hash&&ownerCode===otherCode,'STATE_CHANGED')
  if(ownerCode==='0x')check(verify(c,{intent:i,signature},Math.floor(clock()/1000))===id,'SIGNATURE')
  check(Number(otherId)===c.chain&&canonical?.hash===head.hash&&verified===id,'STATE_CHANGED')
  check(Number(networkId)===c.chain&&market===c.amm&&implementation===c.implementation&&E.keccak256(code)===c.codeHash&&
   E.keccak256(impl)===c.implementationHash&&confirmed===id,'RELEASE')
  check(prev===otherPrev&&(!preparing||prev<=BigInt(head.timestamp)),'STATE_CHANGED')
  return {head,previous:Number(prev)}
 }
 let busy=false
 const health=()=>({chain:c.chain,router:c.router,busy,queue:db.prepare(
  'SELECT stage,count(*) n,min(due) oldest FROM queue WHERE network=? GROUP BY stage').all(network)})
 const add=async packet=>{
  const received=clock(),{intent:i,signature}=packet,id=encode(c,i).digest
  // Both providers execute validate() at the same canonical block below.
  // Do not repeat the complete credential check before admission.
  check(typeof signature==='string'&&E.isHexString(signature,true)&&signature.length<=8194,'SIGNATURE')
  if(row(id))return status(id)
  const now=Math.floor(received/1000)
  check(Number(i.validAfter)<=now&&now<Number(i.expires),'EXPIRED')
  check(typeof signature==='string'&&(admit?await admit(i):i.executorFee===String(feeFor(c,i.buy))),'FEE_POLICY')
  check(db.prepare("SELECT count(*) n FROM queue WHERE network=? AND stage IN ('QUEUED','PREPARING','PENDING','UNCERTAIN','INCLUDED')").get(network).n<64,'CAPACITY')
  await ready(i,signature,id)
  // Retire only a previous unbroadcast nonce after the chain has passed
  // its signed expiry. Keep the history keyed by digest.
  const old=db.prepare('SELECT id,packet FROM queue WHERE network=? AND owner=? AND nonce=? AND hash IS NULL').get(network,i.owner,i.nonce)
  if(old&&old.id!==id&&Number(JSON.parse(old.packet).intent.expires)<(await primary.getBlock('finalized')).timestamp){
   db.prepare("UPDATE queue SET stage='EXPIRED',nonce=NULL WHERE id=? AND hash IS NULL AND stage!='PREPARING'").run(old.id)
  }
  // A reverted attempt can still be filled by another submitter until expiry.
  // Keep its receipt, but release the queue's uniqueness slot after final expiry.
  const failed=db.prepare("SELECT id,packet FROM queue WHERE network=? AND owner=? AND nonce=? AND stage='REVERTED'").get(network,i.owner,i.nonce)
  if(failed&&Number(JSON.parse(failed.packet).intent.expires)<(await primary.getBlock('finalized')).timestamp)
   db.prepare("UPDATE queue SET nonce=NULL WHERE id=? AND stage='REVERTED'").run(failed.id)
  if(row(id))return status(id)
  check(health().queue.filter(x=>['QUEUED','PREPARING','PENDING','UNCERTAIN','INCLUDED'].includes(x.stage)).reduce((s,x)=>s+x.n,0)<64,'CAPACITY')
  db.prepare('INSERT OR IGNORE INTO queue VALUES(?,?,?,?,?,?,NULL,0,?,?)').run(id,network,i.owner,i.nonce,
   JSON.stringify({intent:i,signature}),'QUEUED',clock(),'{}')
  check(row(id),'NONCE_CONFLICT')
  db.prepare('INSERT OR IGNORE INTO timings239(id,received) VALUES(?,?)').run(id,received)
  return status(id)
 }
 async function reconcile(x){
  const {intent:i}=JSON.parse(x.packet)
  const receipts=await Promise.all([primary,audit].map(async p=>{
   const [networkId,r]=await Promise.all([p.send('eth_chainId',[]),p.getTransactionReceipt(x.hash)])
   check(Number(networkId)===c.chain,'NETWORK')
   if(!r)return null
   const [block,final,tx]=await Promise.all([p.getBlock(r.blockNumber),p.getBlock('finalized'),p.getTransaction(x.hash)])
   check(block?.hash===r.blockHash&&block.transactions[r.index]===x.hash&&r.hash===x.hash&&
    tx?.to===c.router&&tx.from===signer.address&&tx.chainId===BigInt(c.chain)&&r.from===signer.address,'RECEIPT')
   return {finalized:!!final&&final.number>=block.number,block:block.number,blockHash:r.blockHash,done:r.status===1,gas:String(r.gasUsed),gasCost:String(r.fee),
    ...(r.status===1?verifyEvents(c,i,x.id,r):{})}
  }))
  if(!receipts.every(Boolean)){
   if(x.stage==='INCLUDED'){
    db.prepare('UPDATE timings239 SET included=NULL,blockHash=NULL WHERE id=?').run(x.id)
    update(x.id,'UNCERTAIN',{reason:'RECEIPT_MISSING'})
   }
   return status(x.id)
  }
  const [{finalized:left,...a},{finalized:right,...b}]=receipts
  check(JSON.stringify(a)===JSON.stringify(b),'FINALITY_DISAGREEMENT')
  db.prepare('UPDATE timings239 SET included=?,blockHash=? WHERE id=? AND (included IS NULL OR blockHash<>?)')
   .run(clock(),a.blockHash,x.id,a.blockHash)
  if(!left||!right){
   // Keep the receipt non-final. Only a canonical inclusion on BOTH sources
   // releases the sending lane. Keep polling finality without a second send.
   update(x.id,'INCLUDED',a,c.finalityPoll||3500)
   return status(x.id)
  }
  mark(x.id,'final')
  update(x.id,a.done?'FINALIZED':'REVERTED',a)
  return status(x.id)
 }
 async function work(x){
  if(x.hash)return reconcile(x)
  const {intent:i,signature}=JSON.parse(x.packet),start=clock()
  try{
   if(start+20000>=Number(i.expires)*1000){update(x.id,'REFUSED',{reason:'SHORT_WINDOW'});return}
   // Source observations include publication lag. Do not request a signed
   // order while the latest closed observation predates authorization.
   mark(x.id,'started')
   const addr=signer.address
   const [{head,previous},balance,nonce,pending,feeData,altNonce,altPending,altBalance]=await Promise.all([
    ready(i,signature,x.id,true),primary.getBalance(addr),primary.getTransactionCount(addr,'latest'),
    primary.getTransactionCount(addr,'pending'),tip?null:primary.getFeeData(),
    audit.getTransactionCount(addr,'latest'),audit.getTransactionCount(addr,'pending'),tip?audit.getBalance(addr):null])
   const fees=tip?tip(head.baseFeePerGas):feeData
   if(tip)check(altBalance===balance,'STATE_CHANGED')
   check(nonce===altNonce&&pending===altPending,'STATE_CHANGED')
   check(nonce===pending,'GAS_ACCOUNT_PENDING')
   check(fees.maxFeePerGas>0n&&fees.maxFeePerGas<=BigInt(c.gasPriceCap)&&fees.maxPriorityFeePerGas!=null,'GAS_PRICE')
   const ceiling=BigInt(c.gasCap)*fees.maxFeePerGas
   check(balance>=ceiling&&await price(i,ceiling,head),'UNFUNDED')
   // A second order can enter the lane just after a fill. The V5 witness
   // must be strictly later than the last accepted read. The data source
   // reports whole seconds and may lag one second behind wall time.
   const opening=Math.max(Number(i.validAfter)+2,previous+2)*1000
   check(opening-clock()<=3000,'STATE_CHANGED')
   if(opening>clock())await new Promise(resolve=>setTimeout(resolve,opening-clock()))
   mark(x.id,'proofStart')
   const t=clock()
   const b=await proof({chain:c.chain,planHash:c.planHash,trader:i.trader,buy:i.buy,size:i.size})
   const measured=clock()
   log({id:x.id,at:measured,stage:'PROOFS',ms:measured-t})
   if(b.error){
    const reason=TRANSIENT.has(b.error)?b.error:'PROOF_REFUSED'
    const e=Error(reason)
    if(['CANDLE_ROLLOVER','STALE_CANDLES'].includes(reason)&&Number.isSafeInteger(b.retryAfterMs)&&b.retryAfterMs>0&&b.retryAfterMs<=9000)
     e.retryAfterMs=Math.max(850,b.retryAfterMs)
    throw e
   }
   check(b.chain===c.chain&&b.planHash===c.planHash&&b.publicGrant&&b.method==='swapAtomic'&&
    b.signatures?.length===4&&new Set(b.signatures).size===4&&b.order.trader===i.trader&&
    b.order.buy===i.buy&&String(b.order.size)===i.size&&String(b.order.nonce)===i.marketNonce,'EVIDENCE')
   check(BigInt(b.order.minOut)>=BigInt(i.minOut)&&BigInt(b.order.maxIn)+BigInt(i.executorFee)<=BigInt(i.maxIn),'OUTSIDE_LIMITS')
   check(BigInt(b.pair.info.observedAt)>=BigInt(i.validAfter),'EXPIRED_PROOF')
   const timeLeft=()=>Number.isSafeInteger(b.expires)&&clock()+1500<b.expires&&clock()+3000<Number(b.order.deadline)*1000
   check(timeLeft(),'EXPIRED_PROOF')
   mark(x.id,'proofEnd')
   const data=router.interface.encodeFunctionData('execute',[i,signature,b.order,b.pair,b.prices,b.signatures])
   const call={from:addr,to:c.router,value:0n,data}
   // Both calls execute all four independent V5 signature and accounting checks.
   const [out,estimate,second]=await Promise.all([primary.call(call),primary.estimateGas(call),audit.call(call)])
   check(second===out,'STATE_CHANGED')
   const gasLimit=(estimate*115n+99n)/100n
   if(protect)await protect({intent:i,id:x.id,estimate,gasLimit,head,fees,evidence:b,call,balance})
   check(E.isHexString(out,32)&&gasLimit<=BigInt(c.gasCap),'SIMULATION')
   const tx=E.Transaction.from({type:2,chainId:c.chain,nonce,gasLimit,maxFeePerGas:fees.maxFeePerGas,
    maxPriorityFeePerGas:fees.maxPriorityFeePerGas,to:c.router,data,value:0n})
   check(timeLeft(),'EXPIRED_PROOF')
   const raw=await signer.signTransaction({type:2,chainId:c.chain,nonce,gasLimit,
    maxFeePerGas:tx.maxFeePerGas,maxPriorityFeePerGas:tx.maxPriorityFeePerGas,to:c.router,data,value:0n})
   const signed=E.Transaction.from(raw)
   check(signed.unsignedHash===tx.unsignedHash&&signed.from===addr,'SIGNER')
   check(timeLeft()&&clock()+3000<Number(i.expires)*1000,'EXPIRED_PROOF')
   // Persist BEFORE handing bytes to the provider. Never re-submit a reserved
   // transaction, even if the process dies before the RPC returns.
   update(x.id,'UNCERTAIN',{nonce,proofMs:measured-t,ms:clock()-start},0,signed.hash)
   mark(x.id,'sent')
   const hash=await primary.send('eth_sendRawTransaction',[raw])
   mark(x.id,'ack')
   check(hash===signed.hash,'HASH')
   update(x.id,'PENDING',{nonce,ms:clock()-start})
  }catch(e){
   if(row(x.id).hash)return
   const code=/^[A-Z_]{2,36}$/.test(e.message)?e.message:(e.code||'PREPARATION')
   if(x.tries<3&&TRANSIENT.has(code)&&clock()+45000<Number(i.expires)*1000)update(x.id,'QUEUED',{reason:code},
    code==='UNORDERED'?1500:code==='CANDLE_ROLLOVER'||code==='STALE_CANDLES'?e.retryAfterMs||21000:21000)
   else update(x.id,'REFUSED',{reason:code})
  }
 }
 async function tick(){
  if(busy)return
  busy=true
  try{
   // One fenced lane per gas account. A timed-out lease is recoverable only
   // before a transaction hash exists. Do not share one account across hosts.
   const open=db.prepare("SELECT * FROM queue WHERE network=? AND stage IN ('PENDING','UNCERTAIN','PREPARING') ORDER BY rowid LIMIT 1").get(network)
   if(open?.hash)return await reconcile(open)
   if(open&&open.due>clock())return
   // Reconcile included hashes on their own cadence. Losing a canonical
   // receipt never permits a repeat of its signed transaction.
   let checked
   const seen=db.prepare("SELECT * FROM queue WHERE network=? AND stage='INCLUDED' AND due<=? ORDER BY due LIMIT 1").get(network,clock())
   if(seen){
    checked=await reconcile(seen)
    if(checked.stage==='UNCERTAIN')return checked
    if(checked.stage==='INCLUDED'&&row(seen.id).due<=clock())throw Error('CANONICAL_RECEIPT_MISSING')
   }
   const x=db.prepare("UPDATE queue SET stage='PREPARING',tries=tries+1,due=? WHERE rowid=(SELECT rowid FROM queue WHERE network=? AND stage IN ('QUEUED','PREPARING') AND hash IS NULL AND due<=? ORDER BY rowid LIMIT 1) RETURNING *").get(clock()+90000,network,clock())
   if(!x)return checked
   await work(x)
   return status(x.id)
  }finally{busy=false}
 }
 return {add,status,tick,health,close:()=>db.close()}
}
module.exports={create,verifyEvents,terminal}
