// Loopback-only disposable Anvil. No keys or remote RPC configuration.
const assert=require('node:assert/strict')
const e=require('ethers'),artifacts=require('./compile.cjs'),P=require('./positions.cjs'),R=require('./reconciliation.cjs')
const C=require('../multi/registry'),c=C.get('testnet')
const p=new e.JsonRpcProvider('http://127.0.0.1:18674',undefined,{cacheTimeout:-1,batchMaxCount:1})
p.pollingInterval=25
async function run(){
 assert.match(await p.send('web3_clientVersion',[]),/anvil/i)
 assert.equal((await p.getNetwork()).chainId,99801n)
 const [owner,w,reporter,verifier,user,r]=await p.listAccounts(),Q=10n**18n
 const deploy=async(name,...args)=>{
  const a=artifacts[name],contract=await new e.ContractFactory(a.abi,a.bytecode,owner).deploy(...args)
  await contract.waitForDeployment();return contract
 }
 const base=await deploy('Mock',18),usd=await deploy('Mock',6)
 const v=await deploy('BalancaAMM',base.target,usd.target,owner.address,w.address,reporter.address,verifier.address,Q,Q/10n)
 const m=await deploy('HedgeMandate',v.target,user.address,r.address)
 await (await m.setRisk(2n*Q,Q/5n,10000000,10n*Q)).wait()
 await (await v.bindMandate(m.target)).wait()
 const registry={...C,rpc:()=> (method,params=[])=>p.send(method,params)}
 const a={address:v.target,iface:v.interface,values:{}}
 const h={address:m.target,iface:m.interface,values:{maxAge:300n,marketId:await m.marketId(),account:user.address,vault:v.target}}
 const call=registry.rpc(),block=await C.block(c,call)
 const identity={}
 for(const x of [a,h])identity[x.address]=e.keccak256(await p.getCode(x.address))
 const verified={block,identity,c,contracts:{BalancaAMM:a,HedgeMandate:h}}
 const recover=()=>R.context(registry,verified,new AbortController().signal,1)
 const sample=async(source)=>{
  await p.send('evm_mine',[])
  const b=await p.getBlock('latest')
  return {time:b.timestamp*1000,source,user:user.address,id:998,index:135,coin:'HYPE',position:0n,free:0n,hash:b.hash,height:e.toQuantity(b.number)}
 }
 const sign=async(s,wallet,method,info,l1)=>{
  const {guard}=s
  R.ready(guard,!l1)
  s=await R.anchor(registry,s)
  const {args,proof}=P.observation({c,h,guard,info,l1,first:guard.first})
  const tx={from:wallet.address,to:h.address,data:h.iface.encodeFunctionData(method,args),value:'0x0'}
  await R.recheck(s,tx,proof,call)
  const txr=await wallet.sendTransaction(tx)
  await txr.wait()
  const receipt=await call('eth_getTransactionReceipt',[txr.hash])
  await R.canonical(call,{tag:receipt.blockNumber,hash:receipt.blockHash})
  R.confirmed(receipt,h,method,proof)
  console.log(method,txr.hash,receipt.blockNumber)
 }
 await sign(await recover(),w,'attestPosition',await sample('Hyperliquid Info'))
 const s=await recover()
 assert.equal(s.guard.first.next,1n)
 assert.throws(()=>R.ready(s.guard,true))
 await new Promise(resolve=>setTimeout(resolve,2100))
 const info=await sample('Hyperliquid Info'),native=await sample('HyperEVM L1Read')
 await sign(await recover(),r,'reconcilePosition',info,native)
 const state=await recover()
 assert.equal(state.guard.sequence,1n)
 assert.equal(state.guard.first.evidence,e.ZeroHash)
 assert.equal(state.guard.positionAt,s.guard.first.observedAt)
 assert.equal(state.guard.position,0n)
 assert.equal(state.guard.margin,0n)
 assert.equal(state.guard.marginFresh,true)
 assert.equal(state.guard.marginDeficit,true)
 assert.equal(state.guard.riskBreach,true)
 assert.equal(await v.paused(),true)
 console.log('PASS zero while paused, no credit for deficient margin, distinct signers, recovered first and canonical logs')
}
run().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>p.destroy())
