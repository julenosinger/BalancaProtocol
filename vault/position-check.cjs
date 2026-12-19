// Disposable node only. Use --baseline with the exact previous checkout to reproduce stale credit.
const assert=require('node:assert/strict')
const e=require('ethers')
const old=process.argv[2]==='--baseline'
const root=old?require('node:path').resolve(process.argv[3]):require('node:path').resolve(__dirname,'..')
if(old){
 const git=(...args)=>require('node:child_process').execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim()
 assert.equal(git('rev-parse','HEAD'),'e181f214456819fa5076338c6c3ee451f1dff8d4')
 git('diff','--exit-code','HEAD','--','vault')
}
const contracts=require(root+'/vault/compile.cjs')
const p=new e.JsonRpcProvider('http://127.0.0.1:18673',undefined,{cacheTimeout:-1,batchMaxCount:1})
p.pollingInterval=25
async function main(){
 assert.match(await p.send('web3_clientVersion',[]),/anvil/i)
 assert.equal((await p.getNetwork()).chainId,31337n)
 const [t,g,a,b,d,r,o,u]=await p.listAccounts(),Q=10n**18n
 const deploy=async(name,...args)=>{
  const c=await new e.ContractFactory(contracts[name].abi,contracts[name].bytecode,t).deploy(...args)
  await c.waitForDeployment();return c
 }
 const send=async tx=>{const receipt=await (await tx).wait();assert.equal(receipt.status,1);return receipt}
 const tick=async(n=2)=>{await p.send('evm_increaseTime',[n]);await p.send('evm_mine',[]);return (await p.getBlock('latest')).timestamp}
 const base=await deploy('Mock',18),usd=await deploy('Mock',6)
 const v=await deploy('BalancaAMM',base.target,usd.target,t.address,g.address,a.address,b.address,50n*Q,5n*Q)
 const h=await deploy('HedgeMandate',v.target,d.address,r.address)
 const op=h.connect(o),w=h.connect(g),reader=h.connect(r)
 await send(h.setRisk(100n*Q,5n*Q,100,300n*Q))
 await send(v.bindMandate(h.target))
 await send(h.configure(o.address,await tick()+86400,100n*Q))
 await send(v.resume())
 for(const [token,n] of [[base,50n*Q],[usd,2000000000n]]){
  await send(token.approve(v.target,n));await send(v.deposit(token.target,n))
 }
 const fresh=async()=>{
  const at=await tick()
  await send(v.connect(b).attest(100000000n,at))
  await send(v.connect(a).observe([100000000n,100000000n,200n*Q,at,0,0,0,0]))
 }
 const sync=(size,margin=1000n)=>require('./local-observation.cjs')(p,h,g,r,size,margin)
 const key=e.id('hedge')
 if(!old){
  await fresh()
  await assert.rejects(v.quote(false,Q),/stale or divergent/)
  await assert.rejects(op.propose.staticCall(key,await v.revision(),-Q),/stale or divergent/)
  await sync(0n)
 }
 await send(op.propose(key,await v.revision(),-50n*Q))
 const args=[key,e.id('trade'),-50n*Q,15,-1,1000,true]
 await send(w.attestReport(...args));await send(reader.report(...args))
 assert.equal(await h.residual(),0n)
 await tick(301);await fresh()
 if(old){
  assert.equal(await h.riskBreach(),false)
  assert.equal(await h.residual(),0n)
  assert((await v.quote(false,Q)).input>0n)
  console.log('REPRO expired short still offsets 50 base and permits an inventory increase after 301 seconds')
  return
 }
 assert.equal(await h.marginFresh(),false);assert.equal(await h.positionFresh(),false)
 assert.equal(await h.riskBreach(),true);assert.equal(await h.residual(),50n*Q)
 await assert.rejects(v.quote(false,Q),/stale or divergent/)
 await assert.rejects(w.attestMargin.staticCall(e.id('margin'),1000),/refresh/)
 console.log('PASS expired position gives no offset, quote fails with fresh prices, margin cannot renew it')
 const market=await h.marketId()
 const seq=await h.sequence()+1n,time=await tick()
 const one=[d.address,market,seq,-20n*Q,600,time,e.id('A')]
 const change=(x,n,y)=>x.with(n,y)
 for(const [i,val] of [[0,u.address],[1,e.id('other')],[2,seq+1n],[5,time+600],[5,time-400],[6,e.ZeroHash],[6,args[1]]]){
  await assert.rejects(w.attestPosition.staticCall(change(one,i,val)))
 }
 await assert.rejects(reader.attestPosition.staticCall(one))
 await send(w.attestPosition(one))
 const two=[d.address,market,seq,-20n*Q,700,await tick(),e.id('B')]
 await assert.rejects(w.reconcilePosition.staticCall(one[6],two))
 await assert.rejects(reader.reconcilePosition.staticCall(e.id('other'),two))
 for(const [i,val] of [[0,u.address],[1,e.id('other')],[2,seq+1n],[3,-19n*Q],[5,time],[6,one[6]]]){
  await assert.rejects(reader.reconcilePosition.staticCall(one[6],change(two,i,val)))
 }
 const receipt=await send(reader.reconcilePosition(one[6],two))
 const labels=receipt.logs.map(x=>h.interface.parseLog(x)?.name)
 assert(labels.includes('PositionReconciled')&&!labels.includes('Report')&&!labels.includes('Settlement'))
 await assert.rejects(reader.reconcilePosition.staticCall(one[6],two))
 assert.equal(await h.margin(),600n);assert.equal(await h.residual(),30n*Q)
 await assert.rejects(v.quote(false,Q),/residual exposure/)
 assert((await v.quote(true,Q)).output>0n)
 console.log('PASS partial liquidation, smallest margin, independent roles, evidence, identity, time, sequence, no invented fills')
 await send(v.pause())
 await sync(0n,0n)
 assert.equal(await h.residual(),50n*Q)
 assert.equal(await h.executionFees(),15n);assert.equal(await h.funding(),-1n);assert.equal(await h.dailyUsed(),50n*Q)
 await send(v.resume())
 await assert.rejects(op.propose.staticCall(e.id('x'),await v.revision(),-Q),/restore margin/)
 await sync(-125n*Q,1n)
 const order=e.id('reduce')
 await send(op.propose(order,await v.revision(),10n*Q))
 const x=[d.address,market,await h.sequence()+1n,0,1000,await tick(),e.id('external')]
 await assert.rejects(w.attestPosition.staticCall(x),/settle order/)
 await assert.rejects(h.connect(u).invalidatePosition.staticCall())
 await send(reader.invalidatePosition())
 assert.equal(await h.active(),order);assert.equal(await h.pending(),10n*Q)
 await send(v.pause())
 const partial=[order,e.id('confirmed partial'),2n*Q,4,0,20,true]
 await send(w.attestReport(...partial));await send(reader.report(...partial))
 assert.equal(await h.positionFresh(),false);assert.equal(await h.position(),-123n*Q)
 assert.equal(await h.active(),e.ZeroHash)
 await sync(7n*Q,1n)
 assert.equal(await h.residual(),57n*Q);assert.equal(await h.executionFees(),19n)
 await send(v.resume())
 await assert.rejects(op.propose.staticCall(e.id('flip'),await v.revision(),-8n*Q),/reversal/)
 await send(op.propose(e.id('long'),await v.revision(),-2n*Q))
 const cancel=[e.id('long'),e.id('rejected'),0,0,0,1,true]
 await send(w.attestReport(...cancel));await send(reader.report(...cancel))
 console.log('PASS liquidation to zero, external reversal, adverse margin, over-cap reduction, active IOC quarantine and paused partial settlement')
 const next=await h.sequence()+1n
 const a1=[d.address,market,next,0,100,await tick(),e.id('expire')]
 await send(w.attestPosition(a1));await tick(310)
 const a2=[d.address,market,next,0,100,await tick(),e.id('late')]
 await assert.rejects(reader.reconcilePosition.staticCall(a1[6],a2),/expired/)
 await sync(-50n*Q)
 const stamp=await h.positionAt()
 await tick(280)
 await send(w.attestMargin(e.id('floor'),1));await send(reader.updateMargin(e.id('floor'),1))
 assert.equal(await h.positionAt(),stamp);assert.equal(await h.marginAt(),stamp)
 await tick(21);assert.equal(await h.marginFresh(),false)
 await sync(0n)
 await send(v.pause());await send(v.setGuardians(g.address,u.address))
 assert.equal(await h.positionFresh(),false)
 await sync(-50n*Q)
 await send(h.rotateObserver(a.address,b.address))
 assert.equal(await h.positionFresh(),false)
 console.log('PASS first-source expiry, no extension by margin reports, observer and role epoch changes')
}
main().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>p.destroy())
