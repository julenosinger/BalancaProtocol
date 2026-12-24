'use strict'
// Local integration only. Disposable keys, mock tokens, ArbSys & exchange samples.
// Real contracts, EIP-712, local wallet signatures, EVM state transitions, receipts and chain rollback.
const assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const v4=require('../readiness.cjs'),v5=require('./plan.cjs'),F=require('./finality.cjs')
const {messages}=require('./typed.cjs'),{config}=require('../../balances/common')
const fixture=n=>require('./out/Atomic.t.sol/'+n+'.json')
const node=new E.JsonRpcProvider('http://127.0.0.1:18682',undefined,{cacheTimeout:-1,batchMaxCount:1})
const call=(m,a=[])=>node.send(m,a)
const batch=rows=>Promise.all(rows.map(([m,a])=>call(m,a)))
const enc=n=>E.toQuantity(n)
const arb='0x0000000000000000000000000000000000000064'
const anchor=E.id('local fork')
const numbers={target:'1000000000000000000',maxSize:'100000000000000000',minInventory:'0',maxInventory:'2000000000000000000',
 maxGrossExposure:'2000000000000000000',maxSkew:'1000000000000000000',dailyVolumeLimit:'10000000000000000000',
 maxPosition:'2000000000000000000',maxResidual:'200000000000000000',minMargin:'10000000',dailyLimit:'10000000000000000000'}
