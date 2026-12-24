'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const E=require('../../vault/node_modules/ethers')
const R=require('../../multi/registry')
const F=require('../../vault/fees234.cjs'),O=require('../../vault/operations.cjs')
const V=require('../../vault/market234.cjs'),A=require('../../vault/atomic232.cjs')
const {record,pinned}=require('../v5/releases234.cjs')
const {gateway}=require('../activation21/rpc234.cjs')
const {evaluate,profile}=require('../activation21/v5-monitor.cjs')
const {model}=require('../../vault/live-model.cjs')
const log=require('../../vault/operation-log.cjs')
const plans=require('../v5/runtime234.cjs').plans()
const now=1798116214000
function session(p){
 const owner=p.roles.treasury,empty={reserves:0n,available:0n,committed:0n,hedge:0n,fees:0n,actual:0n,tracked:0n}
 return {plan:p,treasury:owner,paused:true,proposedTreasury:E.ZeroAddress,guardian:p.roles.guardian,
  base:{...empty,token:p.tokens[0],symbol:'WHYPE',dp:18},quote:{...empty,token:p.tokens[1],symbol:'USDC',dp:6},
  a:{address:p.amm,iface:new E.Interface(require('../v5/compiler232.json').AtomicAMM.abi)},
  target:BigInt(p.limits.target),minInventory:0n,maxInventory:BigInt(p.limits.maxInventory),maxGrossExposure:BigInt(p.limits.maxGrossExposure),
  b:{tag:'0x01',time:Date.now()},call:async(m,[x])=>E.toBeHex(x.data.startsWith('0x70a08231')?1000000:0,32)}
}
for(const p of Object.values(plans)){
 const c=R.get(p.network),info=record(p.chain),s=session(p),from=p.roles.treasury
 test(p.network+' V5 has eight unique receipts and the final contract binding',()=>{
  assert.equal(pinned(p.chain,p),info)
  assert.equal(info.history[0].to,p.amm)
  assert.equal(info.history[1].to,p.mandate)
  assert.equal(info.history.at(-1).to,p.mandate)
  assert.equal(info.history.at(-1).idx>=0,true)
  assert.throws(()=>pinned(p.chain,{...p,planHash:E.ZeroHash}))
  assert.throws(()=>pinned(p.chain,{...p,actions:[...p.actions].reverse()}))
  assert.throws(()=>pinned(p.chain===99901?99801:99901,p))
 })
 test(p.network+' zero inventory never prevents authorized resume / Guardian can only pause',()=>{
  assert.equal(O.manual(s,from,'resume').tx.data,'0x046f7da2')
  assert.throws(()=>O.manual(s,p.roles.guardian,'resume'),/Treasury/)
  assert.throws(()=>O.manual(s,from,'pause'),/already/)
  assert.equal(O.manual({...s,paused:false},p.roles.guardian,'pause').tx.data,'0x8456cb59')
  assert.throws(()=>O.manual({...s,proposedTreasury:p.roles.witness},from,'resume'),/rotation/)
 })
 for(const side of ['base','quote']){
  test(p.network+' '+side+' separate exact allowance while paused, then first deposit',async()=>{
   const approve=await O.reserve(s,from,side,'deposit',640n,true)
   assert.equal(approve.tx.to,s[side].token)
   assert.equal(approve.tx.data,O.erc.encodeFunctionData('approve',[p.amm,640n]))
   await assert.rejects(O.reserve(s,from,side,'deposit',640n,false),/Paused/)
   await assert.rejects(O.reserve(s,from,side,'deposit',1000001n,true))
   await assert.rejects(O.reserve(s,p.roles.witness,side,'deposit',640n,true))
   const b={...s.b,hash:E.id('block'),time:Math.floor(Date.now()/1000)*1000}
   const a={...s.a,values:{base:p.tokens[0],usd:p.tokens[1],treasury:from},
    read:async method=>({paused:[false],treasury:[from],reconcile:[0n,0n],available:[0n]})[method]}
   const open={...s,b,a,paused:false,call:async(method,[tx])=>{
    if(method==='eth_getBlockByNumber')return {hash:b.hash,number:b.tag,timestamp:E.toQuantity(b.time/1000)}
    if(method==='eth_estimateGas')return '0x10000'
    assert.equal(method,'eth_call')
    if(tx.to===p.amm){
     assert.equal(tx.from,from)
     assert.equal(tx.data,a.iface.encodeFunctionData('deposit',[s[side].token,640n]))
     return '0x'
    }
    return E.toBeHex(640n,32)
   }}
   const deposit=await O.reserve(open,from,side,'deposit',640n,false)
   assert.equal(deposit.tx.to,p.amm)
   assert.equal(deposit.tx.data,s.a.iface.encodeFunctionData('deposit',[s[side].token,640n]))
   const empty=O.preview(open,side,'withdraw',{balance:0n,from},1n)
   assert.equal(empty.ceiling,0n)
   assert.match(empty.reason,/unavailable/)
  })
 }
 test(p.network+' no executable quote or signatures with paused or unfunded AMM',async()=>{
  const x={...s,arb:{id:p.chain,height:1},c,b:{height:1}}
  for(const buy of [false,true]){
   await assert.rejects(A.fetchProof(x,from,buy,5n),/paused/)
   await assert.rejects(A.fetchProof({...x,paused:false},from,buy,5n),/Insufficient/)
  }
 })
 test(p.network+' public price fallback cannot carry another ledger or account',()=>{
  const raw=require('../evidence/live18.json')[p.network],data=V.pricesOnly(c,raw)
  assert.equal(data.tape.account,undefined)
  assert.equal(data.observed,undefined)
  assert.equal(data.tape.context.mark,raw.tape.context.mark)
  assert.equal(model(data,c,raw.tape.completed).position,null)
  assert.throws(()=>V.pricesOnly(c,{...raw,network:'wrong'}))
  assert.throws(()=>V.scope(c,{...data,maySign:true}))
  assert.throws(()=>model({...data,tape:{...data.tape,account:{user:plans[p.chain===99901?'testnet':'mainnet'].roles.account}}},c))
 })
 test(p.network+' verified release is an independent public market without browser journal',()=>{
  const row={address:p.amm,chain:p.chain,account:p.roles.account,height:info.finalized.height,stamp:now,
   hash:info.finalized.hash,base:s.base,quote:s.quote,balances:{},paused:true,fee:10n,cap:p.limits.maxSize,target:s.target,minimum:p.limits.minMargin,
   state:{...p.roles,amm:p.amm,hedgeMandate:p.mandate,mandate:p.mandate,paused:true,base:c.wrapped,usd:c.usdc,
    roleEpoch:1n,epoch:1n,FEE:10n,...p.limits}}
  const data=JSON.parse(JSON.stringify({row,network:p.network,chain:p.chain,maySign:false,writes:0,planHash:p.planHash},(_,v)=>typeof v==='bigint'?String(v):v))
  const v=V.projection(c,data,now)
  assert.equal(v.base.reserves,0n)
  assert.equal(v.deploymentEvents.length,8)
  assert.equal(v.deploymentEvents[0].tx,info.hashes[7])
  assert.throws(()=>V.projection(c,{...data,chain:9},now))
  assert.throws(()=>V.projection(c,{...data,row:{...data.row,account:p.roles.operator}},now))
  data.row.base.committed='2'
  assert.throws(()=>V.projection(c,data,now))
 })
}
test('public Mainnet monitoring selects only the independently verified Mainnet profile',()=>{
 const x=profile(plans.mainnet)
 assert.equal(require('../networks.cjs').profile(x).network.chain,99901)
 assert.throws(()=>require('../networks.cjs').profile({...x,reporter:plans.testnet.roles.reporter}))
})
test('a rate limit retries a complete read without crossing environments or copying an untrusted URL',async()=>{
 const urls=[]
 const run=gateway('mainnet',async(url)=>{urls.push(url);return Response.json({ok:true})})
 const c=R.get('mainnet'),signal=new AbortController().signal
 const data=await run(async(send,who)=>{
  await send(c.rpcURL,{method:'eth_chainId'},signal)
  if(who==='PublicNode')throw Object.assign(Error('rate limit'),{temporary:true,status:429})
  return who
 })
 assert.equal(data,'Kinetiq');assert.equal(urls.length,2);assert(urls.every(x=>!x.includes('testnet')))
 await assert.rejects(run(send=>send(c.rpcURL,{method:'eth_sendTransaction'},signal)))
 await assert.rejects(run(send=>send(R.get('testnet').rpcURL,{method:'eth_chainId'},signal)))
 assert.equal(urls.length,2)
})
test('no failover on changed bytecode, contract reverts or cancelled checks',async()=>{
 let calls=0
 for(const e of [Error('wrong contract'),{temporary:true,revertData:'0x1234'},{temporary:true,name:'AbortError'}])
  await assert.rejects(gateway('mainnet')(async()=>{calls++;throw e}))
 assert.equal(calls,3)
})
test('pending fills only affect projected exposure, never the signed position',()=>{
 const l={head:{timestamp:now/1000},vault:{position:'-2',positionFresh:true,marginFresh:true,inventory:'8',operator:'0',pending:'-4',active:'0',minMargin:'10',maxSize:'3',maxResidual:100,maxPosition:80}}
 const m={dedicated:{at:now,position:'-2',free:'3',orders:1,complete:true},prices:{time:now,agree:true,validSpread:true},sample:{ready:true}}
 const a=evaluate(l,m,now)
 assert.equal(a.exposure,'6');assert.equal(a.projectedAfterPending,'2');assert.equal(a.ratioBps,'2500');assert.equal(a.proposal,'-6')
 assert.deepEqual(a.flags,['OPERATOR_REVOKED','RECOVER_ORDERS','INSUFFICIENT_MARGIN'])
 assert.equal(a.executable,false)
 assert.equal(evaluate(l,m,now+15000).exposure,null)
 assert.equal(evaluate(l,{},now).exposure,null)
})
test('a review reserves native value, gas headroom and next base fee exactly',()=>{
 const a=F.estimate(51766n,500000000n,{baseFeePerGas:'500000000'},10n**18n,0n)
 assert.equal(a.expectedWei,'25883000000000')
 assert.equal(BigInt(a.fields.gas),59531n)
 assert.equal(BigInt(a.worstWei),59531n*562500000n)
 assert.equal(a.fields.gasPrice,undefined)
 const legacy=F.estimate(21000n,76000n,{},10n**18n,0n)
 assert.equal(legacy.model,'Legacy');assert.equal(legacy.fields.maxFeePerGas,undefined)
 assert.throws(()=>F.within(a,legacy))
 assert.throws(()=>F.within(a,{...a,priceWei:'562500001'}))
 assert.throws(()=>F.estimate(21000n,100n,{},2100999n,1000n))
})
for(const tip of [1n,10000n,129986n])test('signed operational RPC omission requires exact balance at '+tip+' wei priority',async()=>{
 const p=plans.mainnet,from=E.Wallet.createRandom()
 const tx={from:from.address,to:p.amm,value:'0x0',data:'0x046f7da2'}
 const base=500100000n,gas=50000n
 const fees=F.estimate(gas,base+tip,{baseFeePerGas:base},10n**18n,0n)
 const signed=E.Transaction.from(await from.signTransaction({...tx,chainId:p.chain,type:2,nonce:9,gasLimit:fees.fields.gas,maxFeePerGas:fees.priceCap,maxPriorityFeePerGas:tip}))
 const row={tx,kind:'resume',hash:signed.hash,chain:p.chain,nonce:9,fees}
 const t={type:2,input:tx.data,transactionIndex:'0x0',maxFeePerGas:signed.maxFeePerGas,maxPriorityFeePerGas:tip,gasPrice:base+tip,gas:signed.gasLimit,...signed.signature.toJSON()}
 const r={transactionIndex:'0x0',status:'0x1',gasUsed:gas,effectiveGasPrice:base},b={number:'0x2',parentHash:'parent',transactions:[signed.hash],baseFeePerGas:base}
 const raw=async(method,[,tag])=>method==='eth_getBlockByNumber'?{hash:'parent'}:
  method==='eth_getTransactionCount'?tag==='0x1'?9n:10n:tag==='0x1'?gas*(base+tip):0n
 const bill=await F.verify(raw,row,t,r,b)
 assert.equal(bill.effectiveWei,String(base+tip));assert.equal(bill.chargedWei,String(gas*(base+tip)))
 assert.equal(bill.deviation,false)
 await assert.rejects(F.verify(async(m,q)=>m==='eth_getBalance'?0n:raw(m,q),row,t,r,b))
 await assert.rejects(F.verify(raw,row,{...t,gas:50001n},r,b))
})
test('pending cross-version submissions keep the shared wallet nonce lock through reload, only rejection releases',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},from=plans.mainnet.roles.treasury
 const reopen=()=>log.journal(storage,99901,from)
 const p={kind:'resume',version:5,nonce:'0x8',tx:{from},amm:plans.mainnet.amm,fees:F.estimate(1,10,{},100n,0n)}
 const row=reopen().reserve(p)
 assert.throws(()=>reopen().reserve({...p,version:4}),/pending/)
 assert.equal(log.journal(storage,99801,from).pending(),undefined)
 reopen().reject(row);assert.equal(reopen().pending(),undefined)
 reopen().put({...row,hash:'0x'+'f'.repeat(64)})
 assert.throws(()=>reopen().reserve(p),/pending/)
})
