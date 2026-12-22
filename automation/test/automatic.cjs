'use strict'
// Explicitly synthetic exchange feeds. All contract reads, signatures and receipts run on disposable Anvil.
const {mock}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const e=require('../../vault/node_modules/ethers')
const {pins}=require('../config.cjs'),C=require('../chain.cjs'),A=require('../rotation.cjs')
const S=require('./local-session.cjs'),{schedule}=require('../machine.cjs')
const provider=new e.JsonRpcProvider(S.url,undefined,{cacheTimeout:-1,batchMaxCount:1})
provider.pollingInterval=20
const rpc=(method,args=[])=>provider.send(method,args)
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'balanca-session-')),file=path.join(dir,'sessions.db')
const Q=10n**18n
const chain=process.argv.includes('--mainnet-lab')?99901:99801
const {network,hyper,index}=require('../networks.cjs').profiles[chain===99801?'testnet':'mainnet']
const workers=process.argv[2]==='--workers'
const once=workers||process.argv[2]==='--once'
const recordOnly=once||process.argv[2]==='--zero-audit'
const realtime=process.argv[2]==='--realtime'
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let store=S.open(file)
async function run(){
 assert.match(await rpc('web3_clientVersion'),/anvil/i)
 assert.equal(Number(await rpc('eth_chainId')),chain)
 assert.equal(Number(await rpc('eth_blockNumber')),0)
 const artifact=require('../../vault/compile.cjs')
 const [owner,guardian,reporter,verifier,user,,operator,backup]=await provider.listAccounts()
 const witness=e.Wallet.createRandom(),reconciler=e.Wallet.createRandom()
 for(const wallet of [witness,reconciler])await rpc('anvil_setBalance',[wallet.address,e.toQuantity(5n*Q)])
 async function deploy(name,...args){
  const {abi,bytecode}=artifact[name]
  return (await new e.ContractFactory(abi,bytecode,owner).deploy(...args)).waitForDeployment()
 }
 const base=await deploy('Mock',18),usd=await deploy('Mock',6)
 const v=await deploy('BalancaAMM',base.target,usd.target,owner.address,guardian.address,reporter.address,verifier.address,Q,Q/10n)
 const m=await deploy('HedgeMandate',v.target,user.address,reconciler.address)
 const mined=async tx=>{const r=await (await tx).wait();assert.equal(r.status,1);return r}
 await mined(v.setGuardians(guardian.address,backup.address))
 await mined(m.setRisk(2n*Q,Q/5n,10000000,10n*Q))
 await mined(v.bindMandate(m.target))
 await mined(m.configure(operator.address,A.expiry,A.cap))
 // Mirror the live next sequence without using any historical public credentials.
 if(once){
  const invalidated=await mined(m.connect(guardian).invalidatePosition())
  // Anvil can mine the rotation estimate within the same second as invalidation.
  // changedAt would then be a no-op SSTORE, underpricing a next-second inclusion.
  const stamp=Number((await rpc('eth_getBlockByNumber',[e.toQuantity(invalidated.blockNumber),false])).timestamp)
  await sleep(1100)
  await rpc('evm_mine')
  assert(Number((await rpc('eth_getBlockByNumber',['latest',false])).timestamp)>stamp)
 }
 const prior={...pins,chain,hyper:hyper.chain,market:await m.marketId(),amm:v.target,mandate:m.target,base:base.target,usd:usd.target,
  treasury:owner.address,guardian:guardian.address,recoveryAdmin:backup.address,reporter:reporter.address,verifier:verifier.address,
  account:user.address,operator:operator.address,reconciler:reconciler.address,witness:guardian.address,code:{}}
 for(const k of ['amm','mandate','base','usd'])prior.code[k]=e.keccak256(await provider.getCode(prior[k]))
 const mockInfo=async(_,q)=>q.type==='openOrders'?[]:{assetPositions:[],marginSummary:{totalMarginUsed:'0',accountValue:'12'},time:Date.now()}
 const io={call:rpc,post:mockInfo}
 const review=await A.simulate(io,witness.address,prior)
 const r=await mined(owner.sendTransaction(review.transaction))
 const current=async()=>Number((await rpc('eth_getBlockByNumber',['latest',false])).timestamp)
 if(!realtime&&!workers)mock.timers.enable({apis:['Date'],now:(await current())*1000})
 // Move the local clock only in lockstep with locally mined blocks. Never change a source timestamp.
 async function advance(seconds=0){
  if(realtime){
   await sleep(seconds*1000)
   await rpc('evm_mine')
   assert(Math.abs(Date.now()/1000-await current())<1.5)
   return
  }
  if(seconds>0)await rpc('evm_increaseTime',[seconds])
  await rpc('evm_mine')
  mock.timers.setTime((await current())*1000)
 }
 async function finalize(){
  if(workers){await rpc('anvil_mine',['0x42','0x0']);return}
  if(realtime){
   for(let block=0;block<66;block++)await advance(1)
   return
  }
  await rpc('anvil_mine',['0x42','0x1'])
  mock.timers.setTime((await current())*1000)
 }
 await finalize()
 const verified=await A.verify(io,review,r.hash,prior)
 assert.equal(verified.status,'FINALIZED')
 assert.equal(verified.after.operator,e.ZeroAddress)
 assert.equal(verified.after.guardian,guardian.address)
 if(!recordOnly&&!realtime){
 const restore=await A.simulate(io,witness.address,prior,true)
 assert.equal(restore.method,'configure')
 const restored=await mined(owner.sendTransaction(restore.transaction))
 assert.equal(await m.operator(),operator.address)
 assert.equal(await m.expiry(),A.expiry);assert.equal(await m.maxOrder(),A.cap)
 assert.equal(await v.roleEpoch(),review.before.roleEpoch)
 assert.equal(await v.paused(),true)
 console.log('PASS local rotation, invalidation and Mandate events, finality, Guardian unchanged, Operator revoked then separately restored',r.hash,restored.hash)
 }else console.log('PASS rotation with Operator still revoked',r.hash)
 const p={...prior,witness:witness.address,operator:recordOnly||realtime?e.ZeroAddress:prior.operator}
 if(workers)return require('./pair-runtime.cjs').lab({provider,verified,p,witness,reconciler,finalize,dir})
 if(once)return require('./once-local.cjs').testOnce({provider,verified,p,witness,reconciler,advance,finalize,file})
 let free=12000000n,position=0n
 async function source(g){
  if(recordOnly)await advance(4) // simulated RPC delay, source time remains the original block
  const b=g.block,sample={user:p.account,coin:'HYPE',id:hyper.chain,index,time:Number(b.timestamp)*1000,position,free}
  return {info:{...sample,source:'Hyperliquid Info',responseHash:e.id('local-info:'+b.number)},
   native:{...sample,source:'HyperEVM L1Read',hash:b.hash,height:b.number},
   io:{call:rpc,l1:(method,args)=>method==='eth_chainId'?Promise.resolve(e.toQuantity(hyper.chain)):rpc(method,args)}}
 }
 const validation={enabled:true,expires:Math.floor(Date.now()/1000)+8000,recordOnly,next:2,limits:{
  witness:{daily:Q/10n,count:recordOnly?1:8},reconciler:{daily:Q/20n,count:recordOnly?1:6}}}
 const actors={witness:S.signer('witness',witness,provider,p,source,validation),
  reconciler:S.signer('reconciler',reconciler,provider,p,source,validation)}
 const send=(role,fault)=>S.dispatch(store,rpc,p,actors,role,fault)
 const restart=()=>{store.db.close();store=S.open(file)}
 const progress=async()=>{await finalize();assert.equal(await S.recover(store,rpc,p),'FINALIZED')}
 await advance(2)
 if(recordOnly){
  free=0n
  position=-Q/10n
  await assert.rejects(send('witness'),/RECORD_ONLY/)
  position=0n
  const start=await current()
  await send('witness');restart();await progress()
  const first=await m.first()
  await advance(20)
  await send('reconciler');restart();await progress()
  const after=await C.snapshot(rpc,p)
  const elapsed=(await current())-Number(first.observedAt)
  assert.equal(elapsed,(await current())-start)
  assert(elapsed>150&&elapsed<300)
  assert.equal(after.operator,e.ZeroAddress)
  assert.equal(after.sequence,2n)
  assert.equal(after.margin,0n)
  assert.equal(after.position,0n)
  assert(after.marginFresh&&after.marginDeficit&&after.riskBreach&&after.paused)
  assert.equal(after.positionAt,first.observedAt)
  assert.deepEqual(['witness','reconciler'].map(role=>store.db.prepare('SELECT count(*) n FROM attempts WHERE role=? AND recordOnly=1 AND final=1').get(role).n),[1,1])
  console.log('PASS observation-only local, delayed reads, paused, operator revoked, position 0, margin 0, riskBreach, no renewal',elapsed,'seconds')
  console.log(JSON.stringify(store.db.prepare('SELECT role,seq,nonce,tx,final FROM attempts').all()))
  return
 }
 free=9000000n
 await assert.rejects(send('witness'),/MARGIN_DEFICIT/)
 free=11000000n
 const started=await current(),wall=Date.now()
 const pairs=realtime?5:6
 const {decide,scope}=require('../controlled/renewal.cjs')
 // After the initial pair the bounded renewal policy can only propose the remaining pairs.
 const grant={...Object.fromEntries(scope.map(k=>[k,p[k]])),generation:1,start:started,end:started+4000,
  first:3n,count:pairs-1,epoch:BigInt(await m.epoch()),budgets:{witness:Q/10n,reconciler:Q/20n}}
 function ledger(){
  store.guard()
  const rows=store.db.prepare('SELECT role,seq,cost,final FROM attempts').all()
  const used={witness:0n,reconciler:0n}
  for(const row of rows)used[row.role]+=BigInt(row.cost)
  return {stop:false,generation:1,used,pending:store.pending(),confirmed:BigInt(Math.max(1,...rows.filter(r=>r.final&&r.role==='reconciler').map(r=>r.seq)))}
 }
 for(let i=0;i<pairs;i++){
  position=i%2?-Q/10n:0n
  validation.next=Number(await m.sequence())+1
  const before=await C.snapshot(rpc,p)
  assert.equal(schedule(before,await current(),{need:true,gasReady:true}).renewal,false)
  if(i>0){
   const decision=decide(p,before,grant,ledger(),await current())
   assert.equal(decision.action,'PREPARE_WITNESS')
   assert.equal(decision.sequence,BigInt(validation.next))
  }
  if(i===1){
   await assert.rejects(send('witness','after'),/UNCERTAIN/)
   assert.equal(store.last().state,'RECOVERY_REQUIRED')
  }else await send('witness')
  restart()
  if(i===0){
   const unavailable=async(m,args)=>m==='eth_getTransactionReceipt'?null:rpc(m,args)
   assert.equal(await S.recover(store,unavailable,p),'UNCERTAIN')
   assert.equal(store.last().state,'RECOVERY_REQUIRED')
  }
  await progress();restart()
  const first=await m.first()
  assert.equal(store.last().state,'WITNESS_CONFIRMED')
  assert.equal(first.next,BigInt(validation.next))
  await advance(2)
  if(i>0)assert.equal(decide(p,await C.snapshot(rpc,p),grant,ledger(),await current()).action,'PREPARE_RECONCILER')
  if(i===2)await assert.rejects(send('reconciler','after'),/UNCERTAIN/)
  else await send('reconciler')
  restart();await progress()
  assert.equal(await m.positionAt(),first.observedAt)
  assert.equal(await m.sequence(),BigInt(validation.next))
  assert.equal(await m.position(),position)
  assert.equal((await m.first()).evidence,e.ZeroHash)
  assert.equal(store.last().state,'WAITING_RENEWAL')
  assert(await m.positionFresh());assert(await v.paused())
  console.log('PASS automatic local pair',validation.next,'position',String(position),'first',String(first.observedAt),'FINALIZED')
  const g=await C.snapshot(rpc,p)
  assert.equal(decide(p,g,grant,ledger(),await current()).action,i+1===pairs?'COMPLETE':'WAIT')
  const next=schedule(g,await current(),{session:true,need:true,gasReady:true})
  assert(!next.renewal)
  if(realtime){
   const recorded=store.db.prepare('SELECT role,tx,seq,final FROM attempts WHERE seq=? ORDER BY rowid').all(validation.next)
   assert.equal(recorded.length,2);assert(recorded.every(r=>r.final===1))
   console.log('WALL',new Date().toISOString(),JSON.stringify(recorded))
   if(i+1===pairs)break
   await advance(next.nextSeconds+2)
  }else await advance(next.nextSeconds+20)
  assert(schedule(await C.snapshot(rpc,p),await current(),{session:true,need:true,gasReady:true}).renewal)
 }
 if(realtime){
  const elapsed=Math.floor((Date.now()-wall)/1000),chain=(await current())-started
  assert(elapsed>=1000&&Math.abs(elapsed-chain)<=2)
  assert(!store.pending())
  console.log('PASS real-time, five consecutive local pairs, wall seconds',elapsed,'chain seconds',chain)
  return
 }
 console.log('PASS six pairs, elapsed local chain seconds',(await current())-started,'including lost responses and reopened SQLite')
 validation.next++
 await send('witness');await progress()
 await advance(301);restart()
 await assert.rejects(send('reconciler'),/WRONG_ACTION/)
 assert.equal(await m.positionFresh(),false)
 await assert.rejects(send('witness'),/DUPLICATE_SEQUENCE/)
 console.log('PASS expired first blocked, no duplicate signing for the same sequence')
 // Separate local-only intervention creates a fresh sequence for the pre-broadcast failure test.
 await mined(m.connect(guardian).invalidatePosition())
 await advance(2)
 validation.next=Number(await m.sequence())+1
 await assert.rejects(send('witness','before'),/PRE_SEND_LOSS/)
 restart()
 const uncertain=store.pending()
 assert(uncertain)
 const nonce=await rpc('eth_getTransactionCount',[witness.address,'pending'])
 for(let i=0;i<3;i++)assert.equal(await send('witness'),'UNCERTAIN')
 assert.equal(await rpc('eth_getTransactionCount',[witness.address,'pending']),nonce)
 assert.equal(store.pending().tx,uncertain.tx)
 assert.equal(await v.paused(),true)
 console.log('PASS failure after signing before broadcast, hash preserved, no resubmission')
 store.db.prepare('UPDATE stop SET flag=1,generation=generation+1').run()
 assert.throws(()=>store.guard(),/EMERGENCY_STOP/)
 assert.equal(store.pending().tx,uncertain.tx)
 console.log('PASS emergency stop preserves unresolved submission')
 console.log(JSON.stringify(store.db.prepare('SELECT state,COUNT(*) AS count FROM journal GROUP BY state').all()))
}
run().catch(err=>{console.error(err.code||err.name,String(err.message).split(' (')[0].slice(0,90),err.stack.split('\n').filter(s=>s.includes('automation/')).slice(0,4));process.exitCode=1})
 .finally(()=>{mock.timers.reset();store.db.close();provider.destroy();fs.rmSync(dir,{recursive:true,force:true})})
