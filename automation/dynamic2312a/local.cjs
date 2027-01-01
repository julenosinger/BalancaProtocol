'use strict'
// No external RPC, funded account or private key. Runs only against a disposable Anvil fixture.
const E=require('../../vault/node_modules/ethers')
const fs=require('node:fs'),a=require('node:assert/strict')
const {route}=require('./client.cjs')
const Startup=require('./startup.cjs')
const Signed=require('./signed-source.cjs')
const {observe}=require('./observation.cjs')
const {spawn}=require('node:child_process')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const artifact=(file,name)=>JSON.parse(fs.readFileSync('out/'+file+'.sol/'+name+'.json'))

const word=n=>E.zeroPadValue(E.toBeHex(n),32)
async function run(chain,dir,exercise,native=false,signed=false,sizeWHYPE=10n**15n){
 a.ok(sizeWHYPE===10n**15n||sizeWHYPE===2n*10n**15n&&signed&&!exercise)
 if(signed){a.equal(chain,99901);a.equal(native,false)}
 if(native)a.equal(chain,99901)
 const deployable=signed?artifact('SignedMainnetPropAMM','SignedMainnetPropAMM'):native?artifact('MainnetPropAMM','MainnetPropAMM'):artifact('DynamicMarket','DynamicMarket')
 const port=chain===99801?18545:18546
 const startup=signed&&!exercise
 const proc=spawn('anvil',[...(startup?['--disable-min-priority-fee','--block-base-fee-per-gas','100000000','--gas-price','100000000']:[]),'--host','127.0.0.1','--port',String(port),'--chain-id',String(chain),'--silent'],{stdio:'ignore'})
 const p=new E.JsonRpcProvider('http://127.0.0.1:'+port,chain,{staticNetwork:true,cacheTimeout:-1,pollingInterval:40})
 let died=false
 proc.on('exit',()=>{died=true})
 try{
  await wait(800)
  a.equal(died,false)
  a.match(await p.send('web3_clientVersion',[]),/anvil/i)
  a.equal(Number(await p.send('eth_chainId',[])),chain)
  a.equal(await p.getBlockNumber(),0)
  const [deployer,user,exec,second]=await p.listAccounts()
  const proofKeys=Array.from({length:4},()=>E.Wallet.createRandom())
  const testnet=chain===99801
  const [base,usd,legacy]=testnet?
   ['0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234','0x7D29d8047B905000459c0E80c34a26CeedcB47b2','0xf68265Ee107d6ABFC9f03Bf1E6268be0eDf1c3aC']:
   ['0xbA876237B0F021A6c6D852d6c26E107997cC5E81','0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65','0xC80648b76312C2F0D8867811e0a4488F6CA001F6']
  async function create(art,args){
   const c=await new E.ContractFactory(art.abi,art.bytecode.object,deployer).deploy(...args)
   return c.waitForDeployment()
  }
  async function fixture(name,args,addr,unit='Fixture'){
   const art=artifact(unit,name)
   const c=await create(art,args)
   await p.send('anvil_setCode',[addr,await p.getCode(c.target)])
   return new E.Contract(addr,art.abi,deployer)
  }
  const x=await fixture('LocalAsset',[18],base)
  const y=await fixture('LocalAsset',[6],usd)
  await fixture('Reference',[],legacy)
  await fixture('LocalArb',[],E.getAddress(E.dataSlice(word(100),12)))
  if(native){
   await fixture('PinFixture',[],E.dataSlice(word(0xe15),12),'Mainnet.t')
   for(const site of [0x813,0x80a,0x807,0x80e])await fixture('NativeFixture',[],E.dataSlice(word(site),12),'Mainnet.t')
  }
  const roles=[base,usd,deployer.address,native?E.dataSlice(word(88),12):second.address,...proofKeys.map(w=>w.address)]
  const m=await create(deployable,[roles,[E.dataSlice(word(80),12)],...(signed?[word(123),2000,1,15,exec.address]:native?[7,2000]:[])])
  const pool=m.target
  const config={chain,base,usd,pool,market:await m.market(),owner:user.address,executor:exec.address,codeHash:E.keccak256(await p.getCode(pool))}
  if(signed){
   Object.assign(config,{mode:'SIGNED',excluded:[E.dataSlice(word(80),12)],infoProvider:'fixture-a',readProvider:'fixture-b',mandate:word(123),minimumMarginBps:2000,minimumCostBps:1,maxAge:15,hedge:roles[3],observers:roles.slice(4),guardian:roles[2]})
   a.equal(await m.MODE(),E.id('PROMMX_2312A_INDEPENDENT_OBSERVATIONS'))
   a.equal(await m.mandate(),config.mandate)
   a.equal(await p.getCode(E.dataSlice(word(0xe15),12)),'0x')
  }
  const client=route(config,p,deployable.abi)
  const rows=[],confirmedCalls=[],segregated=[]
  // Two test transports share one local chain. This checks calldata and
  // recovery logic only. Independent providers are an operational gate.
  const providers=['test-local-A','test-local-B'].map(origin=>({origin,rpc:{send:(method,params)=>p.send(method,params)}}))
  const state={chain,market:config.market,pool,executor:exec.address,policyHash:require('./mainnet.cjs').policyHash,
   startupPolicy:word(222),reconciled:true,exclusive:true,pending:false,approval:0n,output:0n,receipts:[],
   slots:[false,true].map(buy=>({buy,fees:0n,cost:0n,count:0}))}
  if(startup)Object.assign(config,{firstNonce:BigInt(await p.getTransactionCount(exec.address)),startupPolicy:state.startupPolicy})
  async function price(buy){
   const h=await Startup.observeFees(providers)
   console.log('LOCAL_ANVIL_PROPOSED_GAS_PRICE',String(h.maxFee))
   Object.assign(state,{at:Date.now(),nonce:BigInt(await p.getTransactionCount(exec.address)),
    pendingNonce:BigInt(await p.getTransactionCount(exec.address,'pending')),native:await p.getBalance(exec.address),
    whype:await x.balanceOf(exec.address),usdc:await y.balanceOf(exec.address)})
   return Startup.propose(config,state,buy,h,Date.now())
  }
  const record=async(kind,tx)=>{
   const r=await tx.wait()
   a.equal(r.status,1)
   rows.push({kind,gas:String(r.gasUsed),block:r.blockNumber})
   return r
  }
  await record('local creation',m.deploymentTransaction())
  const guardian=[],traderApprovals=[]
  async function toggle(kind,paused){
   const rev=await m.revision(),capital=await m.capitalRevision()
   a.equal(await m.paused(),!paused)
   const receipt=await (await m.halt(paused)).wait()
   a.equal(receipt.status,1)
   a.equal(receipt.from,roles[2])
   a.equal(await m.paused(),paused)
   a.equal(await m.tradingEnabled(),false)
   a.equal(await m.revision(),rev+1n)
   a.equal(await m.capitalRevision(),capital)
   guardian.push({kind,gas:String(receipt.gasUsed),block:receipt.blockNumber})
  }
  if(signed){
   const bytecode=E.getBytes(await p.getCode(pool))
   const template=deployable.deployedBytecode
   a.equal(bytecode.length,E.dataLength(template.object))
   const used=new Set()
   for(const refs of Object.values(template.immutableReferences)){
    let value
    for(const {start,length} of refs){
     a.ok(Number.isSafeInteger(start)&&start>=0&&length===32&&start+length<=bytecode.length)
     const current=E.hexlify(bytecode.slice(start,start+length))
     value??=current
     a.equal(current,value)
     for(let i=start;i<start+length;i++){
      a.ok(!used.has(i))
      used.add(i)
      bytecode[i]=0
     }
    }
   }
   a.ok(used.size>0)
   a.equal(E.hexlify(bytecode),template.object)
   a.equal(await m.revision(),0n)
   await toggle('open',false)
  }
  for(const asset of [x,y]) await (await asset.mint(user.address,10n**23n)).wait()
  let sequence=0
  const packets=new WeakMap()
  function buildFrame(action,s,size=0n,buy=false){
   const first=++sequence*2
   const f={revision:s.rev,action,observed:s.now,validUntil:s.now+15n,height:41,anchor:word(41),
    sourceChain:testnet?998:999,asset:testnet?135:159,first,second:first+1,infoBlock:word(first),readBlock:word(first+1),
    book:word(first),candles:word(1234),bid:67000000,ask:67000000,oracle:67000000,bidDepth:10n**18n,askDepth:10n**18n,
    infoPosition:0,readPosition:0,freeInfo:10n**9n,freeRead:10n**9n,hedgeDepth:10n**18n,openOrders:0,
    volatilityBps:2,costBps:1,marginBps:2000}
   // Exercise the same candle normalization and depth calculation as the observer.
   const now=Number(s.now)*1000,end=Math.floor(now/60000)*60000
   const rows=Array.from({length:6},(_,i)=>({s:'HYPE',i:'1m',t:end-360000+60000*i,T:end-300001+60000*i,c:i===0?'66.99':'67'}))
   if(signed){
    if(action===E.ZeroHash)action=word(555) // Local display-only frame, never signed
    const observation={market:config.market,account:roles[3],asset:159,time:now,free:10n**9n,pending:false,
     openOrders:0n,reconciled:true,position:0n}
    const header={chain:999,finalized:true,time:now}
    const packet={revision:s.rev,action,buy,size,anchor:{chain:99901,hash:word(41),height:41n},
     info:{...observation,origin:'Info',provider:'fixture-a',responseHash:word(99),ordersTime:now,ordersHash:word(98),
      header:{...header,hash:E.id('fixture-999-'+first),height:BigInt(first)}},
     read:{...observation,origin:'L1Read',provider:'fixture-b',oracle:67000000n,marginBps:2000,
      bid:67000000n,ask:67000000n,responseHash:word(97),header:{...header,hash:E.id('fixture-999-'+(first+1)),height:BigInt(first+1)}},
     book:{asset:159,coin:'HYPE',time:now,bids:[[67000000n,10n**18n]],asks:[[67000000n,10n**18n]],hedgeDepth:10n**18n,costBps:1},
     candles:[rows.slice(0,3),rows.slice(3)]}
    const frame=Signed.frame(config,packet,now)
    packets.set(frame,packet)
    return frame
   }
   Object.assign(f,observe({now,size,buy,observed:now,pages:[rows.slice(0,3),rows.slice(3)],bids:[[67000000n,10n**18n]],
    asks:[[67000000n,10n**18n]],oracle:67000000n,sourceChain:f.sourceChain,asset:f.asset,readBlock:f.readBlock}))
   return f
  }
  async function proof(action,s,size=0n,buy=false){
   const f=buildFrame(action,s,size,buy)
   const enc=E.AbiCoder.defaultAbiCoder().encode([m.interface.getFunction('firm').inputs[1]],[f])
   const sig=[]
   let prev=E.ZeroHash
   for(let i=0;i<4;i++){
    prev=await m.digest(i,E.keccak256(enc),prev)
    sig.push(proofKeys[i].signingKey.sign(prev).serialized)
   }
   if(signed){
    a.equal(Signed.verify(config,deployable.abi,f,sig),E.keccak256(enc))
    a.throws(()=>Signed.verify({...config,mandate:word(555)},deployable.abi,f,sig))
   }
   return {f,sig}
  }
  async function plan(kind,buy,size,cash){
   let s=await client.snapshot()
   if(kind!=='exit'&&s.now%60n>=52n){
    // Advance only the disposable Anvil chain to a new closed minute. The previous frame must expire.
    // A signed frame is already forbidden at :59. Assert the rejection
    // before moving the isolated chain, never reuse a prior minute's proof.
    const expired=signed&&s.now%60n===59n
    if(expired)a.throws(()=>buildFrame(E.ZeroHash,s),/Expired evidence/)
    const cutoff=expired?s.now:buildFrame(E.ZeroHash,s).validUntil
    await p.send('evm_setNextBlockTimestamp',[Number((s.now/60n+1n)*60n)])
    await p.send('evm_mine',[])
    s=await client.snapshot()
    a.ok(s.now>cutoff&&s.now%60n===0n)
   }
   if(kind==='exit')return {kind,shares:size,deadline:s.now+90n}
   if(kind==='join')return {kind,a:size,b:cash,...await proof(await m.JOIN(),s)}
   const order={owner:user.address,executor:exec.address,buy,size,nonce:s.nonce,deadline:s.now+15n,
    maxIn:0n,minOut:1n,maxPoolFee:0n,executorFee:2n}
   const sample={f:buildFrame(signed?word(555):E.ZeroHash,s,size,buy)}
   order.deadline=sample.f.validUntil
   const q=await m.indicative(sample.f,buy,size)
   a.ok(q.input&&q.output)
   const offer=startup?await price(buy):null
   if(offer)order.executorFee=offer.fee
   Object.assign(order,{maxIn:q.input+order.executorFee,minOut:q.output,maxPoolFee:q.poolFee})
   return {kind,order,offer,...await proof(await m.action(order),s,size,buy)}
  }
  async function execute(plan,ticket){
   await client.recheck(ticket,plan)
   const binding=await client.bind(ticket)
   let tx,comparison
   if(plan.kind==='swap'){
    const sig=await user.signTypedData(ticket.domain,ticket.types,ticket.message)
    await client.recheck(ticket,plan)
    const args=[plan.order,plan.f,plan.sig,sig]
    await m.connect(exec).settle.staticCall(...args)
    let overrides={}
    if(startup){
     const localReaders=providers.map(({origin})=>({origin,rpc:new E.JsonRpcProvider('http://127.0.0.1:'+port,chain,
      {staticNetwork:true,cacheTimeout:-1,pollingInterval:40})}))
     try{
      const service=require('./mainnet.cjs').mainnet(config,deployable.abi,localReaders)
      const packet=packets.get(plan.f)
      const review=await service.checkSigned(plan,packet,packet.info.time)
      a.equal(review.ticket.digest,ticket.digest)
      a.equal(review.submissionEnabled,false)
      await a.rejects(service.checkSigned(plan,{...packet,read:{...packet.read,openOrders:1n}},packet.info.time))
     }finally{localReaders.forEach(s=>s.rpc.destroy())}
     const tx={chainId:E.toQuantity(99901),from:exec.address,to:pool,nonce:E.toQuantity(state.nonce),value:'0x0',data:m.interface.encodeFunctionData('settle',args)}
     const input={cfg:config,state,offer:plan.offer,ticket,tx,abi:deployable.abi,providers}
     const verified=await Startup.verifyExact(input)
     const {gas,submissionEnabled}=verified
     comparison=verified.comparison
     a.equal(comparison.submissionEnabled,false)
     a.equal(comparison.actualCost,null)
     a.ok(comparison.projected<=comparison.ceiling)
     a.equal(comparison.status,comparison.reviewedFee===comparison.fullCoverage?'ECONOMIC_AUTHORIZATION_REQUIRED':'GAS_REVIEW')
     a.equal(submissionEnabled,false)
     a.ok(BigInt(gas.ceiling)<=plan.offer.ceiling)
     await a.rejects(Startup.verifyExact({...input,offer:{...plan.offer,fee:plan.offer.fee+1n}}))
     await a.rejects(Startup.verifyExact({...input,tx:{...tx,nonce:E.toQuantity(state.nonce+1n)}}))
     overrides={gasLimit:gas.limit,maxFeePerGas:gas.maxFee,maxPriorityFeePerGas:gas.priority}
    }
    tx=await m.connect(exec).settle(...args,overrides)
   }else tx=await user.sendTransaction(ticket.tx)
   const r=await record(plan.kind==='swap'?(plan.order.buy?'buy':'sell'):plan.kind,tx)
   if(startup&&plan.kind==='swap'){
    a.ok(r.fee<=comparison.ceiling&&comparison.ceiling<=plan.offer.ceiling)
    const measurement={localOnly:true,buy:plan.order.buy,...comparison,actualCost:r.fee,units:r.gasUsed}
    console.log('COST_MEASUREMENT',JSON.stringify(measurement,(_,v)=>typeof v==='bigint'?String(v):v))
    rows.at(-1).cost=JSON.parse(JSON.stringify(measurement,(_,v)=>typeof v==='bigint'?String(v):v))
    const slot=state.slots[+plan.order.buy]
    slot.fees+=plan.offer.fee;slot.cost+=r.fee;slot.count++
    // Finalize inside the disposable chain before the next pricing iteration.
    await p.send('anvil_mine',['0x80','0x1'])
    const final=await p.getBlock('finalized')
    a.ok(final.number>=r.blockNumber)
    state.receipts.push({chain,market:config.market,pool,executor:tx.from,policyHash:state.policyHash,
     hash:r.hash,blockHash:r.blockHash,block:r.blockNumber,confirmed:true,reconciled:true,kind:'settle',
     buy:plan.order.buy,gas:r.gasUsed,limit:tx.gasLimit,cost:r.fee,fee:plan.offer.fee,nonce:BigInt(tx.nonce)})
    console.log('LOCAL_STARTUP_MAXIMUM',plan.order.buy?'buy':'sell',r.gasUsed.toString())
   }
   const confirmed=client.receipt(ticket,r)
   confirmedCalls.push({ticket,binding,hash:r.hash})
   const after=await client.snapshot()
   if(startup)segregated.push({ticket,plan,after,hash:r.hash,comparison})
   a.equal(after.rev,confirmed.revision)
   if(plan.kind==='swap'){
    a.equal(after.nonce,ticket.s.nonce+1n)
    a.equal(plan.order.buy?after.a-ticket.s.a:after.b-ticket.s.b,ticket.q.output)
    a.equal(plan.order.buy?ticket.s.b-after.b:ticket.s.a-after.a,ticket.total)
   }
   return confirmed
  }
  const start=await plan('join',false,40000000000000000n,2680000n)
  const first=await client.review(start)
  a.equal(first.approvals.length,2)
  for(const approval of first.approvals){
   const ticket=await client.review(start)
   a.equal(ticket.approvals[0].to,approval.to)
   const binding=await client.bind(ticket,approval)
   const r=await record('approval',await user.sendTransaction(approval))
   confirmedCalls.push({ticket,binding,hash:r.hash})
  }
  await execute(start,await client.review(start))
  if(signed){
   a.equal(await m.tradingEnabled(),false)
   a.equal(await m.settlementExecutor(),exec.address)
   const rev=await m.revision(),capital=await m.capitalRevision()
   const receipt=await (await m.enableTrading(rev)).wait()
   a.equal(receipt.status,1)
   a.equal(await m.tradingEnabled(),true)
   a.equal(await m.revision(),rev+1n)
   a.equal(await m.capitalRevision(),capital)
   guardian.push({kind:'activate',gas:String(receipt.gasUsed),block:receipt.blockNumber})
  }
  for(const asset of [x,y]){
   const receipt=await (await asset.connect(user).approve(pool,10n**19n)).wait()
   a.equal(receipt.status,1)
   traderApprovals.push({kind:'traderApproval',gas:String(receipt.gasUsed),block:receipt.blockNumber})
  }
  for(const buy of [false,true]){
   const swap=await plan('swap',buy,sizeWHYPE)
   const ticket=await client.review(swap)
   a.equal(ticket.approvals.length,0)
   await execute(swap,ticket)
  }
  if(startup){
   // Isolated negative case after the successful samples. No production path
   // submits an expired order. Reproduce a previously pending tx mined late.
   const at=(await client.snapshot()).now
   await p.send('evm_setNextBlockTimestamp',[Number(at-at%60n+119n)])
   await p.send('evm_mine',[])
   a.equal((await client.snapshot()).now%60n,59n)
   const next=await plan('swap',false,sizeWHYPE)
   const t=await client.review(next),binding=await client.bind(t)
   const consent=await user.signTypedData(t.domain,t.types,t.message)
   const call=m.interface.encodeFunctionData('settle',[next.order,next.f,next.sig,consent])
   const snapshot=await client.snapshot()
   await p.send('evm_setAutomine',[false])
   const stalled=await exec.sendTransaction({to:pool,data:call,gasLimit:1000000n})
   await p.send('evm_setNextBlockTimestamp',[Number(t.deadline+2n)])
   await p.send('evm_mine',[])
   await p.send('evm_setAutomine',[true])
   const failed=await p.getTransactionReceipt(stalled.hash)
   a.equal(failed.status,0)
   segregated.push({hash:failed.hash})
   await p.send('anvil_mine',['0x100','0x1'])
   await a.rejects(client.inspect(t,binding,stalled.hash,'local'))
   const proof=await client.reverted(binding,stalled.hash,'local')
   a.equal(proof.outcome,'REVERTED');a.equal(proof.cost,failed.fee)
   await a.rejects(client.reverted({...binding,digest:word(77)},stalled.hash,'local'))
   const after=await client.snapshot()
   for(const k of ['x','y','supply','shares','a','b','nonce','fee','rev'])a.equal(after[k],snapshot[k])
   rows.push({kind:'reverted',gas:String(failed.gasUsed),cost:String(failed.fee),block:failed.blockNumber})
   console.log('LOCAL_REVERT_FINAL',String(failed.gasUsed),String(failed.fee))
  }
  if(exercise) await exercise({client,plan,execute,config,m,buildFrame})
  if(startup)await toggle('pause',true)
  for(const part of [2n,1n]){
   const exit=await plan('exit',false,(await client.snapshot()).shares/part)
   await execute(exit,await client.review(exit))
  }
  const end=await client.snapshot()
  a.equal(end.supply+end.x+end.y,0n)
  if(startup){
   a.equal(end.paused,true)
   await toggle('resume',false)
   await toggle('contain',true)
  }
  await p.send('anvil_mine',['0x80','0x1'])
  for(const {ticket,binding,hash} of confirmedCalls){
   const checked=await client.inspect(ticket,binding,hash,'local')
   a.equal(checked.digest,binding.digest)
   a.equal(checked.hash,hash)
   const recovered=await client.inspect(null,JSON.parse(JSON.stringify(binding)),hash,'local')
   a.equal(recovered.digest,checked.digest)
   if(binding.kind!=='approval') await a.rejects(client.inspect(null,{...binding,result:word(42)},hash,'local'))
  }
  const [firstCall,other]=confirmedCalls
  await a.rejects(client.inspect(firstCall.ticket,firstCall.binding,other.hash,'local'))
  if(startup)await require('./shipping/anvil-audit.cjs').verify(p,config,segregated,dir)
  console.log('LOCAL_FINALIZED',chain,confirmedCalls.length)
  fs.writeFileSync(dir+'/local-'+(signed?'signed-':native?'fixture-':'')+chain+(exercise?'-browser':'')+'.json',JSON.stringify({localOnly:true,chain,rows,guardian,traderApprovals},null,2))
  console.log(signed?'LOCAL_SIGNED':native?'LOCAL_MOCK_NATIVE':'LOCAL_ONLY',chain,rows.map(r=>r.kind+'='+r.gas).join(' '))
 }finally{p.destroy();proc.kill()}
}
module.exports=run
if(require.main===module)(async()=>{for(const c of [99801,99901])await run(c,process.argv[2]);await run(99901,process.argv[2],null,false,true)
 const larger=process.argv[2]+'/signed-002'
 fs.mkdirSync(larger)
 await run(99901,larger,null,false,true,2n*10n**15n)
})().catch(e=>{console.error(e.shortMessage||e.message,e.stack.split('\n').filter(s=>s.includes('/dynamic2312a/')).slice(-4));process.exitCode=1})
