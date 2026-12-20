'use strict'
// Local only. The fixture drives the manual transactions using disposable Anvil accounts.
// The deployed workers import none of the helpers in this file.
const assert=require('node:assert/strict')
const e=require('../vault/node_modules/ethers')
const C=require('./chain.cjs'),W=require('./policy.cjs'),receipts=require('./receipts.cjs')
const provider=new e.JsonRpcProvider('http://127.0.0.1:18675',undefined,{cacheTimeout:-1,batchMaxCount:1})
provider.pollingInterval=30
const rpc=(m,p=[])=>provider.send(m,p)
const seconds=()=>Math.floor(Date.now()/1000)
async function main(){
 assert.match(await rpc('web3_clientVersion'),/anvil/i)
 assert.equal(Number(await rpc('eth_chainId')),99801)
 assert.equal(Number(await rpc('eth_blockNumber')),0)
 const artifact=require('../vault/compile.cjs')
 const [owner,guardian,reporter,verifier,user,reconciler,operator,backup,witness]=await provider.listAccounts()
 async function deploy(name,...args){
  const {abi,bytecode}=artifact[name],contract=await new e.ContractFactory(abi,bytecode,owner).deploy(...args)
  return contract.waitForDeployment()
 }
 const Q=10n**18n
 const base=await deploy('Mock',18),usd=await deploy('Mock',6)
 const v=await deploy('BalancaAMM',base.target,usd.target,owner.address,guardian.address,reporter.address,verifier.address,Q,Q/10n)
 const m=await deploy('HedgeMandate',v.target,user.address,reconciler.address)
 const mine=async tx=>{const receipt=await (await tx).wait();assert.equal(receipt.status,1);return receipt}
 await mine(v.setGuardians(guardian.address,backup.address))
 await mine(m.setRisk(2n*Q,Q/5n,10000000,10n*Q))
 await mine(v.bindMandate(m.target))
 await mine(m.configure(operator.address,seconds()+3600,Q/2n))
 await assert.rejects(m.rotateObserver.staticCall(reconciler.address,reconciler.address))
 await assert.rejects(m.rotateObserver.staticCall(reconciler.address,operator.address))
 await assert.rejects(m.connect(guardian).rotateObserver.staticCall(reconciler.address,witness.address))
 assert.equal(await m.witness(),guardian.address)
 const prior=await m.sequence()
 await mine(m.rotateObserver(reconciler.address,witness.address))
 assert.equal(await m.operator(),e.ZeroAddress)
 assert.equal(await m.sequence(),prior+1n)
 assert.equal((await m.first()).evidence,e.ZeroHash)
 assert.equal(await v.guardian(),guardian.address)
 assert.equal(await m.witness(),witness.address)
 assert.equal(await m.reconciler(),reconciler.address)
 console.log('PASS paused V4 rotation separates witnesses, clears operator, increments sequence, leaves guardian untouched')
 await mine(m.configure(operator.address,seconds()+3600,Q/2n))
 const pins={...require('./config.cjs').pins,market:await m.marketId(),amm:v.target,mandate:m.target,base:base.target,usd:usd.target,
  treasury:owner.address,guardian:guardian.address,recoveryAdmin:backup.address,reporter:reporter.address,verifier:verifier.address,
  account:user.address,operator:operator.address,reconciler:reconciler.address,witness:witness.address,code:{}}
 for(const k of ['amm','mandate','base','usd'])pins.code[k]=e.keccak256(await provider.getCode(pins[k]))
 const snapshot=async()=>C.snapshot(rpc,pins)
 await assert.rejects(C.snapshot(rpc,{...pins,code:{...pins.code,mandate:pins.code.amm}}),/BYTECODE_MISMATCH/)
 await assert.rejects(C.snapshot(rpc,{...pins,witness:guardian.address}),/WRONG_ROLE/)
 const sleep=ms=>new Promise(r=>setTimeout(r,ms))
 const settle=async(role,position,free)=>{
  // Advance the disposable chain in real time. This is an explicitly synthetic external feed.
  await sleep(1600);await rpc('evm_mine')
  const g=await snapshot(),b=g.block
  const sample={user:user.address,coin:'HYPE',id:998,index:135,time:Number(b.timestamp)*1000,position,free}
  const info={...sample,source:'Hyperliquid Info',responseHash:e.id('fixture:'+b.number)}
  const native={...sample,source:'HyperEVM L1Read',hash:b.hash,height:b.number}
  const io={call:rpc,l1:(method,params)=>method==='eth_chainId'?Promise.resolve('0x3e6'):rpc(method,params)}
  const proposed=W.build(role,g,info,native,pins)
  const before=await rpc('eth_blockNumber')
  const simulated=await W.simulate(io,role,g,info,native,pins)
  assert.equal(simulated.maySign,false);assert.equal(simulated.simulated,true);assert.equal(simulated.blocked,null)
  assert.equal(await rpc('eth_blockNumber'),before)
  const actor=role==='witness'?witness:reconciler
  const tx=await actor.sendTransaction(proposed.tx)
  await tx.wait()
  const expected={role,tx:tx.hash,calldataHash:simulated.calldataHash,nonce:simulated.nonce}
  const receipt=await receipts.inspect(rpc,expected,pins)
  assert(['INCLUDED','FINALIZED'].includes(receipt.finality))
  const missing=await receipts.inspect((method,args)=>method==='eth_getTransactionReceipt'?null:rpc(method,args),expected,pins)
  assert.equal(missing.finality,'UNCERTAIN')
  await assert.rejects(receipts.inspect(rpc,{...expected,blockHash:e.ZeroHash},pins),/REORG/)
  await assert.rejects(receipts.inspect(rpc,{...expected,nonce:99n},pins),/NONCE_MISMATCH/)
  console.log('PASS local simulation and manual inclusion',role,receipt.block,tx.hash,receipt.finality)
 }
 await settle('witness',-Q/10n,11000000n)
 const recovered=await snapshot()
 assert.equal(C.plan(recovered).action,'reconciler')
 assert.equal(recovered.first.next,2n)
 await settle('reconciler',-Q/10n,9000000n)
 const g=await snapshot()
 assert.equal(g.sequence,2n);assert.equal(g.position,-Q/10n);assert.equal(g.margin,9000000n)
 assert.equal(g.positionAt,recovered.first.observedAt);assert.equal(g.first.evidence,e.ZeroHash)
 assert(g.paused&&g.marginDeficit&&g.riskBreach)
 assert.equal(C.plan(g).action,'observe')
 await rpc('evm_increaseTime',[301]);await rpc('evm_mine')
 assert.equal(await m.marginFresh(),false)
 assert.equal(await m.positionFresh(),false)
 assert.equal(await v.paused(),true)
 console.log('PASS recovered pending first, negative position, lower margin, no credit below floor, first-source expiry, paused')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>provider.destroy())
