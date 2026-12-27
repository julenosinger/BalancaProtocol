'use strict'
const E=require('../../vault/node_modules/ethers')
const {create}=require('../settlement239/relay.cjs')
const {encode,erc,terms,check,types,predict}=require('../../vault/intent239.cjs')
const c=require('./release.json'),p=require('./acceptance.json'),fee=require('./policy.cjs')
const net=require('./network.cjs')
const abi=require('../v5/out/IntentSettlement239.sol/IntentSettlement239.json').abi
const wrap=new E.Interface(['function withdraw(uint256)','function deposit() payable'])
const time=()=>Date.now()
const serial=v=>JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x)
const key=x=>E.keccak256(E.toUtf8Bytes(x))
const safeCode=e=>/^[A-Z_0-9]{2,44}$/.test(e?.message)?e.message:'SOURCE_UNAVAILABLE'
function storage(sql){
 return {exec:q=>sql.exec(q.replace(/^PRAGMA .*?; PRAGMA .*?; PRAGMA .*?; /,'')),prepare(q){
  const all=(...args)=>sql.exec(q,...args).toArray()
  return {all,get:(...args)=>all(...args)[0],run:all}
 },close(){}}
}
function network(){
 // Two distinct operators. Limit batch size and never share a block tag
 // across unauthenticated chains or use the wallet as the quorum.
 return [c.rpc[0],'https://elysium.drpc.org'].map(url=>{
  const req=new E.FetchRequest(url)
  req.timeout=6500
  return new E.JsonRpcProvider(req,99901,{cacheTimeout:-1,batchMaxCount:url===c.rpc[0]?8:1,batchStallTime:5,staticNetwork:true})
 })
}
function make(sql,env,rpcs=network()){
 const db=storage(sql)
 const run=(q,...args)=>sql.exec(q,...args).toArray()
 const one=(q,...args)=>run(q,...args)[0]
 db.exec('CREATE TABLE IF NOT EXISTS journal(k TEXT PRIMARY KEY, body TEXT NOT NULL)')
 db.exec('CREATE TABLE IF NOT EXISTS offers(k TEXT PRIMARY KEY, sell TEXT, buy TEXT, issued INTEGER, expires INTEGER)')
 const get=k=>JSON.parse(one('SELECT body FROM journal WHERE k=?',k)?.body||'null')
 const put=(k,v)=>run('INSERT OR REPLACE INTO journal(k,body) VALUES(?,?)',k,serial(v))
 const keep=(k,v)=>{check(!get(k),'DUPLICATE');put(k,v)}
 const [primary,audit]=rpcs
 const live=env.MODE==='LIVE',test=env.MODE==='ACCEPTANCE'
 const signer=new E.Wallet(env.EXECUTOR_239_GAS_KEY)
 check(c.executor===signer.address&&env.EXECUTOR_239_ADDRESS===c.executor,'GAS_ACCOUNT')
 const verified=()=>{
  const pass=get('passed'),expected=env.ACCEPTED_MANIFEST
  return !!pass&&E.isHexString(expected,32)&&expected!==E.ZeroHash&&pass.manifest===expected
 }
 // Enable a separate acceptance record only for an explicitly named, expired,
 // never transmitted intent. The first stop and the old order remain immutable.
 const recovery=()=>get('retired-sale')
 const stopKey=()=>recovery()?'stop/second':'stop'
 const orderKey=owner=>owner===p.addresses[1]&&recovery()?'replacement/'+owner:'order/'+owner
 const retiring=()=>test&&!!env.RETIRE_ID&&!recovery()&&!get('retirement-denied')
 async function retire(){
  try{
   const gate=require('./acceptance-expiry.cjs')
   const old=get('order/'+p.addresses[1])
   check(old&&encode(c,old.intent).digest===old.digest&&get('funding')&&!get('passed'),'OLD_ORDER')
   const inspect=()=>gate.eligible({approval:env.RETIRE_ID,old,stop:get('stop'),alreadyUsed:!!recovery(),
    row:one("SELECT q.id,q.owner,q.nonce,q.stage,q.hash,q.tries,json_extract(q.details,'$.reason') AS reason,t.proofStart,t.proofEnd,t.sent,t.ack,t.included,t.final FROM queue q JOIN timings239 t ON t.id=q.id WHERE q.id=?",old.digest),
    orderCount:one('SELECT count(1) AS n FROM queue').n,prepared:!!get('sim/'+old.digest),
    hasSecond:!!get('order/'+p.addresses[2])||!!get('replacement/'+p.addresses[1])||!!get('stop/second'),
    setupRecords:['wrap','approve-sell','approve-buy'].map(s=>get('setup/'+s))})
   inspect()
   const final=await gate.proven(rpcs,+old.intent.expires)
   if(!final){
    put('retirement-progress',{at:time(),reason:'FINALITY_PENDING'})
    return
   }
   await tape()
   inspect()
   keep('retired-sale',{digest:old.digest,expires:old.intent.expires,at:time(),final})
  }catch(e){
   const reason=safeCode(e)
   put('retirement-progress',{at:time(),reason})
   if(!['STATE_CHANGED','STALE_BLOCK','STALE_READING','SOURCE_UNAVAILABLE'].includes(reason))
    keep('retirement-denied',{reason,at:time()})
  }
 }
 const active=()=>!get(stopKey())&&(!test||(!recovery()&&!env.RETIRE_ID)||recovery()?.digest===env.RETIRE_ID)&&((test&&!get('passed'))||(live&&verified()))
 const recent=()=>run("SELECT id,stage,hash,packet,details FROM queue WHERE stage='FINALIZED' ORDER BY rowid")
  .map(x=>{const {intent:i}=JSON.parse(x.packet);return {...JSON.parse(x.details),id:x.id,hash:x.hash,owner:i.owner,buy:i.buy,recycle:i.owner===c.executor,stage:x.stage}})
 const revenue=()=>fee.ledger(recent(),run("SELECT body FROM journal WHERE k LIKE 'withdraw/%'").map(r=>JSON.parse(r.body)).filter(x=>x.final))
 let tapePromise,tapeAt=0
 function tape(){
  if(!tapePromise||time()-tapeAt>2500){
   tapeAt=time()
   tapePromise=net.book(env.SOURCE).catch(e=>{tapePromise=null;throw e})
  }
  return tapePromise
 }
 function estimate(buy){
  // First-fill gas includes the personal adapter and a cold V5 checkpoint.
  // On real receipts update the sample, retaining a margin for state variance.
  const samples=recent().filter(r=>r.buy===buy&&!r.recycle).slice(-24).map(r=>BigInt(r.gas))
  const units=samples.length?fee.max(samples.reduce(fee.max),buy?725000n:745000n):(buy?740000n:990000n)
  return fee.min(1200000n,fee.ceil(units*108n,100n))
 }
 async function offer(){
  check(active(),'DISABLED')
  const [b,t]=await Promise.all([net.head(rpcs),tape()])
  const balance=await net.paired(rpcs,r=>r.getBalance(c.executor,b.number))
  check(balance>=720000000000000n,'UNFUNDED')
  const q=fee.schedule({units:[estimate(false),estimate(true)],tape:t,at:time(),base:b.base})
  run('DELETE FROM offers WHERE expires<?',time())
  run('INSERT OR REPLACE INTO offers VALUES(?,?,?,?,?)',q.executorFees.join('/'),...q.executorFees,q.at,q.at+600000)
  return {chain:c.chain,router:c.router,...q}
 }
 const control=i=>i.owner===c.executor&&i.buy&&i.executorFee==='0'&&live&&get('recycle')?.digest===encode(c,i).digest
 const admitted=i=>active()&&(control(i)||(
  (live||get(orderKey(i.owner))?.digest===encode(c,i).digest)&&
  BigInt(i.executorFee)>0n&&BigInt(i.executorFee)<=BigInt(c.executorFeeCaps[+i.buy])&&
  !!one('SELECT k FROM offers WHERE '+(i.buy?'buy':'sell')+'=? AND expires>=? LIMIT 1',i.executorFee,time())))
 let prepared=null
 const relay=create({storage:db,file:'durable',primary,audit,abi,config:{...c,finalityPoll:20000},signer,tip:fee.gas,
  admit:admitted,proof:async q=>{
   const response=await net.proof(env.SOURCE,q)
   if(response.error){
    const allowed=require('../v5/failure235.cjs').code(response.error)
    put('proof-status',{at:time(),reason:allowed||'PROOF_REFUSED'})
    if(allowed==='SOURCE_IDENTITY'||allowed==='UNVERIFIED_ACCOUNT')throw Error(allowed)
   }else check(response.publicGrant==='0x3d92c690eabcdfdad8f1eeb2f8df56aadf982a0b27d0cae757058b9ba597a0b0','SCOPE_CHANGED')
   return response
  },
  price:async(i,ceiling,h)=>{
   check(active()&&admitted(i),'DISABLED')
   if(control(i))check(revenue().usdc>=fee.BATCH,'FEE_DEFICIT')
   const [t]=await Promise.all([tape(),net.pinCode(rpcs,{number:h.number,hash:h.hash})])
   const q=fee.limit(t,i.buy,BigInt(i.size),time())
   check(i.buy?q.value+BigInt(i.executorFee)<=BigInt(i.maxIn):q.value>=BigInt(i.minOut),'OUTSIDE_LIMITS')
   prepared={t,digest:encode(c,i).digest}
   return true
  },
  protect:async({intent:i,id,estimate,head,fees,evidence,balance})=>{
   check(prepared?.digest===id&&active()&&admitted(i),'DISABLED')
   const t=prepared.t
   const now=time()
   const size=fee.recycleSize(t,now)
   const epoch=Math.floor(now/1000)
   for(const value of [evidence.pair.info.observedAt,evidence.pair.read.observedAt,evidence.prices.feed.time])
    check(+value<=epoch+1&&+value+15>=epoch+3,'EXPIRED_PROOF')
   check(BigInt(evidence.order.deadline)<=BigInt(i.expires)&&fees.maxFeePerGas<=fee.MAX&&balance>=720000000000000n,'GAS_PRICE')
   if(control(i)){
    check(i.buy&&BigInt(i.size)>=fee.FLOOR&&BigInt(i.maxIn)<=fee.BATCH&&revenue().usdc>=fee.BATCH,'RECYCLE')
   }else{
    const payout=fee.remuneration(i.buy,estimate,fees.maxFeePerGas,size)
    check(payout<=BigInt(i.executorFee),'UNDERFUNDED_FEE')
   }
   put('sim/'+id,{estimate,base:head.baseFeePerGas,at:now,size,deadline:evidence.order.deadline})
  }
 })
 async function auxiliary(k,{owner,kind,amount,nonce,client}){
  check(active()&&BigInt(amount)>0n,'DISABLED')
  const a=get(k)
  if(a?.final)return true
  const isExecutor=owner===c.executor,buy=owner===p.addresses[2]||isExecutor
  check(isExecutor?live&&['withdraw','approve'].includes(kind):test&&p.addresses.slice(1).includes(owner),'SCOPE')
  const trader=predict(c.router,c.implementation,owner)
  const to=c.tokens[kind==='approve'?+buy:0],value=kind==='wrap'?BigInt(amount):0n
  const data=kind==='approve'?erc.encodeFunctionData('approve',[trader,amount]):
    kind==='withdraw'?wrap.encodeFunctionData('withdraw',[amount]):wrap.encodeFunctionData('deposit')
  if(!a){
   const b=await net.head(rpcs)
   const [s]=await Promise.all([net.balances(rpcs,owner,b),net.pinCode(rpcs,b)])
   check(s.nonce===nonce&&s.pending===nonce&&s.gas>=value+60000000000000n,'NONCE_OR_FUNDS')
   if(kind==='approve')check(s.amounts[+buy][0]>=BigInt(amount)&&s.amounts[+buy][1]===0n,'APPROVAL')
   if(isExecutor){
    const rev=revenue()
    check(kind==='withdraw'?rev.whype>=BigInt(amount)&&s.amounts[0][0]>=BigInt(amount):
      BigInt(amount)<=fee.BATCH&&rev.usdc>=fee.BATCH,'FEE_DEFICIT')
   }
   const fees=fee.gas(b.base)
   const tx={type:2,chainId:99901,nonce,to,value,data,gasLimit:100000n,...fees}
   const request={from:owner,to,data,value}
   const output=await net.paired(rpcs,async r=>{
    const [res,units]=await Promise.all([r.call(request),r.estimateGas(request)])
    check(units<=100000n,'GAS_CAP')
    return res
   })
   if(kind==='approve')check(erc.decodeFunctionResult('approve',output)[0],'APPROVAL')
   const raw=isExecutor?await signer.signTransaction(tx):await client.setup(kind,String(fees.maxFeePerGas))
   const signed=E.Transaction.from(raw)
   check(signed.from===owner&&signed.unsignedHash===E.Transaction.from(tx).unsignedHash,'SIGNER')
   const record={hash:signed.hash,owner,kind,amount:String(amount),nonce,at:time(),before:s,final:false}
   keep(k,record)
   // No raw bytes are persisted. An ambiguous outcome is never resubmitted.
   const observed=await primary.send('eth_sendRawTransaction',[raw])
   check(observed===signed.hash,'HASH')
   return false
  }
  check(a.kind===kind&&a.owner===owner&&a.amount===String(amount)&&a.nonce===nonce,'CHANGED')
  const done=await net.paired(rpcs,async r=>{
   const receipt=await r.getTransactionReceipt(a.hash)
   if(!receipt)return null
   const [block,f,t]=await Promise.all([r.getBlock(receipt.blockNumber),r.getBlock('finalized'),r.getTransaction(a.hash)])
   check(receipt.status===1&&t.from===owner&&t.chainId===99901n&&t.hash===a.hash&&t.nonce===nonce&&t.to===to&&
    t.data===data&&t.value===value&&t.gasLimit<=100000n&&t.maxFeePerGas<=fee.MAX&&
    block.hash===receipt.blockHash&&block.transactions[receipt.index]===a.hash,'AUX_RECEIPT')
   if(kind==='approve')check(receipt.logs.some(l=>{
    if(l.address!==to||l.removed)return false
    const ev=erc.parseLog(l)
    return ev?.name==='Approval'&&ev.args.owner===owner&&ev.args.spender===trader&&ev.args.value===BigInt(amount)
   }),'APPROVAL')
   return {block:block.number,hash:block.hash,gasCost:String(receipt.fee),final:f.number>=block.number}
  })
  if(!done)return false
  // A cached state may only be reused after BOTH providers revalidate
  // exactly the transaction and block it was read against.
  if(a.included&&a.blockHash===done.hash&&a.block===done.block&&a.after&&a.gasCost===done.gasCost){
   if(done.final)put(k,{...a,final:true,finalAt:time()})
   return done.final
  }
  const after=await net.balances(rpcs,owner,{number:done.block,hash:done.hash})
  const delta=kind==='wrap'?BigInt(amount):kind==='withdraw'?-BigInt(amount):0n
  check(after.gas===BigInt(a.before.gas)-delta-BigInt(done.gasCost)&&after.amounts[0][0]===BigInt(a.before.amounts[0][0])+delta&&
   (kind!=='approve'||after.amounts[+buy][1]===BigInt(amount)),'AUX_BALANCE')
  put(k,{...a,final:done.final,included:a.included||time(),gasCost:done.gasCost,block:done.block,blockHash:done.hash,after})
  return done.final
 }

 async function acceptance(){
  const hashes=JSON.parse(env.FUNDING_HASHES)
  check(serial(hashes)===serial(require('./funding-record.json').map(x=>x.hash)),'FUNDING_HASHES')
  const source=key(serial(hashes))
  if(!get('funding')){
   const receipts=await net.confirmFunding(rpcs,hashes)
   const b=await net.head(rpcs)
   const [funded]=await Promise.all([Promise.all(p.addresses.map(w=>net.balances(rpcs,w,b))),net.pinCode(rpcs,b),tape()])
   for(const [j,v] of funded.entries())check(v.gas===BigInt(p.funded[j])&&v.nonce===0&&v.pending===0&&v.auth===0n&&
    v.amounts[0][0]===0n&&v.amounts[1][0]===(j===2?240000n:0n)&&v.amounts.every(x=>x[1]===0n),'FUNDING_BALANCE')
   keep('funding',{source,receipts,funded,height:b.number})
  }
  check(get('funding').source===source,'MANIFEST')
  const seller=p.addresses[1],buyer=p.addresses[2]
  for(const step of [
   ['wrap',{kind:'wrap',owner:seller,nonce:0,amount:p.wrap,client:env.SELL}],
   ['approve-buy',{kind:'approve',owner:buyer,nonce:0,amount:p.buyMax,client:env.BUY}],
   ['approve-sell',{kind:'approve',owner:seller,nonce:1,amount:p.wrap,client:env.SELL}]
  ]){
   if(recovery())check(!!get('setup/'+step[0])?.hash,'SETUP_CHANGED')
   if(!await auxiliary('setup/'+step[0],step[1])&&!get('setup/'+step[0])?.included)return
  }
  for(const [j,owner] of [seller,buyer].entries()){
   const buy=!!j,tag=orderKey(owner),prior=get(tag)
   if(prior){
    const x=relay.status(prior.digest)
    check(x&&!['REVERTED','REFUSED','CANCELLED','EXPIRED'].includes(x.stage),'ACCEPTANCE_FAILED')
    if(!['INCLUDED','FINALIZED'].includes(x.stage))return
    check(x.done,'ACCEPTANCE_REVERTED')
    const h={number:x.block,hash:x.blockHash}
    const recorded=get('result/'+owner)
    if(recorded?.hash===x.hash&&recorded.blockHash===x.blockHash&&recorded.paid===x.paid&&recorded.received===x.received&&recorded.after){
     if(x.stage!==recorded.stage)put('result/'+owner,{...recorded,...x})
     continue
    }
    const after=await net.balances(rpcs,owner,h)
    const before=prior.before.amounts
    check(after.auth===1n&&after.amounts[j][0]===BigInt(before[j][0])-BigInt(x.paid)&&
     after.amounts[1-j][0]===BigInt(before[1-j][0])+BigInt(x.received)&&
     after.amounts[j][1]===BigInt(before[j][1])-BigInt(prior.intent.maxIn),'ACCEPTANCE_BALANCES')
    put('result/'+owner,{...x,after,before:prior.before,consent:prior.consent})
    continue
   }
   const [b,t,q]=await Promise.all([net.head(rpcs),tape(),offer()])
   const s=await net.balances(rpcs,owner,b)
   const bounds=fee.limit(t,buy,BigInt(p.trade),time())
   const budget=bounds.maximum+BigInt(q.executorFees[j])
   check(s.auth===0n&&s.nonce===s.pending&&budget<=BigInt(buy?p.buyMax:p.wrap)&&
    s.amounts[j][0]>=budget&&s.amounts[j][1]>=budget&&(buy||bounds.minimum>=BigInt(p.sellMin)),'ACCEPTANCE_LIMIT')
   const intent=terms({...c,executorFees:q.executorFees},owner,{buy,size:p.trade,budget,minOut:bounds.minimum,maxPoolFee:bounds.maxPoolFee},
     {paused:false,nonce:0,marketNonce:0,timestamp:b.time})
   // Persist before calling the wallet. A crash after this point cannot
   // result in another signature request for either test order.
   if(recovery()){
    check(get('setup/wrap')?.final&&get('setup/approve-sell')?.final&&get('setup/approve-buy')?.final,'SETUP_FINALITY')
    keep('reserved/'+owner,{id:encode(c,intent).digest,at:time()})
   }
   const signature=await (buy?env.BUY:env.SELL).authorize(intent,t)
   const digest=encode(c,intent).digest
   keep(tag,{digest,consent:time(),intent,before:s})
   const row=await relay.add({intent,signature})
   check(row.id===digest,'DIGEST')
   return
  }
  const rows=[seller,buyer].map(w=>get('result/'+w))
  if(!rows.every(r=>r?.stage==='FINALIZED'))return
  if(!['wrap','approve-buy','approve-sell'].every(t=>get('setup/'+t).final))return
  check(rows[0].trade!==rows[1].trade&&rows[0].hash!==rows[1].hash&&
   recent().length===2&&rows.every(r=>r.tries>=1),'DUPLICATE')
  const e=await net.balances(rpcs,c.executor,await net.head(rpcs))
  check(e.nonce===2&&e.nonce===e.pending&&e.amounts.every((x,i)=>x[0]===BigInt(rows[i].executorFee))&&
    e.gas===BigInt(p.funded[0])-rows.reduce((a,x)=>a+BigInt(x.gasCost),0n),'EXECUTOR_BALANCES')
  keep('passed',{at:time(),manifest:key(serial([source,...rows.map(r=>r.hash)])),e})
 }
 async function maintenance(){
  const job=get('recycle')
  if(job){
   const out=relay.status(job.digest)
   check(out&&!['REFUSED','REVERTED','EXPIRED'].includes(out.stage),'RECYCLE_FAILED')
   if(out.stage!=='FINALIZED')return
   check(out.done&&BigInt(out.received)>=fee.FLOOR&&BigInt(out.paid)<=fee.BATCH,'RECYCLE_FAILED')
   put('recycle',null)
  }
  // Never debit fees which have only been observed in unfinalized blocks.
  const earned=revenue()
  let pending=one("SELECT k,body FROM journal WHERE k LIKE 'withdraw/%' AND json_extract(body,'$.final')=0")
  if(pending){
   const x=JSON.parse(pending.body)
   return auxiliary(pending.k,{owner:c.executor,amount:x.amount,kind:'withdraw',nonce:x.nonce})
  }
  const approval=get('recycleApproval')
  if(!approval&&earned.whype>60000000000000n){
   const s=await net.balances(rpcs,c.executor,await net.head(rpcs))
   return auxiliary('withdraw/'+s.nonce,{owner:c.executor,amount:earned.whype,kind:'withdraw',nonce:s.nonce})
  }
  if(earned.usdc<fee.BATCH)return
  const [b,t]=await Promise.all([net.head(rpcs),tape()])
  const s=await net.balances(rpcs,c.executor,b)
  check(s.nonce===s.pending&&s.gas>=840000000000000n&&s.amounts[1][0]>=fee.BATCH,'UNFUNDED')
  const size=fee.recycleSize(t,time()),bounds=fee.limit(t,true,size,time())
  check(size>=fee.FLOOR&&size>840000000000000n&&bounds.maximum<=fee.BATCH,'NO_RECYCLE')
  const nonce=approval?.nonce??s.nonce
  if(!approval)keep('recycleApproval',{nonce,amount:String(bounds.maximum)})
  const amount=get('recycleApproval').amount
  const k='batch/'+nonce
  if(!await auxiliary(k,{kind:'approve',owner:c.executor,nonce,amount}))return
  const adjusted=fee.min(size,size*BigInt(amount)/bounds.maximum)
  const limits=fee.limit(t,true,adjusted,time())
  check(adjusted>=fee.FLOOR&&limits.maximum<=BigInt(amount)&&s.amounts[1][1]===BigInt(amount),'NO_RECYCLE')
  const intent=terms({...c,executorFees:['0','0']},c.executor,{buy:true,size:adjusted,budget:BigInt(amount),minOut:adjusted,maxPoolFee:limits.maxPoolFee},
    {paused:false,nonce:s.auth,marketNonce:s.auth,timestamp:b.time})
  const {domain,digest}=encode(c,intent)
  const signature=await signer.signTypedData(domain,types,intent)
  keep('recycle',{digest,amount,nonce})
  await relay.add({intent,signature})
  put('recycleApproval',null)
 }
 const tasks=()=>relay.health().queue.filter(x=>['PREPARING','PENDING','UNCERTAIN','QUEUED','INCLUDED'].includes(x.stage))
 let running=false
 async function advance(){
  if(running)return
  running=true
  try{
   // A reserved transaction is reconciled even after the circuit breaker trips.
   const prior=tasks()
   if(prior.length){
    if(get(stopKey())&&!prior.some(x=>x.stage==='UNCERTAIN'||x.stage==='PENDING'))return
    const x=await relay.tick()
    if(x?.stage==='REVERTED'||x?.stage==='INCLUDED'&&!x.done)put(stopKey(),{reason:'REVERTED',at:time()})
    if(tasks().some(x=>x.stage!=='INCLUDED'))return
   }
   if(retiring()){await retire();return}
   if(!active())return
   if(test)await acceptance()
   else if(live)await maintenance()
   if(!get(stopKey())&&tasks().some(x=>x.stage==='QUEUED'))await relay.tick()
  }catch(e){
   const reason=safeCode(e)
   put('last',{reason,at:time()})
   if(!['STATE_CHANGED','STALE_BLOCK','STALE_READING','SOURCE_UNAVAILABLE','FUNDING_NOT_FINAL','EXPIRED_PROOF'].includes(reason))put(stopKey(),{reason,at:time()})
  }finally{running=false}
 }
 function history(owner){
  return recent().filter(r=>r.owner===owner).slice(-50).map(r=>({id:r.id,hash:r.hash,paid:r.paid,received:r.received,buy:r.buy,trade:r.trade,block:r.block}))
 }
 function diagnostic(){
  const actions=run("SELECT k,body FROM journal WHERE k LIKE 'setup/%' OR k LIKE 'result/%' OR k LIKE 'batch/%' OR k LIKE 'withdraw/%'")
   .map(r=>[r.k,JSON.parse(r.body)])
  return {mode:env.MODE,enabled:active(),at:time(),chain:99901,last:get('last'),stop:get(stopKey()),funding:get('funding'),actions,
   passed:get('passed'),health:relay.health(),orders:p.addresses.slice(1).map(w=>get(orderKey(w))).filter(Boolean)
    .map(x=>({consent:x.consent,order:x.intent,simulation:get('sim/'+x.digest),result:relay.status(x.digest)}))}
 }
 function delay(){
  if(retiring())return 40000
  if(get(stopKey()))return tasks().some(x=>['UNCERTAIN','PENDING'].includes(x.stage))?15000:null
  if(tasks().some(x=>x.stage!=='INCLUDED'))return 1100
  if(test&&!get('passed'))return !get('funding')?25000:tasks().length===2?18000:1900
  if(live&&verified())return tasks().length||get('recycle')||get('recycleApproval')?9500:
   revenue().whype>60000000000000n||revenue().usdc>=fee.BATCH?12000:null
  return null
 }
 async function checkRuntime(){
  check(env.MODE==='CHECK','MODE')
  const [b,t]=await Promise.all([net.head(rpcs),tape()])
  await net.pinCode(rpcs,b)
  const q=fee.schedule({base:b.base,tape:t,at:time(),units:[estimate(false),estimate(true)]})
  const states=await Promise.all(p.addresses.map(a=>net.balances(rpcs,a,b)))
  check(states.every((s,i)=>s.gas===BigInt(p.funded[i])&&!s.nonce&&!s.pending&&s.auth===0n&&s.amounts[0][0]===0n&&
   s.amounts[1][0]===(i===2?240000n:0n)&&s.amounts.every(x=>x[1]===0n)),'FUNDING_BALANCE')
  const last=await Promise.all(rpcs.map(r=>r.getBlock('finalized')))
  return {height:b.number,hash:b.hash,quote:q,final:last.map(x=>x.number)}
 }
 return {active,advance,diagnostic,history,delay,offer,checkRuntime,status:relay.status,
  async add(packet){
   check(active()&&live&&!get('recycle')&&!get('recycleApproval')&&
    !one("SELECT k FROM journal WHERE k LIKE 'withdraw/%' AND json_extract(body,'$.final')=0"),'DISABLED')
   check(Object.keys(packet).sort().join(',')==='intent,signature'&&packet.intent.owner!==c.executor,'ORDER')
   return relay.add(packet)
  }}
}
module.exports={make,storage,network,safeCode}
