// Local-only Anvil integration harness. No external signer.
const {ethers:e}=require('ethers'),assert=require('node:assert/strict'),contracts=require('./compile.cjs')
const url='http://127.0.0.1:18914',p=new e.JsonRpcProvider(url,undefined,{cacheTimeout:-1,batchMaxCount:1})
p.pollingInterval=20
async function run(){
 assert.match(await p.send('web3_clientVersion',[]),/anvil/i)
 const [t,g,a,b,u]=process.env.LOCAL_ACTORS?process.env.LOCAL_ACTORS.split(',').map(addr=>new e.JsonRpcSigner(p,addr)):await p.listAccounts()
 const deploy=async(name,...args)=>{const c=await new e.ContractFactory(contracts[name].abi,contracts[name].bytecode,t).deploy(...args);await c.waitForDeployment();return c}
 const send=async f=>(await f).wait()
 const time=async()=>Number((await p.getBlock('latest')).timestamp)
 const A=await deploy('Mock',18),B=await deploy('Mock',6),q=10n**18n
 const v=await deploy('BalancaAMM',A.target,B.target,t.address,g.address,a.address,b.address,50n*q,5n*q)
 await assert.rejects(v.connect(a).setLimits.staticCall(0,110n*q,110n*q,100n*q,200n*q))
 await assert.rejects(v.setLimits.staticCall(0,110n*q,105n*q,100n*q,200n*q))
 await send(v.setLimits(0,110n*q,110n*q,100n*q,200n*q))
 const h=await deploy('HedgeMandate',v.target,A.target,b.address)
 await assert.rejects(v.bindMandate.staticCall(h.target))
 await send(h.setRisk(5n*q,110n*q,1,5n*q))
 await send(v.bindMandate(h.target))
 await require('./local-observation.cjs')(p,h,g,b,0n,100n)
 await assert.rejects(v.bindMandate.staticCall(h.target))
 await send(v.resume())
 assert.equal(await v.economicExposure(),0n)
 assert.equal(await v.exposure(),-50n*q)
 const before=async token=>{const [actual,tracked]=await v.reconcile(token.target);assert.equal(actual,tracked)}
 const trader=v.connect(u)
 for(const [token,n] of [[A,100n*q],[B,20000000000n]]){
  await send(token.approve(v.target,n))
  await send(v.deposit(token.target,n))
  await send(token.transfer(u.address,n))
  await send(token.connect(u).approve(v.target,n))
  await before(token)
 }
 assert.equal(await v.exposure(),50n*q)
 assert.equal(await v.economicExposure(),100n*q)
 await assert.rejects(v.deposit.staticCall(A.target,11n*q))
 await assert.rejects(trader.deposit.staticCall(B.target,1))
 await assert.rejects(trader.withdraw.staticCall(B.target,1,false))
 await assert.rejects(v.connect(a).resume.staticCall())
 await assert.rejects(trader.attest.staticCall(1,1))
 await send(v.earmark(B.target,1000000000n,1000000000n))
 assert.equal(await v.available(B.target),18000000000n)
 await assert.rejects(v.withdraw.staticCall(B.target,19000000000n,false))
 await send(v.withdraw(B.target,1,false));await before(B)
 async function feed(mark=100000000n){
  await p.send('evm_increaseTime',[2]);await p.send('evm_mine',[])
  const now=await time()
  await send(v.connect(b).attest(100000000n,now))
  await send(v.connect(a).observe([100000000n,mark,100n*q,now,10,4,2,-1]))
 }
 await feed(120000000n)
 await assert.rejects(v.quote(true,q))
 await feed()
 await assert.rejects(v.quote(true,6n*q))
 await assert.rejects(v.quote(false,1n))
 await send(v.earmark(A.target,100n*q,0))
 await assert.rejects(v.quote(true,q))
 await send(v.earmark(A.target,0,0))
 const make=async(buy,size)=>{
  const x=await v.quote(buy,size)
  return [buy,size,x.input,x.output,await time()+25,x.version,await v.nonces(u.address)]
 }
 const args=await make(true,q)
 await assert.rejects(trader.swap.staticCall(...args.with(3,args[3]+1n)))
 await assert.rejects(trader.swap.staticCall(...args.with(2,args[2]-1n)))
 await assert.rejects(trader.swap.staticCall(...args.with(4,1)))
 await send(B.setHook(v.target,v.interface.encodeFunctionData('swap',args)))
 await assert.rejects(trader.swap.staticCall(...args))
 await send(B.setHook(e.ZeroAddress,'0x'))
 const conflict=await make(false,q)
 const receipt=await send(trader.swap(...args))
 const events=receipt.logs.map(l=>v.interface.parseLog(l)).filter(Boolean)
 const swap=events.find(x=>x.name==='Swap'),hedge=events.find(x=>x.name==='HedgeRequested')
 assert.equal(swap.args.id,hedge.args.id)
 assert.equal(hedge.args.exposure,await v.exposure())
 console.log('LOCAL',receipt.hash,swap.args.id,String(hedge.args.exposure))
 const proof={chain:99801,address:v.target,runtime:e.keccak256(await p.getCode(v.target)),tx:receipt.hash,blockHash:receipt.blockHash}
 const observe=require('./observe.cjs')
 const verified=await observe(p,proof)
 await assert.rejects(observe(p,{...proof,blockHash:e.ZeroHash}))
 const lab=require('../multi/protocol'),strategy=require('../execution/strategy'),executor=require('../execution/orders').local()
 const observed=verified.balances[0]
 const acct=lab.inventory([{owner:'protocol',mode:'simulation',id:verified.key,asset:'HYPE',chain:'Elysium',
  amount:observed.reserves*q/verified.unit,locked:observed.committed*q/verified.unit}],'HYPE',verified.target*q/verified.unit,0n,0n,5000n*q)
 const plan=strategy.plan(acct,{price:100n*q,oracle:100n*q,depth:100n*q,impactBps:2n,spread:10n,funding:0n,lot:q/100n,vol:4n,until:Date.now()+15000},
  {ratio:10000n,maxBasis:50n,volLimit:100n,budget:20n,style:'Full',frequency:0n,elapsed:1n,
   maxSize:100n*q,marginLimit:8000n,maxBps:50n,orders:[]})
 const id=swap.args.id.slice(0,34)
 executor.prepare({...plan,position:0n},verified.key,'Local',id)
 assert.throws(()=>executor.prepare({...plan,position:0n},verified.key,'Local',id))
 const sent=executor.submit(id,verified.key,plan.fillPrice,true)
 assert.equal(sent.actualResidual,verified.exposure)
 const done=executor.update(id,verified.key,{id:'local-test',qty:-plan.order,price:plan.fillPrice,fee:plan.cost})
 assert.equal(done.actualResidual,0n)
 if(process.env.WRITE_LOCAL_EVIDENCE==='1'){
  const record={source:'Historical Anvil run · Mock tokens · No live order',proof,receipt:receipt.toJSON(),verified,
   scenario:{requested:plan.order,filled:done.filled,residual:done.actualResidual}}
  require('fs').writeFileSync(__dirname+'/sample.json',JSON.stringify(record,(_,v)=>typeof v==='bigint'?String(v):v,2)+'\n')
 }
 console.log('LOCAL swap proof',verified.key,'PAPER only',sent.status,done.status,'residual',String(done.actualResidual))
 await assert.rejects(trader.swap.staticCall(...args))
 await assert.rejects(trader.swap.staticCall(...conflict))
 await send(v.pause())
 await send(h.setRisk(5n*q,100n*q,1,5n*q))
 await send(v.resume())
 const until=await time()+60
 await send(h.configure(a.address,until,q))
 const version=await v.revision(),order=e.id('order'),fill=e.id('first')
 await assert.rejects(h.connect(u).propose.staticCall(order,version,-q))
 await assert.rejects(h.connect(a).propose.staticCall(order,version,-2n*q))
 await send(h.connect(a).propose(order,version,-q))
 assert.equal(await h.position(),0n)
 await assert.rejects(h.connect(a).report.staticCall(order,fill,-q,0,0,0,true))
 await assert.rejects(h.connect(b).report.staticCall(order,fill,-q/2n,1,-2,100,false))
 await send(h.connect(g).attestReport(order,fill,-q/2n,1,-2,100,false))
 await assert.rejects(h.connect(b).report.staticCall(order,fill,-q/2n,2,-2,100,false))
 await send(h.connect(b).report(order,fill,-q/2n,1,-2,100,false))
 await assert.rejects(h.connect(b).report.staticCall(order,fill,-q/2n,1,-2,100,false))
 assert.equal(await h.pending(),-q/2n)
 await send(h.configure(e.ZeroAddress,0,0))
 // Force a distinct timestamp before estimation. Anvil can otherwise estimate
 // an unchanged attestedAt slot and mine a more expensive SSTORE a second later.
 await p.send('evm_increaseTime',[1]);await p.send('evm_mine',[])
 await send(h.connect(g).attestReport(order,e.id('cancel'),0,0,0,100,true))
 await send(h.connect(b).report(order,e.id('cancel'),0,0,0,100,true))
 assert.equal(await h.position(),-q/2n)
 assert.equal(await h.executionFees(),1n);assert.equal(await h.funding(),-2n)
 assert.equal(await h.residual(),await v.economicExposure()-q/2n)
 await assert.rejects(h.connect(a).propose.staticCall(e.id('new'),version,-q))
 console.log('PASS local mandate permissions, partial fill, duplicate evidence, revocation and cancellation')
 // A sell of two base would now breach the 100-unit cap. Verify it
 // explicitly before the independent 32-swap fuzz sequence with a 110 cap.
 await feed()
 await assert.rejects(v.quote(false,2n*q),/residual exposure/)
 await send(v.pause());await send(h.setRisk(5n*q,110n*q,1,5n*q));await send(v.resume())
 let seed=314159n
 for(let i=0;i<32;i++){
  if(i%8===0)await feed()
  seed=seed*48271n%2147483647n
  const size=(seed%2000n+1n)*10n**15n,buy=!!(seed%2n)
  const start=await v.exposure(),amount=await B.balanceOf(u.address)
  const next=await make(buy,size)
  await send(trader.swap(...next))
  assert.equal(await v.exposure(),start+(buy?-size:size))
  assert.equal(await B.balanceOf(u.address),amount+(buy?-next[2]:next[3]))
  await before(A);await before(B)
 }
 const fees=(await v.ledger(B.target)).fees
 assert(fees>0n);await send(v.withdraw(B.target,fees,true));await before(B)
 await send(v.connect(g).pause())
 await assert.rejects(trader.swap.staticCall(...await make(true,q)))
 await send(v.resume())
 await p.send('evm_increaseTime',[40]);await p.send('evm_mine',[])
 await assert.rejects(v.quote(true,q))
 await send(A.connect(u).transfer(v.target,77))
 const [actual,tracked]=await v.reconcile(A.target)
 assert.equal(actual-tracked,77n)
 assert((await v.dailyVolume())>q)
 await send(v.pause())
 await send(v.setGuardians(g.address,u.address))
 await assert.rejects(v.setSources.staticCall(g.address,b.address))
 const candidate=(await p.listAccounts())[6]
 await send(v.connect(u).proposeTreasury(candidate.address))
 await assert.rejects(v.connect(candidate).acceptTreasury.staticCall())
 await send(v.connect(g).approveRecovery())
 await assert.rejects(v.connect(candidate).acceptTreasury.staticCall())
 await p.send('evm_increaseTime',[7*86400+1]);await p.send('evm_mine',[])
 await send(v.connect(candidate).acceptTreasury())
 await assert.rejects(v.resume.staticCall())
 await send(v.connect(candidate).resume())
 console.log('PASS separate gross and target exposures, limits, report witness, funding, costs, delayed recovery')
 console.log('PASS 32 seeded swap invariants, conflicting quotes, segregated deposits, fees, replay, hostile callback, limits, pause and stale feed')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>p.destroy())