async function run(key){
 const c=config[key],chain=c.chain
 assert.match(await call('web3_clientVersion'),/^anvil/i)
 assert.equal(+(await call('eth_chainId')),chain)
 assert.equal(await node.getBlockNumber(),0)
 await call("anvil_mine",["0x42","0x0"]) // Keep tagged heads above genesis throughout the trial.
 const wallets=await node.listAccounts(),trader=wallets[0].address
 const people=Object.fromEntries(v4.roles.map((r,i)=>[r,wallets[i+1]]))
 const roles=Object.fromEntries(v4.roles.map(r=>[r,people[r].address]))
 const input={...roles,chain,nonce:'0',...numbers}
 const lab={scope:'ANVIL_ONLY',chain,fixtures:['tokens','roles','arbSys','exchange','inclusion delay'],publicWrites:0}
 async function tx(from,to,data,delayed=false){
  const req={from,...(to?{to}:{}),data,gas:'0xc00000'}
  if(delayed)await call('evm_setAutomine',[false])
  const start=Date.now()
  const hash=await call('eth_sendTransaction',[req])
  if(delayed){
   assert.equal(await call('eth_getTransactionReceipt',[hash]),null)
   await new Promise(r=>setTimeout(r,120))
   await call('evm_mine');await call('evm_setAutomine',[true])
  }
  let receipt
  for(let i=0;i<100&&!receipt;i++){
   receipt=await call('eth_getTransactionReceipt',[hash])
   if(!receipt)await new Promise(r=>setTimeout(r,15))
  }
  const elapsed=Date.now()-start
  assert.equal(receipt?.status,'0x1')
  const block=await call('eth_getBlockByNumber',[receipt.blockNumber,false])
  assert.equal(block.hash,receipt.blockHash)
  assert.equal(block.transactions[+receipt.transactionIndex],hash)
  return {hash,start,elapsed,block:+receipt.blockNumber,blockHash:receipt.blockHash,gas:+receipt.gasUsed,receipt}
 }
 const invoke=(who,contract,name,args=[],delayed)=>tx(who,contract.target,contract.interface.encodeFunctionData(name,args),delayed)
 const summary=({receipt,...fields})=>fields
 const tokens=[]
 for(const [a,d] of [[c.eWrap,18],[c.eUsdc,6]]){
  const {abi,bytecode}=fixture('Token')
  const {receipt}=await tx(trader,null,E.concat([bytecode.object,new E.Interface(abi).encodeDeploy([d])]))
  await call('anvil_setCode',[a,await node.getCode(receipt.contractAddress)])
  const token=new E.Contract(a,abi,node)
  for(const who of [trader,roles.treasury])await invoke(trader,token,'mint',[who,10n**24n])
  tokens.push(token)
 }
 await call('anvil_setCode',[arb,fixture('ArbFixture').deployedBytecode.object])
 await invoke(trader,new E.Contract(arb,fixture('ArbFixture').abi,node),'change',[anchor])
 const fork=await call('evm_snapshot')
 const results=[]
 for(const version of [4,5]){
  const v=version===5,p=(v?v5:v4).plan(key,input)
  const contracts=v?[v5.artifact('AtomicAMM'),v5.artifact('AtomicMandate')]:
   ['BalancaAMM','HedgeMandate'].map(n=>require('../../vault/forge-build.json').contracts[n+'.sol:'+n])
  const amm=new E.Contract(p.amm,contracts[0].abi,node),h=new E.Contract(p.mandate,contracts[1].abi,node)
  const out=lab['v'+version]={amm:p.amm,mandate:p.mandate,proofs:p.proofs,steps:[],trades:[]}
  // Two routes to the same isolated Anvil exercise validation, not provider independence.
  const localPeer=(m,args)=>node.send(m,args)
  if(v){
   out.planHash=p.planHash
   assert.notEqual(v5.plan(key,{...input,operator:trader}).planHash,p.planHash)
   out.preflight=[]
  }
  for(const a of p.actions){
   if(v){
    if(out.steps.length)await call('anvil_mine',['0x42','0x0'])
    const hashes=out.steps.map(s=>s.hash)
    const review=await v5.next(key,input,hashes,call,Date.now,localPeer)
    assert.equal(review.step.dataHash,a.dataHash)
    assert(!review.maySign&&!review.writes)
    out.preflight.push({name:a.name,dataHash:a.dataHash,gas:review.gas})
   }
   const res=await tx(a.from,a.to,a.data)
   assert.equal(BigInt((await call('eth_getTransactionByHash',[res.hash])).nonce),a.nonce)
   out.steps.push({name:a.name,...summary(res)})
  }
  if(v){
   await call('anvil_mine',['0x42','0x0'])
   const modified=async(m,args)=>{
    const v=await call(m,args)
    if(m==='eth_getTransactionReceipt'&&args[0]===out.steps[3].hash)
     v.logs[0].data=E.ZeroHash
    return v
   }
   await assert.rejects(v5.next(key,input,out.steps.map(s=>s.hash),call,Date.now,modified),/EVENT_MISMATCH/)
   out.localConfiguration=await v5.next(key,input,out.steps.map(s=>s.hash),call,Date.now,localPeer)
   assert.equal(out.localConfiguration.paused,true)
  }
  out.deploymentGas=out.steps.reduce((t,x)=>t+x.gas,0)
  assert(await amm.paused());assert.equal(await h.operator(),E.ZeroAddress)
  assert.equal(await amm.hedgeMandate(),p.mandate);assert.equal(await h.vault(),p.amm)
  assert.equal(await amm.economicExposure(),0n)
  for(const role of v4.roles.slice(0,-1))assert.equal(await (amm[role]||h[role])(),roles[role])
  if(v){
   out.runtime={}
   assert.equal(await amm.proofs(),p.proofs)
   for(const [name,addr] of [['AtomicAMM',p.amm],['AtomicMandate',p.mandate],['AtomicProofs',p.proofs]]){
    const code=await node.getCode(addr)
    out.runtime[name]={hash:v5.runtime(v5.artifact(name),code),bytes:E.dataLength(code)}
   }
   await assert.rejects(v5.next(key,input,[],call),/DUPLICATE_CREATE/)
  }
  if(v)out.pilot=await require('../test/pilot-anvil23.cjs')({p,people,h,amm,invoke,call,anchor})
  await invoke(roles.treasury,amm,'resume')
  if(v)out.liquidity=await require('../test/liquidity234.anvil.cjs')({call,roles,amm,tokens,invoke})
  for(const [i,t] of tokens.entries()){
   await invoke(roles.treasury,t,'approve',[p.amm,E.MaxUint256])
   await invoke(roles.treasury,amm,'deposit',[t.target,i===0?4000000000000000n:5000000n])
   await invoke(trader,t,'approve',[p.amm,E.MaxUint256])
  }
  const marks=[]
  for(const buy of [true,false]){
   await new Promise(r=>setTimeout(r,3600));await call('evm_mine')
   const now=+(await call('eth_getBlockByNumber',['latest',false])).timestamp
   const size=500000000000000n,sequence=await h.sequence()+1n,version=await amm.revision()
   const o={trader,buy,size,maxIn:buy?40000n:size,minOut:buy?size:30000n,deadline:now+25,nonce:await amm.nonces(trader),version,sequence,height:40,anchor}
   const sample=(src,time)=>({user:roles.account,market:marketId,next:sequence,size:0,freeMargin:10000000,observedAt:time,evidence:E.id(src+sequence)})
   const marketId=await h.marketId()
   const pair={info:sample('Info',now-2),read:sample('L1Read',now-1),firstHeight:sequence*2n,nextHeight:sequence*2n+1n,
    firstBlock:E.id('a'+sequence),nextBlock:E.id('b'+sequence),sourceChain:c.hyperChain,asset:chain===99801?135:159}
   const m={feed:{oracle:65000000,mark:65000000,depth:10n**18n,time:now,spread:1,volatility:1,slippage:1,funding:-1},
    price:65000000,time:now-1,book:E.id('book'+sequence),sourceBlock:pair.nextBlock}
   const path=[]
   let swap
   const t=Date.now()
   if(!v){
    path.push(await invoke(roles.witness,h,'attestPosition',[pair.info]))
    path.push(await invoke(roles.reconciler,h,'reconcilePosition',[pair.info.evidence,pair.read]))
    path.push(await invoke(roles.verifier,amm,'attest',[m.price,m.time]))
    path.push(await invoke(roles.reporter,amm,'observe',[m.feed]))
    swap=await invoke(trader,amm,'swap',[buy,size,o.maxIn,o.minOut,o.deadline,version+4n,o.nonce],true)
   }else{
    const state={marketId,roleEpoch:await amm.roleEpoch(),epoch:await h.epoch(),operator:await h.operator(),
     expiry:await h.expiry(),maxOrder:await h.maxOrder(),lastObservation:await h.lastObservation()}
    const payload=messages(p,o,pair,m,state)
    const sign=async k=>{
     const {domain,types,value,digest}=payload[k]
     const s=await people[k].signTypedData(domain,types,value)
     assert.equal(E.recoverAddress(digest,s),roles[k]);return s
    }
    const snapshotState={...state,chain,planHash:p.planHash,amm:p.amm,mandate:p.mandate,proofs:p.proofs,
     verified:true,paused:await amm.paused(),stop:false,breaker:false,pending:false,authorizedFor:'SWAP_ATOMIC',trader,
     witness:await h.witness(),reconciler:await h.reconciler(),reporter:await amm.reporter(),verifier:await amm.verifier(),
     maxSize:await amm.maxSize(),revision:version,nonce:o.nonce,sequence:sequence-1n,anchor}
    const {prepareSwap}=require('./swap231.cjs')
    let sig
    const request={plan:p,order:o,pair,prices:m,state:snapshotState,iface:amm.interface,clock:()=>now*1000,
     bundle:async()=>{
      assert.equal(sig,undefined)
      sig=[await sign('witness'),await sign('reconciler'),...await Promise.all(['reporter','verifier'].map(sign))]
      return {witness:sig[0],reconciler:sig[1],reporter:sig[2],verifier:sig[3]}
     },simulate:t=>node.call(t)}
    const reviewed=await prepareSwap(request)
    assert.equal(reviewed.writes,0);assert.equal(reviewed.maySign,false)
    const {data}=reviewed.tx
    assert.equal(data,amm.interface.encodeFunctionData('swapAtomic',[o,pair,m,sig]))
    assert.equal(reviewed.inclusionUntil,o.deadline*1000)
    assert.equal(reviewed.reviewUntil,(now+13)*1000)
    await assert.rejects(prepareSwap({...request,bundle:async()=>({
     witness:sig[0],reconciler:sig[1],reporter:sig[3],verifier:sig[2]})}),/WRONG_SIGNATURE/)
    const snapshot=await call('evm_snapshot')
    await node.call({from:trader,to:p.amm,data})
    const copy=payload.witness
    const wrong=await people.witness.signTypedData({...copy.domain,verifyingContract:p.amm},copy.types,copy.value)
    await assert.rejects(node.call({from:trader,to:p.amm,data:amm.interface.encodeFunctionData('swapAtomic',[o,pair,m,[wrong,...sig.slice(1)]])}),/position signature/)
    swap=await tx(trader,p.amm,data,true)
    let j=F.start(chain,swap.hash,swap.start)
    j=F.advance(j,await F.readView(j,batch),Date.now())
    assert(j.canonical)
    out.journal=j
    assert.equal(await h.sequence(),sequence)
    assert.equal(await amm.nonces(trader),o.nonce+1n)
    await assert.rejects(node.call({from:trader,to:p.amm,data}),/version/)
    if(!buy){
     out.rollbackPoint={snapshot,journal:j}
    }
   }
   path.push(swap)
   const elapsed=Date.now()-t
   const swapLog=swap.receipt.logs.map(l=>amm.interface.parseLog(l)).find(e=>e?.name==='Swap')
   assert.equal(swapLog.args.trader,trader);assert.equal(swapLog.args.buy,buy)
   assert.equal(await amm.revision(),version+6n)
   for(const token of tokens){
    const [actual,tracked]=await amm.reconcile(token.target)
    assert.equal(actual,tracked)
   }
   const {input:paid,output,fee}=swapLog.args.quote
   const mark={buy,paid,output,fee,reserves:[await amm.available(c.eWrap),await amm.available(c.eUsdc)],sequence:await h.sequence()}
   marks.push(mark)
   out.trades.push({...mark,elapsed,gas:path.reduce((t,r)=>t+r.gas,0),path:path.map(summary)})
  }
  results.push(marks)
  if(!v)assert(await call('evm_revert',[fork]))
  else{
   assert.deepEqual(results[0],results[1])
   const {snapshot,journal}=out.rollbackPoint;delete out.rollbackPoint
   assert(await call('evm_revert',[snapshot]))
   await new Promise(r=>setTimeout(r,1200));await call('evm_mine')
   out.reorg=F.advance(journal,await F.readView(journal,batch),Date.now())
   assert.equal(out.reorg.state,'REORG');assert.equal(await h.sequence(),2n);assert.equal(await amm.nonces(trader),1n)
   assert.equal(await amm.economicExposure(),3500000000000000n)
   if(process.env.V5_MULTICALL)out.operational=await require('../test/operational-anvil232.cjs')({key,input,people,call,trader,amm,h,anchor,tx})
  }
 }
 console.log(JSON.stringify(lab,(_,x)=>typeof x==='bigint'?String(x):x))
}
run(process.argv[2]).catch(e=>{console.error(e.message.slice(0,200),e.stack.split('\n').filter(x=>x.includes('lab.cjs')).join(' '));process.exitCode=1}).finally(()=>node.destroy())
