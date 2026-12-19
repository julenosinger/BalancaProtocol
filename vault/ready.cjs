// Local Anvil only. No provider or private key from the environment.
const {ethers:e}=require('ethers'),contracts=require('./compile.cjs'),assert=require('node:assert/strict')
const p=new e.JsonRpcProvider('http://127.0.0.1:18673',undefined,{cacheTimeout:-1,batchMaxCount:1})
p.pollingInterval=25
async function run(){
 assert.match(await p.send('web3_clientVersion',[]),/anvil/i)
 assert.equal((await p.getNetwork()).chainId,31337n)
 const [t,g,a,b,d,r,o,u]=await p.listAccounts()
 const deploy=async(name,...args)=>{const c=await new e.ContractFactory(contracts[name].abi,contracts[name].bytecode,t).deploy(...args);await c.waitForDeployment();return c}
 const send=async f=>{const row=await (await f).wait();assert.equal(row.status,1);return row}
 const now=async()=>Number((await p.getBlock('latest')).timestamp)
 const base=await deploy('Mock',18),quote=await deploy('Mock',6),q=10n**18n
 const amm=await deploy('BalancaAMM',base.target,quote.target,t.address,g.address,a.address,b.address,50n*q,5n*q)
 const h=await deploy('HedgeMandate',amm.target,d.address,r.address)
 await send(h.setRisk(100n*q,5n*q,100,140n*q))
 await assert.rejects(amm.connect(u).bindMandate.staticCall(h.target))
 await send(amm.bindMandate(h.target))
 const checkpoint=require('./local-observation.cjs')
 await checkpoint(p,h,g,r,0n,1000n)
 await send(h.configure(o.address,await now()+3600,10n*q));await send(amm.resume())
 for(const [token,n] of [[base,100n*q],[quote,20000000000n]]){
  await send(token.approve(amm.target,n));await send(amm.deposit(token.target,n))
  await send(token.transfer(u.address,n));await send(token.connect(u).approve(amm.target,n))
 }
 async function feed(){
  await p.send('evm_increaseTime',[2]);await p.send('evm_mine',[])
  const time=await now()
  await send(amm.connect(b).attest(100000000n,time))
  await send(amm.connect(a).observe([100000000n,100000000n,500n*q,time,10,4,2,-1]))
 }
 async function swap(buy,n){
  const s=await amm.quote(buy,n)
  await send(amm.connect(u).swap(buy,n,s.input,s.output,await now()+25,s.version,await amm.nonces(u.address)))
 }
 let no=0
 const id=()=>e.id('local-evidence-'+(++no))
 async function propose(n){
  const key=id()
  await send(h.connect(o).propose(key,await amm.revision(),n))
  assert.equal(await h.active(),key)
  return key
 }
 async function report(key,n,margin,close=true){
  const args=[key,id(),n,1,-2,margin,close]
  await send(h.connect(g).attestReport(...args));await send(h.connect(r).report(...args))
  await assert.rejects(h.connect(r).report.staticCall(...args))
 }
 await feed()
 assert.equal(await h.riskBreach(),true)
 await assert.rejects(amm.quote(false,q),/residual exposure/)
 const first=await propose(-10n*q)
 assert.equal(await h.residual(),100n*q)
 await assert.rejects(h.connect(o).propose.staticCall(id(),await amm.revision(),-10n*q))
 await report(first,-4n*q,1000,false)
 assert.equal(await h.position(),-4n*q);assert.equal(await h.pending(),-6n*q)
 await swap(true,2n*q)
 assert.equal(await h.residual(),94n*q)
 await report(first,-6n*q,1000)
 assert.equal(await h.residual(),88n*q)
 const second=await propose(-10n*q)
 await report(second,-4n*q,10)
 await assert.rejects(h.connect(o).propose.staticCall(id(),await amm.revision(),-10n*q),/restore margin/)
 const evidence=id()
 await assert.rejects(h.connect(r).updateMargin.staticCall(evidence,1000))
 await send(h.connect(g).attestMargin(evidence,1000))
 await assert.rejects(h.connect(r).updateMargin.staticCall(evidence,1001))
 await send(h.connect(r).updateMargin(evidence,1000))
 assert.equal(await h.riskBreach(),true)
 await assert.rejects(h.connect(r).updateMargin.staticCall(evidence,1000))
 console.log('PASS breach 100 → 88 → 84, interleaved swap, partial fills, margin gating and dual restoration')
 const interrupted=await propose(-10n*q)
 const pending=[interrupted,id(),0,0,0,1000,true]
 await send(h.connect(g).attestReport(...pending))
 await p.send('evm_increaseTime',[310]);await p.send('evm_mine',[])
 await assert.rejects(h.connect(r).report.staticCall(...pending),/independent witness/)
 assert.equal(await h.active(),interrupted)
 await send(amm.pause());await send(h.configure(e.ZeroAddress,0,0))
 await send(h.connect(g).attestReport(...pending));await send(h.connect(r).report(...pending))
 assert.equal(await h.positionFresh(),false)
 assert.equal(await h.residual(),98n*q)
 await checkpoint(p,h,g,r,-14n*q,1000n)
 assert.equal(await h.residual(),84n*q);assert.equal(await h.pending(),0n)
 await send(h.configure(o.address,await now()+3600,10n*q));await send(amm.resume())
 console.log('PASS no automatic release, expired evidence refused, paused dual zero-fill close and revocation')
 for(let i=0;i<8;i++)await report(await propose(-10n*q),-10n*q,1000)
 assert.equal(await h.residual(),4n*q);assert.equal(await h.riskBreach(),false)
 await feed();await assert.rejects(amm.quote(false,2n*q),/residual exposure/)
 const last=await propose(-4n*q)
 await assert.rejects(amm.quote(true,q),/pending hedge/)
 await swap(false,q)
 await report(last,-4n*q,1000)
 assert.equal(await h.residual(),q)
 await swap(true,3n*q)
 assert.equal(await h.residual(),-2n*q)
 await report(await propose(q),q,10)
 assert.equal(await h.marginDeficit(),true)
 await report(await propose(q),q,1000)
 assert.equal(await h.residual(),0n)
 assert.equal(await h.riskBreach(),false)
 assert.equal(await h.dailyUsed(),116n*q)
 console.log('PASS bounded repeated reduction, projected exposure, position reduction under low margin, residual 0')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>p.destroy())
