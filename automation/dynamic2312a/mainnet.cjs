'use strict'
// Read paths only. No endpoint, addresses of an unverified market, funding or write method.
const E=require('../../vault/node_modules/ethers')
const {route,reconcile,closeReverted}=require('./client.cjs')
const policyHash='f1223bfea882098ff7e69aa9cbf01654991b3ff0eb768252455d67a3a4502891'
const requireThat=(v,message)=>{if(!v)throw Error(message)}
const addr=n=>E.getAddress(E.zeroPadValue(E.toBeHex(n),20))
const same=(a,b)=>E.getAddress(a)===E.getAddress(b)
function validateList(list,account){
 const x=E.accessListify(list).map(e=>({address:e.address,storageKeys:e.storageKeys.map(s=>s.toLowerCase()).sort()}))
  .sort((a,b)=>a.address.toLowerCase().localeCompare(b.address.toLowerCase()))
 requireThat(new Set(x.map(a=>a.address)).size===x.length&&x.reduce((s,a)=>s+a.storageKeys.length,0)<=256,'Access list limits')
 const keys=at=>x.filter(a=>same(a.address,addr(at))).flatMap(a=>a.storageKeys)
 const hype=E.zeroPadValue('0x9f',32)
 const targets=[0x807,0x80a,0x80e]
 for(const at of targets)requireThat(keys(at).length===1&&keys(at)[0]===hype,'Missing HYPE read key')
 // One long input. ID=0, position2 (0x13), 64 bytes, chunks of 27,30,7.
 const d=E.AbiCoder.defaultAbiCoder().encode(['address','uint32'],[account,159]).slice(2)
 const expected=['0x0000130040'+d.slice(0,54),'0x0001'+d.slice(54,114),'0x0002'+d.slice(114).padEnd(60,'0')]
 const chunks=keys(0xe16)
 requireThat(chunks.length===3&&expected.every((key,i)=>key===chunks[i]),'Wrong position declaration')
 for(const row of x){
  const n=Number(BigInt(row.address))
  if(n>=0x800&&n<=0x8ff&&row.storageKeys.length)requireThat(targets.includes(n),'Unexpected native read')
 }
 return x
}
function hedgeCheck(cfg,first,second,now,frame){
 const sameFields=['market','account','position','openOrders','epoch','asset']
 requireThat(first.origin==='Info'&&second.origin==='L1Read'&&[first,second].every(x=>
  typeof x.provider==='string'&&x.provider.trim()===x.provider&&x.provider.length>0)&&first.provider!==second.provider,'Hedge sources')
 for(const k of sameFields)requireThat(first[k]!=null&&first[k]===second[k],'Hedge inconsistency')
 requireThat(cfg.chain===99901&&first.asset===159&&first.market===cfg.market&&first.epoch===cfg.epoch&&
  same(first.account,cfg.hedge)&&!cfg.excluded.some(x=>same(x,first.account)),'Hedge identity')
 requireThat(typeof now==='bigint'&&[first,second].every(x=>x.finalized===true&&typeof x.observed==='bigint'&&
  x.observed>0n&&x.observed<=now&&now-x.observed<=15n&&x.pending===false&&x.openOrders===0n&&
  typeof x.margin==='bigint'&&x.margin>0n&&x.chain===999&&typeof x.position==='bigint'&&
  typeof x.sourceBlock==='bigint'&&x.sourceBlock>0n&&E.isHexString(x.blockHash,32)&&x.blockHash!==E.ZeroHash),'Hedge unverified')
 requireThat(first.sourceBlock<second.sourceBlock&&first.blockHash.toLowerCase()!==second.blockHash.toLowerCase()&&
  frame?.first===first.sourceBlock&&frame.second===second.sourceBlock&&frame.infoBlock===first.blockHash&&
  frame.readBlock===second.blockHash&&frame.infoPosition===first.position&&frame.readPosition===second.position&&
  frame.openOrders===0n&&frame.freeInfo===first.margin&&frame.freeRead===second.margin&&
  frame.asset===159&&frame.sourceChain===999,'Unbound evidence')
 return {position:first.position,margin:first.margin<second.margin?first.margin:second.margin}
}
function compatibleFee(history,quote,ticket,config,now){
 const side=ticket.message.buy
 const good=history.filter(r=>r.chain===99901&&r.market===config.market&&r.confirmed===true&&
  r.buy===side&&r.policyHash===policyHash&&E.isHexString(r.hash,32)&&r.hash!==E.ZeroHash)
 requireThat(new Set(good.map(v=>v.hash.toLowerCase())).size>=3,'No verified history for this route')
 requireThat(quote.market===config.market&&quote.chain===99901&&quote.policyHash===policyHash&&quote.digest===ticket.digest&&
  quote.validUntil>=now&&ticket.deadline>=now&&quote.fee===BigInt(ticket.message.executorFee)&&
  quote.gasCeiling>0n&&quote.input===ticket.q.input&&ticket.total<=BigInt(ticket.message.maxIn),'Price2312A mismatch')
}
function mainnet(config,abi,sources){
 const signed=config.mode==='SIGNED'
 requireThat(signed||config.mode==='NATIVE','Explicit market mode required')
 requireThat(config.chain===99901&&E.isHexString(config.codeHash,32)&&config.codeHash!==E.ZeroHash&&
   (signed?E.isHexString(config.mandate,32)&&config.mandate!==E.ZeroHash&&!config.gate&&!config.gateHash:
     E.isHexString(config.gateHash,32)&&!config.mandate)&&
   same(config.base,'0xbA876237B0F021A6c6D852d6c26E107997cC5E81')&&same(config.usd,'0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65'),'Mainnet only')
 requireThat(sources.length===2&&sources.every(x=>typeof x.origin==='string'&&x.origin.trim()===x.origin&&x.origin&&x.rpc)&&sources[0].origin.toLowerCase()!==sources[1].origin.toLowerCase()&&
   sources[0].rpc!==sources[1].rpc,'Independent providers')
 const reserved=[config.pool,config.hedge,config.base,config.usd,config.guardian,config.executor,...config.observers].map(E.getAddress)
 requireThat(config.observers.length===4&&new Set(reserved).size===reserved.length&&!reserved.includes(E.ZeroAddress)&&
   config.excluded.length&&!config.excluded.some(x=>same(x,config.hedge)),'Segregation')
 const clients=sources.map(s=>route(config,s.rpc,abi))
 const iface=new E.Interface(abi)
 async function identity(){
  const height=Math.min(...await Promise.all(sources.map(s=>s.rpc.getBlockNumber())))
  const ids=await Promise.all(sources.map(async({rpc})=>{
   requireThat(BigInt(await rpc.send('eth_chainId',[]))===99901n,'Network')
   const m=new E.Contract(config.pool,abi,rpc)
   const at={blockTag:height}
   const [block,code,market,hedge,guardian,base,usd,...roles]=await Promise.all([rpc.getBlock(height),rpc.getCode(config.pool,height),
    m.market(at),m.hedge(at),m.guardian(at),m.base(at),m.usd(at),...[0,1,2,3].map(i=>m.observers(i,at))])
   requireThat(block?.hash&&code!=='0x'&&E.keccak256(code)===config.codeHash&&market===config.market&&
    same(hedge,config.hedge)&&same(guardian,config.guardian)&&same(base,config.base)&&same(usd,config.usd)&&
    roles.every((role,i)=>same(role,config.observers[i])),'Deployment identity')
   if(signed){
    const [mode,mandate,margin,cost,age]=await Promise.all([m.MODE(at),m.mandate(at),m.minimumMarginBps(at),
     m.minimumCostBps(at),m.maxAge(at)])
    requireThat(mode===E.id('PROMMX_2312A_INDEPENDENT_OBSERVATIONS')&&mandate===config.mandate&&
     margin===BigInt(config.minimumMarginBps)&&cost===BigInt(config.minimumCostBps)&&age===BigInt(config.maxAge),'Signed mandate')
    return block.hash
   }
   const gate=await m.gate(at)
   requireThat(same(gate,config.gate)&&E.keccak256(await rpc.getCode(gate,height))===config.gateHash,'Gate')
   const g=new E.Contract(gate,['function epoch() view returns(uint64)','function minimumMarginBps() view returns(uint16)',
    'function account() view returns(address)'],rpc)
   requireThat((await g.epoch(at))===BigInt(config.epoch)&&same(await g.account(at),config.hedge)&&
    (await g.minimumMarginBps(at))===BigInt(config.minimumMarginBps),'Mandate identity')
   return block.hash
  }))
  requireThat(ids[0]===ids[1],'Fork mismatch')
  return height
 }
 async function signedAdmission(plan,action,inputs,clock=Date.now){
  requireThat(signed&&['join','swap'].includes(plan.kind),'Signed route only')
  const height=await identity()
  const historic='0xC80648b76312C2F0D8867811e0a4488F6CA001F6'
  await Promise.all(sources.map(async({rpc})=>{
   const legacy=new E.Contract(historic,['function hedgeMandate() view returns(address)'],rpc)
   const mandate=await legacy.hedgeMandate({blockTag:height})
   const who=await new E.Contract(mandate,['function account() view returns(address)'],rpc).account({blockTag:height})
   requireThat(same(who,config.excluded[0])&&!same(who,config.hedge),'Hedge reassigned')
  }))
  const {packet,frame}=await require('./evidence-read.cjs').collect(config,action,inputs,clock)
  const result=await checkSigned(plan,packet,clock())
  requireThat(BigInt(clock())<frame.validUntil*1000n,'Expired evidence')
  return result
 }
 async function checkSigned(plan,packet,now=Date.now()){
  const started=performance.now()
  requireThat(signed&&['join','swap'].includes(plan.kind),'Signed route only')
  await identity()
  const S=require('./signed-source.cjs')
  const f=S.frame(config,packet,now),tuple=iface.getFunction('firm').inputs[1]
  const expected=S.verify(config,abi,f,plan.sig)
  requireThat(E.keccak256(E.AbiCoder.defaultAbiCoder().encode([tuple],[plan.f]))===expected,'Evidence changed')
  if(plan.kind==='swap')requireThat(plan.order.buy===packet.buy&&BigInt(plan.order.size)===packet.size,'Wrong side or size')
  const [a,b]=await Promise.all(clients.map(c=>c.review(plan)))
  const fingerprint=t=>JSON.stringify([t.s.key,t.s.rev,t.s.capital,t.s.nonce,t.s.x,t.s.y,t.s.supply,
   t.s.shares,t.s.aa,t.s.ab,t.s.a,t.s.b,t.approvals,t.digest,t.tx,t.n,t.a,t.b,t.q,t.total,t.deadline],
   (_,v)=>typeof v==='bigint'?v.toString():v)
  requireThat(fingerprint(a)===fingerprint(b),'Divergent review')
  const end=now+Math.ceil(performance.now()-started)
  requireThat(Number.isSafeInteger(now)&&BigInt(end)<a.deadline*1000n&&BigInt(end)<f.validUntil*1000n,'Expired review')
  return {ticket:a,submissionEnabled:false}
 }
 async function simulate(tx,packet,now=Date.now()){
  const started=performance.now()
  await identity()
  requireThat(same(tx.to,config.pool)&&BigInt(tx.value||0)===0n,'Call identity')
  const {name,args}=iface.parseTransaction({data:tx.data})
  requireThat(iface.encodeFunctionData(name,args)===tx.data,'Noncanonical call')
  requireThat(['join','exit','settle'].includes(name)&&same(tx.from,name==='settle'?config.executor:config.owner),'Route')
  if(signed&&name!=='exit'){
   const S=require('./signed-source.cjs'),frame=S.frame(config,packet,now)
   const tuple=iface.getFunction('firm').inputs[1],offset=name==='join'?4:1
   const expected=S.verify(config,abi,frame,args[offset+1])
   requireThat(E.keccak256(E.AbiCoder.defaultAbiCoder().encode([tuple],[args[offset]]))===expected,'Evidence changed')
   if(name==='settle')requireThat(same(args[0].owner,config.owner)&&same(args[0].executor,config.executor)&&
    args[0].buy===packet.buy&&args[0].size===packet.size,'Party mismatch')
  }
  const request={from:tx.from,to:tx.to,data:tx.data,value:'0x0'}
  const rows=await Promise.all(sources.map(async({rpc})=>{
   let accessList=[]
   if(!signed&&name!=='exit'){
    const discovered=await rpc.send('eth_createAccessList',[request,'latest'])
    requireThat(discovered&&!discovered.error,'No verified declarations')
    accessList=validateList(discovered.accessList,config.hedge)
   }
   const call={...request,accessList}
   await rpc.send('eth_call',[call,'latest'])
   const [estimate,price]=await Promise.all([rpc.send('eth_estimateGas',[call]),rpc.send('eth_gasPrice',[])])
   requireThat(BigInt(estimate)>0n&&BigInt(price)>0n,'GAS_REVIEW')
   return {accessList,units:BigInt(estimate),price:BigInt(price)}
  }))
  requireThat(JSON.stringify(rows[0].accessList)===JSON.stringify(rows[1].accessList),'Declaration mismatch')
  const end=BigInt(now+Math.ceil(performance.now()-started))
  const deadline=name==='settle'?args[0].deadline:name==='exit'?args[4]:args[3]
  requireThat(end<deadline*1000n&&(name==='exit'||end<args[name==='join'?4:1].validUntil*1000n),'Expired review')
  return {request,rows,submissionEnabled:false}
 }
 async function resolve(store,ticket,hash){
  const key=clients[0].key,record=JSON.parse(store.getItem(key)||'null')
  requireThat(record&&(!record.hash||record.hash===hash),'Original order required')
  await identity()
  const [a,b]=await Promise.all(clients.map((c,i)=>c.inspect(ticket,record,hash,sources[i].origin)))
  reconcile(store,key,a,b)
  return a
 }
 async function resolveReverted(store,hash,inspectQueue,exclusive){
  const key=clients[0].key
  return exclusive(key,async()=>{
   const record=JSON.parse(store.getItem(key)||'null')
   requireThat(record&&(!record.hash||record.hash===hash),'Original order required')
   await identity()
   const [a,b]=await Promise.all(clients.map((client,i)=>client.reverted(record,hash,sources[i].origin)))
   return closeReverted(store,key,a,b,inspectQueue)
  })
 }
 return {identity,checkSigned,signedAdmission,simulate,resolve,resolveReverted}
}
module.exports={mainnet,validateList,hedgeCheck,compatibleFee,policyHash}
