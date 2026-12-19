// Run only on a separately checked out baseline and a disposable local Anvil.
const assert=require('node:assert/strict')
assert.ok(process.argv[2],'Supply the root of the pinned Balança baseline')
const root=require('node:path').resolve(process.argv[2])
const git=(...args)=>require('node:child_process').execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim()
assert.equal(git('rev-parse','HEAD'),'104f01d6b1ec6656d8d13898e1093f9d5a1d3b8c')
git('diff','--exit-code','HEAD','--','vault')
const path=root+'/vault/',{ethers:e}=require(path+'node_modules/ethers'),contracts=require(path+'compile.cjs')
const p=new e.JsonRpcProvider('http://127.0.0.1:18673',undefined,{cacheTimeout:-1,batchMaxCount:1});p.pollingInterval=25
async function run(){
 assert.match(await p.send('web3_clientVersion',[]),/anvil/i)
 assert.equal((await p.getNetwork()).chainId,31337n)
 const [t,g,a,b,d,r,o]=await p.listAccounts()
 const deploy=async(name,...args)=>{const c=await new e.ContractFactory(contracts[name].abi,contracts[name].bytecode,t).deploy(...args);await c.waitForDeployment();return c}
 const send=async f=>(await f).wait()
 const base=await deploy('Mock',18),quote=await deploy('Mock',6),q=10n**18n
 const amm=await deploy('BalancaAMM',base.target,quote.target,t.address,g.address,a.address,b.address,50n*q,5n*q)
 const h=await deploy('HedgeMandate',amm.target,d.address,r.address)
 await send(h.setRisk(200n*q,5n*q,10,200n*q));await send(amm.resume())
 await send(base.approve(amm.target,100n*q));await send(amm.deposit(base.target,100n*q))
 const until=(await p.getBlock('latest')).timestamp+3600
 await send(h.configure(o.address,until,10n*q))
 const version=await amm.revision(),id=e.id('baseline')
 await assert.rejects(h.connect(o).propose.staticCall(id,version,-10n*q),/risk cap/)
 console.log('REPRO gross 100, residual limit 5, order cap 10: first -10 reverts despite strict risk reduction')
 await send(h.configure(o.address,until,100n*q));await send(h.connect(o).propose(id,version,-100n*q))
 const terms=[id,e.id('partial'),-10n*q,0,0,1000,true]
 await send(h.connect(g).attestReport(...terms));await send(h.connect(r).report(...terms))
 assert.equal(await h.riskBreach(),true)
 await assert.rejects(h.connect(o).propose.staticCall(e.id('recover'),version,-90n*q),/reconcile margin or residual/)
 console.log('REPRO partial fill -10 closed, residual 90 and sufficient margin: even -90 cannot recover')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>p.destroy())
